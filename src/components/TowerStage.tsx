// The visual stage behind the tower explorer. Two scenes share one canvas:
//
//  - TowerWorld: a small night-time diorama of the selected building. The
//    native scroll area (owned by TowerJourney) feeds `progress`; the camera
//    rides up the floors with an exponential follow, and clicking a slab
//    selects that floor.
//  - RoomModel: the real GLB for the selected room, with the finish studio
//    (src/finish-studio) recolouring its named materials live. It renders on
//    demand, so an idle room uses no GPU time.
//
// Everything degrades: no WebGL -> TowerJourney shows the poster/schematic,
// reduced motion -> the camera cuts instead of gliding, and a failed GLB is
// caught by the boundary in TowerJourney.
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { Suspense, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { JourneyBuilding } from '../lib/journey';
import { itemise } from '../room-tools/arrange/itemise';
import { FinishModel, type FinishModelProps } from '../finish-studio/FinishModel';
import type { FinishState } from '../finish-studio/state';
import type { StudioInfo } from '../finish-studio/studio';

const BG = '#12100e';
const SPACING = 1.42;
const FLOOR_HEIGHT = 1.16;
const TINTS: Record<JourneyBuilding, string> = { sand: '#33291e', sail: '#1f2a2d', surf: '#2e2226' };
const WARM = '#f5b25e';

/* ------------------------------------------------------------------ */
/* Tower ride                                                          */
/* ------------------------------------------------------------------ */

function pseudo(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function Window({ position, lit, active, rotationY = 0 }: { position: [number, number, number]; lit: boolean; active: boolean; rotationY?: number }) {
  const glow = active ? 2.4 : lit ? 1.05 : 0.08;
  const color = active ? '#ffd9a0' : lit ? WARM : '#332f2a';
  return (
    <mesh position={position} rotation={[0, rotationY, 0]}>
      <boxGeometry args={[0.24, 0.34, 0.04]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} roughness={0.35} />
    </mesh>
  );
}

function FloorSlab({ index, active, tint, floorNumber, onSelect }: {
  index: number; active: boolean; tint: string; floorNumber: number; onSelect: () => void;
}) {
  const [hover, setHover] = useState(false);
  const frontWindows = 9;
  const sideWindows = 6;
  return (
    <group
      position={[0, index * SPACING, 0]}
      onClick={(e) => { e.stopPropagation(); onSelect(); }}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { setHover(false); document.body.style.cursor = ''; }}
    >
      {/* floor volume */}
      <mesh position={[0, FLOOR_HEIGHT / 2 + 0.1, 0]}>
        <boxGeometry args={[4.8, FLOOR_HEIGHT, 3.6]} />
        <meshStandardMaterial
          color={tint}
          roughness={0.68}
          metalness={0.22}
          emissive={WARM}
          emissiveIntensity={active ? 0.14 : hover ? 0.07 : 0.01}
        />
      </mesh>
      {/* slab ledge */}
      <mesh position={[0, 0.1, 0]}>
        <boxGeometry args={[5.08, 0.12, 3.88]} />
        <meshStandardMaterial color={active ? '#6b563a' : '#3c342b'} roughness={0.8} metalness={0.12} emissive={WARM} emissiveIntensity={active ? 0.22 : 0} />
      </mesh>
      {/* front window rows */}
      {Array.from({ length: frontWindows }, (_, i) =>
        [0.46, 0.92].map((wy, row) => (
          <Window key={`f${i}-${row}`} position={[-2 + i * 0.5, wy, 1.81]} lit={pseudo(floorNumber * 31 + i * 2 + row) > 0.38} active={active} />
        )),
      )}
      {/* side window rows */}
      {Array.from({ length: sideWindows }, (_, i) =>
        [0.46, 0.92].map((wy, row) => (
          <Window key={`s${i}-${row}`} position={[2.41, wy, -1.5 + i * 0.6]} rotationY={Math.PI / 2} lit={pseudo(floorNumber * 57 + i + row * 3) > 0.45} active={active} />
        )),
      )}
      {active && (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.18, 0]}>
            <ringGeometry args={[3.4, 3.47, 64]} />
            <meshBasicMaterial color={WARM} transparent opacity={0.5} side={THREE.DoubleSide} />
          </mesh>
          <pointLight position={[0, 0.8, 2.4]} color={WARM} intensity={5} distance={7} />
        </>
      )}
    </group>
  );
}

