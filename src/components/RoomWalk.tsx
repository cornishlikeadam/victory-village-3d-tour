import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * Enterable first-person walk inside a room's dollhouse GLB.
 * The model is used in its own coordinates (meters); the walker spawns at a
 * corner of the measured bounding box at eye height and is clamped inside
 * the box — furniture collision is not modelled in this demo pass.
 * Controls mirror the floor Walkthrough: drag to look, WASD/arrows or the
 * touch joystick to move, Shift to move faster.
 */

type RoomBox = { min: THREE.Vector3; max: THREE.Vector3; center: THREE.Vector3; size: THREE.Vector3 };

function isBackdropName(name: string): boolean {
  return /studio_backdrop_plane|backdrop|ground_plane/i.test(name);
}

function computeRoomBox(root: THREE.Object3D): RoomBox {
  root.updateMatrixWorld(true);
  const unitBox = new THREE.Box3();
  const fullBox = new THREE.Box3();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    mesh.geometry.computeBoundingBox();
    const gb = mesh.geometry.boundingBox;
    if (!gb) return;
    const worldBox = gb.clone().applyMatrix4(mesh.matrixWorld);
    fullBox.union(worldBox);
    if (!isBackdropName(mesh.name)) unitBox.union(worldBox);
  });
  const box = unitBox.isEmpty() ? fullBox : unitBox;
  const min = box.isEmpty() ? new THREE.Vector3(-3, 0, -3) : box.min.clone();
  const max = box.isEmpty() ? new THREE.Vector3(3, 2.5, 3) : box.max.clone();
  const center = min.clone().add(max).multiplyScalar(0.5);
  const size = max.clone().sub(min);
  return { min, max, center, size };
}

function WalkController({
  box,
  moveRef,
  walls,
}: {
  box: RoomBox;
  moveRef: React.MutableRefObject<{ x: number; y: number }>;
  walls: THREE.Mesh[];
}) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const yaw = useRef(0);
  const pitch = useRef(-0.08);
  const keys = useRef<Record<string, boolean>>({});
  const vel = useRef(new THREE.Vector3());
  const maxDim = Math.max(box.size.x, box.size.z, 1);
  const eyeY = box.min.y + box.size.y * 0.58;

  // Spawn in the middle of the unit (the common space in these plans) looking
  // down the long axis — corner spawns face a bedroom partition wall head-on.
  useEffect(() => {
    camera.position.set(box.center.x, eyeY, box.center.z);
    yaw.current = box.size.x >= box.size.z ? -Math.PI / 2 : Math.PI;
    pitch.current = -0.1;
    camera.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
  }, [box, camera, eyeY, maxDim]);

  useEffect(() => {
    const el = gl.domElement;
    el.style.touchAction = 'none';
    let dragging = false;
    let lx = 0;
    let ly = 0;
    const down = (e: PointerEvent) => {
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      yaw.current -= (e.clientX - lx) * 0.0034;
      pitch.current = THREE.MathUtils.clamp(pitch.current - (e.clientY - ly) * 0.0034, -1.3, 1.3);
      lx = e.clientX;
      ly = e.clientY;
    };
    const up = () => {
      dragging = false;
    };
    const kd = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      keys.current[e.key.toLowerCase()] = true;
    };
    const ku = (e: KeyboardEvent) => {
      keys.current[e.key.toLowerCase()] = false;
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, [gl]);

  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const rayDir = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    // Dollhouse trick: fade any wall directly between the camera and where it
    // looks (within 5 m), restore it when the view clears. Partitions in these
    // GLBs are full 1.6 m solids, so without this an interior view is one wall.
    if (walls.length > 0) {
      camera.getWorldDirection(rayDir);
      raycaster.set(camera.position, rayDir);
      raycaster.far = 5;
      const hits = raycaster.intersectObjects(walls, false);
      const faded = hits.length > 0 ? (hits[0].object as THREE.Mesh) : null;
      for (const w of walls) {
        const mat = w.material as THREE.MeshStandardMaterial;
        const target = w === faded ? 0.08 : 1;
        mat.opacity += (target - mat.opacity) * Math.min(1, dt * 10);
        if (mat.opacity < 0.99) mat.depthWrite = false;
        else if (!mat.depthWrite) mat.depthWrite = true;
      }
    }
    const k = keys.current;
    const joy = moveRef.current;
    const fwd = (k['w'] || k['arrowup'] ? 1 : 0) - (k['s'] || k['arrowdown'] ? 1 : 0) - joy.y;
    const right = (k['d'] || k['arrowright'] ? 1 : 0) - (k['a'] || k['arrowleft'] ? 1 : 0) + joy.x;
    const baseSpeed = Math.max(0.7, maxDim * 0.32);
    const speed = k['shift'] ? baseSpeed * 2 : baseSpeed;
    const sin = Math.sin(yaw.current);
    const cos = Math.cos(yaw.current);
    const wish = new THREE.Vector3(-sin * fwd + cos * right, 0, -cos * fwd - sin * right);
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed);
    vel.current.lerp(wish, 1 - Math.exp(-8 * dt));
    camera.position.addScaledVector(vel.current, dt);
    const inset = Math.min(0.35, maxDim * 0.05);
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, box.min.x + inset, box.max.x - inset);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, box.min.z + inset, box.max.z - inset);
    camera.position.y = eyeY;
    camera.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
  });

  return null;
}

