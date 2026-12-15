import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { TourFloor, TourItem } from '../data/tour3dPlan';
import { itemComplete, type TourItemProgress } from '../lib/tour3d';
import { itemTitle } from './FloorMap';

/**
 * Walkthrough DEMO built from the architect plans: each floor is a plate
 * with ghost-wall room blocks at their plan positions (feet), dimensioned
 * approximately by room type. It is a schematic you can walk through —
 * not a capture. Real captures (GLB/splat/poster) stay in the detail panel.
 *
 * Controls: drag to look, WASD/arrows to move (Shift = faster), touch
 * joystick on coarse pointers. Tap a room block to open it below.
 */
const EYE = 5.5;

function blockSize(item: TourItem): [number, number, number] {
  // [widthFt, depthFt, wallHeightFt] — schematic, by plan type/kind.
  switch (item.kind) {
    case 'unit': {
      const t = (item.planType ?? '').toUpperCase();
      if (t.includes('STUDIO')) return [18, 22, 6];
      if (t.includes('2 BED')) return [24, 22, 6];
      return [30, 24, 6];
    }
    case 'scan':
      return [20, 16, 7];
    case 'hallway':
      return [26, 10, 0.4];
    case 'staff':
      return [14, 12, 6];
    case 'plan':
      return [10, 10, 2];
    case 'stair':
      return [13, 13, 9];
    case 'elevator':
      return [11, 11, 9];
  }
}

function toWorld(floor: TourFloor, item: TourItem): [number, number] {
  const x = THREE.MathUtils.clamp(item.ftX - floor.widthFt / 2, -floor.widthFt / 2 + 4, floor.widthFt / 2 - 4);
  const z = THREE.MathUtils.clamp(item.ftY - floor.depthFt / 2, -floor.depthFt / 2 + 4, floor.depthFt / 2 - 4);
  return [x, z];
}

function makeLabelCanvas(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(20,20,21,0.82)';
  ctx.beginPath();
  ctx.roundRect(6, 22, 500, 84, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(237,237,237,0.5)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ededed';
  ctx.font = '600 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66, 470);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function LabelSprite({ text, position, scale = 10.5 }: { text: string; position: [number, number, number]; scale?: number }) {
  const tex = useMemo(() => makeLabelCanvas(text), [text]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <sprite position={position} scale={[scale, scale / 4, 1]}>
      <spriteMaterial map={tex} transparent depthWrite={false} />
    </sprite>
  );
}

type FlyTarget = { pos: THREE.Vector3; look: THREE.Vector3; nonce: number };

export type Blocker = { x: number; z: number; hw: number; hd: number };
const PLAYER_RADIUS = 1.4;

function Player({
  spawn,
  fly,
  moveRef,
  bounds,
  blockers,
}: {
  spawn: { pos: THREE.Vector3; yaw: number };
  fly: FlyTarget | null;
  moveRef: React.MutableRefObject<{ x: number; y: number }>;
  bounds: { w: number; d: number };
  blockers: Blocker[];
}) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const yaw = useRef(spawn.yaw);
  const pitch = useRef(-0.06);
  const keys = useRef<Record<string, boolean>>({});
  const vel = useRef(new THREE.Vector3());
  const blockersRef = useRef(blockers);
  blockersRef.current = blockers;
  const flyState = useRef<{ t: number; fromPos: THREE.Vector3; fromQuat: THREE.Quaternion; toPos: THREE.Vector3; toQuat: THREE.Quaternion } | null>(null);
  const lastNonce = useRef(0);

  useEffect(() => {
    camera.position.copy(spawn.pos);
    camera.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
  }, [camera, spawn]);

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
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      yaw.current -= (e.clientX - lx) * 0.0032;
      pitch.current = THREE.MathUtils.clamp(pitch.current - (e.clientY - ly) * 0.0032, -1.25, 1.25);
      lx = e.clientX;
      ly = e.clientY;
      flyState.current = null;
    };
    const up = () => {
      dragging = false;
    };
    const kd = (e: KeyboardEvent) => {
      keys.current[e.key.toLowerCase()] = true;
    };
    const ku = (e: KeyboardEvent) => {
      keys.current[e.key.toLowerCase()] = false;
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, [gl]);

  useEffect(() => {
    if (!fly || fly.nonce === lastNonce.current) return;
    lastNonce.current = fly.nonce;
    const m = new THREE.Matrix4().lookAt(fly.pos, fly.look, new THREE.Vector3(0, 1, 0));
    flyState.current = {
      t: 0,
      fromPos: camera.position.clone(),
      fromQuat: camera.quaternion.clone(),
      toPos: fly.pos.clone(),
      toQuat: new THREE.Quaternion().setFromRotationMatrix(m),
    };
  }, [camera, fly]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (flyState.current) {
      const f = flyState.current;
      f.t = Math.min(1, f.t + dt / 1.15);
      const e = f.t < 0.5 ? 2 * f.t * f.t : 1 - Math.pow(-2 * f.t + 2, 2) / 2;
      camera.position.lerpVectors(f.fromPos, f.toPos, e);
      camera.quaternion.slerpQuaternions(f.fromQuat, f.toQuat, e);
      if (f.t >= 1) {
        flyState.current = null;
        const eu = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
        yaw.current = eu.y;
        pitch.current = eu.x;
      }
      return;
    }
    const k = keys.current;
    const joy = moveRef.current;
    const fwd = (k['w'] || k['arrowup'] ? 1 : 0) - (k['s'] || k['arrowdown'] ? 1 : 0) - joy.y;
    const right = (k['d'] || k['arrowright'] ? 1 : 0) - (k['a'] || k['arrowleft'] ? 1 : 0) + joy.x;
    const speed = k['shift'] ? 20 : 8.5;
    const sin = Math.sin(yaw.current);
    const cos = Math.cos(yaw.current);
    // camera looks down -Z when yaw=0; forward on ground = (-sin, 0, -cos), right = (cos, 0, -sin)
    const wish = new THREE.Vector3(-sin * fwd + cos * right, 0, -cos * fwd - sin * right);
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed);
    vel.current.lerp(wish, 1 - Math.exp(-8 * dt));
    const prevX = camera.position.x;
    const prevZ = camera.position.z;
    camera.position.addScaledVector(vel.current, dt);
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -bounds.w / 2 - 8, bounds.w / 2 + 8);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, -bounds.d / 2 - 8, bounds.d / 2 + 8);
    // Axis-separated AABB collision: sliding along walls works, entering a solid block does not.
    const inside = (x: number, z: number) =>
      blockersRef.current.some((b) => Math.abs(x - b.x) < b.hw + PLAYER_RADIUS && Math.abs(z - b.z) < b.hd + PLAYER_RADIUS);
    if (inside(camera.position.x, camera.position.z)) {
      if (!inside(camera.position.x, prevZ)) camera.position.z = prevZ;
      else if (!inside(prevX, camera.position.z)) camera.position.x = prevX;
      else {
        camera.position.x = prevX;
        camera.position.z = prevZ;
      }
    }
    camera.position.y = EYE;
    camera.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
  });

  return null;
}