function Spire({ top }: { top: number }) {
  return (
    <group position={[0, top, 0]}>
      <mesh position={[0, 0.1, 0]}>
        <boxGeometry args={[4.9, 0.2, 3.7]} />
        <meshStandardMaterial color="#3c342b" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.85, 0]}>
        <cylinderGeometry args={[0.035, 0.1, 1.5, 8]} />
        <meshStandardMaterial color="#4a4136" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, 1.64, 0]}>
        <sphereGeometry args={[0.075, 12, 12]} />
        <meshBasicMaterial color="#ffd9a0" />
      </mesh>
      <pointLight position={[0, 1.64, 0]} color={WARM} intensity={3} distance={6} />
    </group>
  );
}

function Tower({ building, floors, currentFloor, onSelectFloor }: {
  building: JourneyBuilding; floors: number[]; currentFloor: number; onSelectFloor: (f: number) => void;
}) {
  const top = (floors.length - 1) * SPACING + FLOOR_HEIGHT + 0.1;
  return (
    <group>
      {floors.map((f, i) => (
        <FloorSlab key={f} index={i} active={f === currentFloor} tint={TINTS[building]} floorNumber={f} onSelect={() => onSelectFloor(f)} />
      ))}
      <Spire top={top} />
      <mesh position={[0, -0.18, 0]}>
        <cylinderGeometry args={[2.9, 3.3, 0.6, 6]} />
        <meshStandardMaterial color="#241f1a" roughness={0.9} />
      </mesh>
    </group>
  );
}