function RoomModel({ url, onBox, onWalls }: { url: string; onBox: (box: RoomBox) => void; onWalls: (walls: THREE.Mesh[]) => void }) {
  const gltf = useLoader(GLTFLoader, url, (loader) => loader.setMeshoptDecoder(MeshoptDecoder));
  const box = useMemo(() => computeRoomBox(gltf.scene), [gltf.scene]);
  const walls = useMemo(() => {
    const found: THREE.Mesh[] = [];
    gltf.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (/^Wall_/i.test(mesh.name) && !/cap/i.test(mesh.name)) {
        const mat = mesh.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mat)) mesh.material = mat.map((m) => { const c = m.clone(); c.transparent = true; return c; });
        else {
          const c = mat.clone();
          c.transparent = true;
          mesh.material = c;
        }
        found.push(mesh);
      }
    });
    return found;
  }, [gltf.scene]);
  useEffect(() => {
    onBox(box);
    onWalls(walls);
  }, [box, onBox, onWalls, walls]);
  return <primitive object={gltf.scene} />;
}

class WalkBoundary extends Component<{ children: React.ReactNode; fallback: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function RoomWalk({ url, roomLabel }: { url: string; roomLabel?: string }) {
  const [box, setBox] = useState<RoomBox | null>(null);
  const [walls, setWalls] = useState<THREE.Mesh[]>([]);
  const [ready, setReady] = useState(false);
  const moveRef = useRef({ x: 0, y: 0 });
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const joyRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyPointer = useRef<number | null>(null);

  const onBox = (b: RoomBox) => {
    setBox((prev) => (prev?.min.equals(b.min) && prev?.max.equals(b.max) ? prev : b));
  };

  const joyDown = (e: React.PointerEvent) => {
    joyPointer.current = e.pointerId;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const joyMove = (e: React.PointerEvent) => {
    if (joyPointer.current !== e.pointerId || !joyRef.current) return;
    const rect = joyRef.current.getBoundingClientRect();
    let dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    let dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    moveRef.current = { x: dx, y: dy };
    setJoyKnob({ x: dx * 24, y: dy * 24 });
  };
  const joyUp = (e: React.PointerEvent) => {
    if (joyPointer.current !== e.pointerId) return;
    joyPointer.current = null;
    moveRef.current = { x: 0, y: 0 };
    setJoyKnob({ x: 0, y: 0 });
  };

  const fallback = (
    <div className="flex h-[320px] items-center justify-center rounded-[10px] border hairline-border bg-[rgb(var(--c-232325))] p-4 text-center">
      <p className="text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">The walk-inside view isn’t available on this device. The 3D model and cutaway above still work.</p>
    </div>
  );

  return (
    <WalkBoundary fallback={fallback}>
      <div className="relative h-[320px] sm:h-[420px] w-full overflow-hidden rounded-[10px] border hairline-border bg-[#141415]" aria-label={roomLabel ? `Walk inside ${roomLabel}` : 'Walk inside room'}>
        {!ready && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#141415]/80" role="status">
            <p className="text-[0.8125rem] text-[rgb(var(--c-a1a1a6))]">Opening the room…</p>
          </div>
        )}
        <Canvas
          frameloop="always"
          dpr={coarse ? 1 : [1, 1.5]}
          gl={{ antialias: true, alpha: false }}
          camera={{ fov: 62, near: 0.03, far: 500 }}
          style={{ width: '100%', height: '100%', display: 'block' }}
          onCreated={({ gl }) => gl.setClearColor('#141415')}
        >
          <ambientLight intensity={1.0} />
          <directionalLight position={[5, 8, 4]} intensity={1.1} />
          <directionalLight position={[-5, 4, -5]} intensity={0.5} />
          <Suspense fallback={null}>
            <RoomModel
              url={url}
              onBox={(b) => {
                onBox(b);
                setReady(true);
              }}
              onWalls={setWalls}
            />
          </Suspense>
          {box && <WalkController box={box} moveRef={moveRef} walls={walls} />}
        </Canvas>
        <p className="pointer-events-none absolute bottom-2 left-3 rounded bg-[#141415]/75 px-2 py-0.5 text-[0.6875rem] text-[rgb(var(--c-85858b))]">
          Drag to look · {coarse ? 'stick to walk' : 'WASD to walk (Shift = faster)'} · you’re inside the model
        </p>
        {coarse && (
          <div
            ref={joyRef}
            role="application"
            aria-label="Walk joystick"
            className="absolute bottom-3 right-3 flex h-[92px] w-[92px] items-center justify-center rounded-full border hairline-border-strong bg-[rgb(var(--c-232325)/0.6)]"
            style={{ touchAction: 'none' }}
            onPointerDown={joyDown}
            onPointerMove={joyMove}
            onPointerUp={joyUp}
            onPointerCancel={joyUp}
          >
            <div className="h-[40px] w-[40px] rounded-full bg-[rgb(var(--c-a1a1a6)/0.7)]" style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }} />
          </div>
        )}
      </div>
    </WalkBoundary>
  );
}