function RoomBlock({
  item,
  floor,
  complete,
  selected,
  onSelect,
}: {
  item: TourItem;
  floor: TourFloor;
  complete: boolean;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const [x, z] = toWorld(floor, item);
  const [w, d, h] = blockSize(item);
  const isHall = item.kind === 'hallway';
  const edgeColor = selected ? '#f59e0b' : complete ? '#4cc38a' : item.kind === 'scan' ? '#e9b44c' : '#a1a1a6';
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), [w, h, d]);
  useEffect(() => () => edges.dispose(), [edges]);
  const showLabel = item.kind !== 'unit' || selected;
  return (
    <group position={[x, h / 2, z]}>
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          const travelled = (e as unknown as { delta?: number }).delta ?? 0;
          if (travelled > 6) return; // that was a look-drag, not a tap
          onSelect(item.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial color={isHall ? '#3a3a3e' : '#2e2e32'} transparent opacity={isHall ? 0.9 : selected ? 0.75 : 0.5} roughness={0.95} />
      </mesh>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={edgeColor} />
      </lineSegments>
      {showLabel && (
        <LabelSprite
          text={item.kind === 'unit' ? item.id : itemTitle(item)}
          position={[0, h / 2 + (item.kind === 'unit' ? 3.2 : 4.2), 0]}
          scale={item.kind === 'unit' ? 6 : 8.5}
        />
      )}
    </group>
  );
}

