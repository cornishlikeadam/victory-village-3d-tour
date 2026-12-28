// React side of the lit buildings: the camera, the hand, and when to draw.
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { JourneyBuilding } from '../lib/journey';
import type { BuildingLayout } from '../tower/layout';
import { LightVillage, type LightWish } from './lights';

export interface LightStageProps {
  label: string;
  layouts: BuildingLayout[];
  building?: JourneyBuilding;
  /** Index of the open floor. */
  floor?: number;
  wishes: Map<string, LightWish>;
  selected: string | null;
  reduce: boolean;
  onPick: (id: string) => void;
}

const START = 0.62;
/** How much of the picture's height the buildings may use, and how far up they sit, clear of the replay bar. */
const HIGH = 0.78, LIFT = 0.07;
const TURN = 0.0044;
const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));

function Lights({ layouts, building, floor, wishes, selected, reduce, onPick }: Omit<LightStageProps, 'label'>) {
  const { gl, scene, invalidate, size } = useThree();
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const panel = useMemo(() => parseFloat(getComputedStyle(gl.domElement).getPropertyValue('--tower-panel-w')) || 0, [gl, size]);
  const aspect = Math.max(size.width - 2 * panel, size.width * 0.3) / Math.max(1, size.height);
  const deep = aspect < 1.5;
  const village = useRef<LightVillage | null>(null);
  const seen = useRef(false);
  const goal = useRef({ turn: 0, held: false });
  const now = useRef({ turn: 0, far: 0, at: new THREE.Vector3(), tilt: 0.5, placed: false });
  const pick = useRef(onPick);
  pick.current = onPick;

  useLayoutEffect(() => {
    const made = new LightVillage(layouts, deep, !reduce && !seen.current);
    seen.current = true;
    village.current = made;
    now.current.placed = false;
    scene.add(made.root);
    invalidate();
    return () => { scene.remove(made.root); made.dispose(); village.current = null; };
    // Reduced motion only matters for the first lighting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deep, invalidate, layouts, scene]);
  useLayoutEffect(() => { village.current?.setWishes(wishes); invalidate(); }, [deep, invalidate, layouts, wishes]);
  useLayoutEffect(() => { village.current?.setFocus(building, floor); goal.current.turn = wrap(goal.current.turn); now.current.turn = wrap(now.current.turn); invalidate(); }, [building, deep, floor, invalidate, layouts]);
  useLayoutEffect(() => { village.current?.setMark(selected); invalidate(); }, [deep, invalidate, layouts, selected]);
  useLayoutEffect(() => { invalidate(); }, [invalidate, size]);

  // Sideways turns the buildings. Up and down stays with the page, so a thumb can always scroll past.
  useEffect(() => {
    const canvas = gl.domElement;
    const caster = new THREE.Raycaster();
    const point = new THREE.Vector2();
    let press: { id: number; x: number; y: number; turn: number; moved: boolean; trail: { x: number; t: number }[] } | null = null;
    const down = (e: PointerEvent) => {
      if (press || (e.pointerType === 'mouse' && e.button !== 0)) return;
      goal.current.turn = now.current.turn;
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: goal.current.turn, moved: false, trail: [] };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    };
    const move = (e: PointerEvent) => {
      if (press?.id !== e.pointerId) return;
      const dx = e.clientX - press.x;
      if (!press.moved && Math.hypot(dx, e.clientY - press.y) < 6) return;
      press.moved = true;
      goal.current.held = true;
      goal.current.turn = press.turn - dx * TURN;
      press.trail.push({ x: goal.current.turn, t: e.timeStamp });
      while (press.trail.length > 2 && e.timeStamp - press.trail[0].t > 90) press.trail.shift();
      invalidate();
    };
    const up = (e: PointerEvent) => {
      if (press?.id !== e.pointerId) return;
      const { moved, trail } = press;
      press = null;
      goal.current.held = false;
      const first = trail[0], last = trail[trail.length - 1];
      if (moved && !reduce && last && last.t > first.t && e.timeStamp - last.t < 60) goal.current.turn += Math.max(-0.5, Math.min(0.5, ((last.x - first.x) / (last.t - first.t)) * 160));
      invalidate();
      if (moved || e.type !== 'pointerup') return;
      const box = canvas.getBoundingClientRect();
      point.set(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1);
      caster.setFromCamera(point, camera);
      const id = village.current?.pick(caster.ray);
      if (id) pick.current(id);
    };
    const keys = canvas.closest<HTMLElement>('.light-stage');
    const key = (e: KeyboardEvent) => {
      if (e.target !== keys || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      goal.current.turn += e.key === 'ArrowLeft' ? 0.3 : -0.3;
      e.preventDefault();
      invalidate();
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    keys?.addEventListener('keydown', key);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      keys?.removeEventListener('keydown', key);
    };
  }, [camera, gl, invalidate, reduce]);

  const away = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, delta) => {
    const v = village.current;
    if (!v) return;
    const dt = Math.min(delta, 0.05);
    const at = now.current;
    const lights = v.step(dt, reduce);
    v.setHeight(gl.domElement.height);
    const boxes = v.bounds(building, floor);
    const target = boxes.reduce((all, box) => all.union(box), new THREE.Box3()).getCenter(new THREE.Vector3());
    // Between the title at the top and the replay bar at the bottom.
    const tilt = floor !== undefined ? 0.92 : building ? 0.42 : deep ? 0.72 : 0.44;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const azimuth = START + goal.current.turn;
    /** How far back every corner still fits, for a turn. */
    const reach = (angle: number) => {
      away.set(Math.sin(angle) * Math.cos(tilt), Math.sin(tilt), Math.cos(angle) * Math.cos(tilt));
      const right = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle));
      const up = new THREE.Vector3().crossVectors(away, right);
      let far = 0;
      for (const box of boxes) for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const r = new THREE.Vector3(x, y, z).sub(target);
        far = Math.max(far, r.dot(away) + Math.max(Math.abs(r.dot(right)) / (tan * aspect), Math.abs(r.dot(up)) / (tan * HIGH)));
      }
      return far;
    };
    const far = reach(azimuth) * 1.03;
    const jump = reduce || !at.placed;
    const ease = (from: number, to: number, rate: number, near: number) => (jump || Math.abs(to - from) < near ? to : THREE.MathUtils.damp(from, to, rate, dt));
    at.turn = ease(at.turn, goal.current.turn, goal.current.held ? 20 : 6, 0.0005);
    at.far = ease(at.far, far, 4, 0.02);
    at.tilt = ease(at.tilt, tilt, 4, 0.0005);
    at.at.set(ease(at.at.x, target.x, 4, 0.01), ease(at.at.y, target.y, 4, 0.01), ease(at.at.z, target.z, 4, 0.01));
    at.placed = true;
    const angle = START + at.turn;
    camera.position.set(Math.sin(angle) * Math.cos(at.tilt), Math.sin(at.tilt), Math.cos(angle) * Math.cos(at.tilt)).multiplyScalar(at.far).add(at.at);
    camera.lookAt(at.at);
    camera.translateY(-at.far * tan * 2 * LIFT);
    const still = at.turn === goal.current.turn && at.far === far && at.tilt === tilt && at.at.equals(target);
    if (lights || !still) invalidate();
  });
  return null;
}

export function LightStage({ label, ...props }: LightStageProps) {
  return (
    <div className="light-stage" tabIndex={0} role="group" aria-label={`${label}. Left and right arrow keys turn it.`}>
      <Canvas
        dpr={[1, 1.75]} frameloop="demand" resize={{ scroll: false, offsetSize: true }}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        camera={{ fov: 28, near: 1, far: 2400, position: [120, 80, 160] }}
        style={{ width: '100%', height: '100%', display: 'block', touchAction: 'pan-y' }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; gl.setClearColor('#08080c'); }}
      >
        <Lights {...props} />
      </Canvas>
    </div>
  );
}