function useGroundTexture() {
  return useMemo(() => {
    if (typeof document === 'undefined') return null;
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(245,178,94,0.42)');
    g.addColorStop(0.35, 'rgba(180,120,60,0.16)');
    g.addColorStop(1, 'rgba(18,16,14,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);
}

function Ground() {
  const tex = useGroundTexture();
  return (
    <group position={[0, -0.6, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[22, 64]} />
        <meshBasicMaterial color="#0b0a09" />
      </mesh>
      {tex && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
          <circleGeometry args={[18, 64]} />
          <meshBasicMaterial map={tex} transparent opacity={0.9} depthWrite={false} />
        </mesh>
      )}
      {[5.5, 9, 13].map((r) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[r, r + 0.012, 96]} />
          <meshBasicMaterial color={WARM} transparent opacity={0.14} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

function Stars() {
  const positions = useMemo(() => {
    const arr = new Float32Array(520 * 3);
    for (let i = 0; i < 520; i++) {
      const theta = pseudo(i) * Math.PI * 2;
      const phi = Math.acos(0.15 + pseudo(i + 1) * 0.85);
      const r = 42 + pseudo(i + 2) * 18;
      arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      arr[i * 3 + 1] = Math.abs(r * Math.cos(phi)) + 2;
      arr[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    return arr;
  }, []);
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#f2e6d0" size={0.09} sizeAttenuation transparent opacity={0.75} depthWrite={false} />
    </points>
  );
}

function Dust({ reduce }: { reduce: boolean }) {
  const ref = useRef<THREE.Points>(null);
  const data = useMemo(() => {
    const n = 160;
    const positions = new Float32Array(n * 3);
    const speeds = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      positions[i * 3] = (pseudo(i) - 0.5) * 16;
      positions[i * 3 + 1] = pseudo(i + 1) * 12 - 2;
      positions[i * 3 + 2] = (pseudo(i + 2) - 0.5) * 16;
      speeds[i] = 0.06 + pseudo(i + 3) * 0.12;
    }
    return { positions, speeds, n };
  }, []);
  useFrame((_, dt) => {
    if (reduce || !ref.current) return;
    const attr = ref.current.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < data.n; i++) {
      let y = attr.getY(i) + data.speeds[i] * dt;
      if (y > 10) y = -2;
      attr.setY(i, y);
    }
    attr.needsUpdate = true;
  });
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#f5d9b0" size={0.05} sizeAttenuation transparent opacity={0.5} depthWrite={false} />
    </points>
  );
}

function TowerCamera({ progress, reduce, floors }: { progress: number; reduce: boolean; floors: number[] }) {
  const { camera, pointer } = useThree();
  const ride = useRef(progress);
  const look = useMemo(() => new THREE.Vector3(), []);
  const total = (floors.length - 1) * SPACING;
  useFrame((state, dt) => {
    ride.current = reduce ? progress : THREE.MathUtils.damp(ride.current, progress, 4.2, dt);
    const p = ride.current;
    const focus = p * total;
    const drift = reduce ? 0 : Math.sin(state.clock.elapsedTime * 0.22) * 0.22;
    const k = reduce ? 1 : Math.min(1, dt * 3);
    camera.position.x += ((10.8 + pointer.x * 0.8 + drift) - camera.position.x) * k;
    camera.position.y += ((3.6 + p * total * 0.72) - camera.position.y) * k;
    camera.position.z += ((13.2 + pointer.y * 0.5) - camera.position.z) * k;
    look.set(0, focus * 0.85 - 0.2, 0);
    camera.lookAt(look);
  });
  return null;
}

function TowerWorld({ building, floors, floor, progress, reduce, onSelectFloor }: {
  building: JourneyBuilding; floors: number[]; floor: number; progress: number; reduce: boolean; onSelectFloor: (f: number) => void;
}) {
  return (
    <>
      <color attach="background" args={[BG]} />
      <fogExp2 attach="fog" args={[BG, 0.03]} />
      <ambientLight intensity={0.38} color="#f3d3a3" />
      <directionalLight position={[8, 14, 8]} intensity={1.05} color="#ffd9a8" />
      <pointLight position={[0, -0.8, 7]} intensity={10} distance={20} color={WARM} />
      <Stars />
      <Ground />
      <Tower building={building} floors={floors} currentFloor={floor} onSelectFloor={onSelectFloor} />
      <Dust reduce={reduce} />
      <TowerCamera progress={progress} reduce={reduce} floors={floors} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Room stage + live finishes                                          */
/* ------------------------------------------------------------------ */

function RoomModel({ url, ...props }: { url: string } & Omit<FinishModelProps, 'scene'>) {
  const gltf = useLoader(GLTFLoader, url, (loader) => { loader.setMeshoptDecoder(MeshoptDecoder); });
  // Kitchens and bathrooms come apart here, so they can be picked up. The picture is the same.
  const scene = useMemo(() => itemise(gltf.scene), [gltf.scene]);
  return <FinishModel scene={scene} {...props} />;
}

/* ------------------------------------------------------------------ */
/* Public stage                                                        */
/* ------------------------------------------------------------------ */

export interface TowerStageProps {
  building: JourneyBuilding;
  floors: number[];
  floor: number;
  progress: number;
  reduce: boolean;
  onSelectFloor: (floor: number) => void;
  /** When set, the stage shows this room's GLB instead of the tower. */
  glbUrl?: string;
  finish: FinishState;
  /** Changes on every press of a view button, so the camera returns even to the current view. */
  viewTick: number;
  onModelReady?: (info: StudioInfo) => void;
  extras?: FinishModelProps['extras'];
}

export function TowerStage({ building, floors, floor, progress, reduce, onSelectFloor, glbUrl, finish, viewTick, onModelReady, extras }: TowerStageProps) {
  const phone = typeof window !== 'undefined' && (window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches);
  return (
    <Canvas
      // The room only draws when something changes, so it can afford sharper grout lines.
      dpr={glbUrl ? [1, phone ? 1.5 : 2] : [1, phone ? 1.25 : 1.6]}
      frameloop={glbUrl ? 'demand' : 'always'}
      // Pointer maths uses offsets inside the canvas, so page scrolling need not re-measure it (or redraw).
      // Layout size, not the size on screen: the stage is still growing in when this is measured.
      resize={{ scroll: false, offsetSize: true }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      camera={{ fov: 40, near: 0.05, far: 220, position: [10.6, 1.8, 12.8] }}
      style={{ width: '100%', height: '100%', display: 'block' }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        gl.setClearColor('#171310');
      }}
    >
      {glbUrl ? (
        <Suspense fallback={null}>
          <RoomModel key={glbUrl} url={glbUrl} state={finish} viewTick={viewTick} reduceMotion={reduce} onReady={onModelReady} extras={extras} />
        </Suspense>
      ) : (
        <TowerWorld building={building} floors={floors} floor={floor} progress={progress} reduce={reduce} onSelectFloor={onSelectFloor} />
      )}
    </Canvas>
  );
}