export function Walkthrough({
  floor,
  selectedId,
  progress,
  modelDone,
  onSelect,
}: {
  floor: TourFloor;
  selectedId: string | null;
  progress: Record<string, TourItemProgress>;
  modelDone: (item: TourItem) => boolean;
  onSelect: (id: string) => void;
}) {
  const items = useMemo(() => [...floor.units, ...floor.spaces, ...floor.vertical], [floor]);
  const moveRef = useRef({ x: 0, y: 0 });
  const [fly, setFly] = useState<FlyTarget | null>(null);
  const [stopIdx, setStopIdx] = useState(-1);
  const nonceRef = useRef(0);
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

  const blockersFor = useCallback(
    (list: TourItem[]): Blocker[] =>
      list
        .filter((i) => i.kind !== 'hallway')
        .map((i) => {
          const [x, z] = toWorld(floor, i);
          const [w, d] = blockSize(i);
          return { x, z, hw: w / 2, hd: d / 2 };
        }),
    [floor],
  );

  // First viewpoint near (cx,cz) that is inside the plate and outside every solid block,
  // preferring the direction toward the plate centre (usually the corridor side).
  const freePointNear = useCallback(
    (cx: number, cz: number, clearFt: number): [number, number] => {
      const blockers = blockersFor(items);
      const insideBlock = (x: number, z: number) =>
        blockers.some((b) => Math.abs(x - b.x) < b.hw + PLAYER_RADIUS + 1.2 && Math.abs(z - b.z) < b.hd + PLAYER_RADIUS + 1.2);
      const toCenter = new THREE.Vector2(-cx, -cz);
      const pref = toCenter.lengthSq() > 0 ? toCenter.normalize() : new THREE.Vector2(0, 1);
      const dirs = Array.from({ length: 16 }, (_, k) => {
        const a = (k / 16) * Math.PI * 2;
        return new THREE.Vector2(Math.cos(a), Math.sin(a));
      }).sort((a, b) => b.dot(pref) - a.dot(pref));
      for (const dist of [clearFt + 7, clearFt + 12, clearFt + 20, clearFt + 30]) {
        for (const d of dirs) {
          const x = THREE.MathUtils.clamp(cx + d.x * dist, -floor.widthFt / 2 + 3, floor.widthFt / 2 - 3);
          const z = THREE.MathUtils.clamp(cz + d.y * dist, -floor.depthFt / 2 + 3, floor.depthFt / 2 - 3);
          if (!insideBlock(x, z)) return [x, z];
        }
      }
      return [THREE.MathUtils.clamp(cx, -floor.widthFt / 2 + 3, floor.widthFt / 2 - 3), THREE.MathUtils.clamp(cz, -floor.depthFt / 2 + 3, floor.depthFt / 2 - 3)];
    },
    [blockersFor, floor, items],
  );

  const spawn = useMemo(() => {
    const anchor =
      items.find((i) => i.kind === 'elevator') ?? items.find((i) => i.kind === 'stair') ?? items.find((i) => i.kind === 'hallway') ?? items[0];
    if (!anchor) return { pos: new THREE.Vector3(0, EYE, floor.depthFt / 2 - 6), yaw: Math.PI };
    const [x, z] = toWorld(floor, anchor);
    const [px, pz] = freePointNear(x, z, Math.max(blockSize(anchor)[0], blockSize(anchor)[1]) / 2);
    const pos = new THREE.Vector3(px, EYE, pz);
    const yaw = Math.atan2(-(0 - pos.x), -(0 - pos.z));
    return { pos, yaw };
  }, [floor, items, freePointNear]);

  // Re-spawn eye when the floor changes.
  const spawnKey = `${floor.building}-${floor.level}`;
  const [lastSpawnKey, setLastSpawnKey] = useState(spawnKey);
  if (lastSpawnKey !== spawnKey) {
    setLastSpawnKey(spawnKey);
    setStopIdx(-1);
    setFly(null);
  }

  const stops = useMemo(() => items.filter((i) => i.kind === 'scan' || i.kind === 'stair' || i.kind === 'elevator'), [items]);

  const goStop = (idx: number) => {
    if (stops.length === 0) return;
    const wrapped = ((idx % stops.length) + stops.length) % stops.length;
    setStopIdx(wrapped);
    const item = stops[wrapped];
    const [x, z] = toWorld(floor, item);
    const [px, pz] = freePointNear(x, z, Math.max(blockSize(item)[0], blockSize(item)[1]) / 2);
    const pos = new THREE.Vector3(px, EYE, pz);
    nonceRef.current += 1;
    setFly({ pos, look: new THREE.Vector3(x, EYE - 1, z), nonce: nonceRef.current });
    onSelect(item.id);
  };

  const blockers = useMemo<Blocker[]>(() => blockersFor(items), [blockersFor, items]);

  const hallwayLine = useMemo(() => {
    const pts = items
      .filter((i) => i.kind === 'hallway')
      .map((i) => {
        const [x, z] = toWorld(floor, i);
        return new THREE.Vector3(x, 0.15, z);
      });
    if (pts.length < 2) return null;
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    return new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#85858b', transparent: true, opacity: 0.7 }));
  }, [floor, items]);

  const joyRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyPointer = useRef<number | null>(null);

  const joyDown = (e: React.PointerEvent) => {
    joyPointer.current = e.pointerId;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const joyMove = (e: React.PointerEvent) => {
    if (joyPointer.current !== e.pointerId || !joyRef.current) return;
    const rect = joyRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = (e.clientX - cx) / (rect.width / 2);
    let dy = (e.clientY - cy) / (rect.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    moveRef.current = { x: dx, y: dy };
    setJoyKnob({ x: dx * 26, y: dy * 26 });
  };
  const joyUp = (e: React.PointerEvent) => {
    if (joyPointer.current !== e.pointerId) return;
    joyPointer.current = null;
    moveRef.current = { x: 0, y: 0 };
    setJoyKnob({ x: 0, y: 0 });
  };

  const currentStop = stopIdx >= 0 && stops[stopIdx] ? stops[stopIdx] : null;

  return (
    <section aria-labelledby="walk-title" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="walk-title" className="text-[1rem] font-semibold">
          Floor walkthrough — {floor.building === 'sail' ? 'Sail' : 'Surf'} L{floor.level}
        </h2>
        <span className="rounded-full border border-[rgb(var(--c-f59e0b)/0.5)] bg-[rgb(var(--c-f59e0b)/0.12)] px-2.5 py-1 text-[0.75rem] text-[rgb(var(--c-e9b44c))]">
          Architectural floor-plan preview
        </span>
        <span className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => goStop(stopIdx - 1)}
            className="min-h-11 rounded-full border hairline-border-strong bg-[rgb(var(--c-232325))] px-3.5 text-[0.8125rem] font-medium hover:bg-[rgb(var(--c-2e2e32))]"
            aria-label="Previous tour stop"
          >
            ← Stop
          </button>
          <button
            type="button"
            onClick={() => goStop(stopIdx + 1)}
            className="min-h-11 rounded-full border hairline-border-strong bg-[rgb(var(--c-232325))] px-3.5 text-[0.8125rem] font-medium hover:bg-[rgb(var(--c-2e2e32))]"
            aria-label="Next tour stop"
          >
            Stop →
          </button>
        </span>
      </div>

      <div className="relative">
        <div className="h-[58vh] min-h-[340px] w-full overflow-hidden rounded-[12px] border hairline-border bg-[#141415]">
          <Canvas
            dpr={coarse ? 1 : [1, 1.5]}
            gl={{ antialias: true, alpha: false }}
            camera={{ fov: 62, near: 0.1, far: 3000, position: [spawn.pos.x, EYE, spawn.pos.z] }}
            style={{ width: '100%', height: '100%', display: 'block' }}
            onCreated={({ gl }) => gl.setClearColor('#141415')}
          >
            <ambientLight intensity={0.85} />
            <directionalLight position={[floor.widthFt / 3, 80, floor.depthFt / 3]} intensity={1.1} />
            {/* floor plate */}
            <mesh position={[0, -0.25, 0]}>
              <boxGeometry args={[floor.widthFt, 0.5, floor.depthFt]} />
              <meshStandardMaterial color="#1d1d20" roughness={1} />
            </mesh>
            {hallwayLine && <primitive object={hallwayLine} />}
            {items.map((item) => (
              <RoomBlock
                key={`${spawnKey}:${item.id}`}
                item={item}
                floor={floor}
                complete={itemComplete(item, floor.level, progress[item.id], modelDone(item)) || progress[item.id]?.skip === true}
                selected={selectedId === item.id}
                onSelect={onSelect}
              />
            ))}
            <Player key={spawnKey} spawn={spawn} fly={fly} moveRef={moveRef} bounds={{ w: floor.widthFt, d: floor.depthFt }} blockers={blockers} />
          </Canvas>
        </div>

        <p className="pointer-events-none absolute left-3 top-3 max-w-[70%] rounded-[8px] bg-[rgb(var(--c-141415)/0.82)] px-2.5 py-1.5 text-[0.75rem] leading-snug text-[rgb(var(--c-a1a1a6))]">
          Drag to look{coarse ? ' · left stick to walk' : ' · WASD to walk (Shift = faster)'} · tap a block to open it
        </p>
        {currentStop && (
          <p className="pointer-events-none absolute bottom-3 left-3 rounded-[8px] bg-[rgb(var(--c-141415)/0.82)] px-2.5 py-1.5 text-[0.75rem] text-[rgb(var(--c-ededed))]" role="status">
            Stop: {itemTitle(currentStop)}
          </p>
        )}
        {coarse && (
          <div
            ref={joyRef}
            role="application"
            aria-label="Walk joystick"
            className="absolute bottom-4 right-4 flex h-[104px] w-[104px] items-center justify-center rounded-full border hairline-border-strong bg-[rgb(var(--c-232325)/0.55)]"
            style={{ touchAction: 'none' }}
            onPointerDown={joyDown}
            onPointerMove={joyMove}
            onPointerUp={joyUp}
            onPointerCancel={joyUp}
          >
            <div className="h-[46px] w-[46px] rounded-full bg-[rgb(var(--c-a1a1a6)/0.65)]" style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }} />
          </div>
        )}
      </div>
      <p className="text-[0.8125rem] leading-relaxed text-[rgb(var(--c-a1a1a6))]">
        Interactive corridor preview built from the architectural floor plans. Walk the hallways and tap any apartment or space to inspect its 3D model and layout.
      </p>
    </section>
  );
}
