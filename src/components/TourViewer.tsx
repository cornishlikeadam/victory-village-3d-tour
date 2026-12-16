// Full-screen immersive splat tour: walk/orbit camera, 3D hotspots with camera
// flights, thumbnail strip, floor-plan minimap, loader, fallback, flip.
// Data comes only from src/data/tour.json (see src/data/tourRegistry.ts).
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';
import {
  Bath, BedDouble, ChevronLeft, ChevronRight, Compass, CookingPot, DoorOpen, Expand, Footprints, Info, Map as MapIcon,
  Maximize, Minimize, RefreshCw, RotateCcw, RotateCw, Sofa, X, Footprints as StairsIcon,
} from 'lucide-react';
import { SUITE_BASE } from '../config';
import { TOUR, TOUR_STOPS, openingStop, sceneById } from '../data/tourRegistry';
import { planById } from '../data/floorplanRegistry';
import { parseViewBox } from '../lib/floorplans';
import { labelOccluded, pathSampler, walkPath, walkSegmentIsClear, type FloorPoint } from '../lib/scanNavigation';
import { scanBadge } from '../lib/spatialData';
import { recordScanTiming } from '../lib/scanTimings';
import renderPacks from '../data/renderPacks.json';
import { resolveOptionalAssetUrl, resolveSplatUrl } from '../lib/splatUrl';
import { clampToBounds, easeInOutCubic, headingOnPlan, worldToPlan, type HotspotIcon, type TourHotspot, type TourScene, type Vec3 } from '../lib/tourData';
import { VControls } from './VControls';

const GlbViewer = lazy(() => import('./GlbViewer').then((m) => ({ default: m.GlbViewer })));

const FLIP_KEY = 'vv3d-tour-flip:';
const LOAD_TIMEOUT_MS = 30_000;
const FLIGHT_MS = 1050;
const FADE_MS = 280;
const SLATE = '#1f2a37';
const localMedia = (url?: string) => resolveOptionalAssetUrl(url, url?.startsWith('/tour-media/') ? '' : SUITE_BASE);
const sceneMode = (scene: TourScene) => scene.kind === 'demo' ? 'orbit' : 'walk';

type Pose = { position: Vec3; target: Vec3 };
type Phase = 'gate' | 'loading' | 'preparing' | 'ready' | 'error';
type Quality = 'sharp' | 'fast';
type SlimPack = { dir: string; v: string; dollhouseFile: string; glbFile: string; glbPath?: string };
const PACKS = renderPacks as Record<string, SlimPack>;

const ICONS: Record<HotspotIcon, typeof Info> = {
  door: DoorOpen, bed: BedDouble, sofa: Sofa, bath: Bath, kitchen: CookingPot, stairs: StairsIcon, info: Info,
};

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function isPhone() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
}
function saveDataOn() {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(c?.saveData);
}
function webgl2Ok() {
  try {
    return Boolean(window.WebGL2RenderingContext && document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}
const readFlip = (id: string) => { try { return localStorage.getItem(FLIP_KEY + id) === '1'; } catch { return false; } };
const writeFlip = (id: string, v: boolean) => { try { localStorage.setItem(FLIP_KEY + id, v ? '1' : '0'); } catch { /* ignore */ } };
const mb = (bytes: number) => (bytes / 1_000_000).toFixed(1);

class CanvasBoundary extends Component<{ onError: (m: string) => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err: unknown) { this.props.onError(err instanceof Error ? err.message : 'The 3D view could not start.'); }
  render() { return this.state.failed ? null : this.props.children; }
}

/** Catches a failed lazy chunk (e.g. GlbViewer offline) so the fallback never goes blank. */
class SafeBoundary extends Component<{ fallback: React.ReactNode; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** Imperative handle the overlay uses to move the camera. */
interface Rig {
  /** Request frames (demand frameloop) while outside input such as the joystick is active. */
  wake: () => void;
  flyTo: (pose: Pose, ms: number) => boolean;
  setPose: (pose: Pose) => void;
  pose: () => Pose;
  /** Fly back to the given pose (default: the scene start pose) and undo wheel/pinch zoom. */
  reset: (ms: number, pose?: Pose) => boolean;
}

// ---------- inside the Canvas ----------

function SplatLayer({ scene, url, flipped, lodScale, budget, onProgress, onLoaded, onFirstFrame, onError }: {
  scene: TourScene; url: string; flipped: boolean; lodScale: number; budget?: number;
  onProgress: (loaded: number, total: number) => void;
  onLoaded: () => void; onFirstFrame: () => void; onError: (m: string) => void;
}) {
  const { gl, scene: three, invalidate } = useThree();
  const cb = useRef({ onProgress, onLoaded, onFirstFrame, onError });
  cb.current = { onProgress, onLoaded, onFirstFrame, onError };
  const meshRef = useRef<SplatMesh | null>(null);
  const sparkRef = useRef<SparkRenderer | null>(null);
  const hasDrawn = useRef(false);

  useEffect(() => {
    let dead = false;
    hasDrawn.current = false;
    const spark = new SparkRenderer({ renderer: gl, lodSplatCount: budget, onDirty: () => { if (!dead) invalidate(); } });
    const mesh = new SplatMesh({
      url,
      lod: true,
      lodScale,
      paged: url.split(/[?#]/)[0].toLowerCase().endsWith('.rad'),
      onProgress: (e) => { if (!dead) cb.current.onProgress(e.loaded, e.total); },
    });
    sparkRef.current = spark;
    meshRef.current = mesh;
    three.add(spark, mesh);
    invalidate();
    mesh.initialized
      .then(() => {
        if (dead) return;
        cb.current.onLoaded();
        invalidate();
      })
      .catch((e: unknown) => { if (!dead) cb.current.onError(e instanceof Error ? e.message : 'The splat file could not be loaded.'); });
    return () => {
      dead = true;
      sparkRef.current = null;
      meshRef.current = null;
      three.remove(mesh, spark);
      mesh.dispose();
      spark.dispose();
    };
  }, [budget, gl, invalidate, lodScale, three, url]);

  useFrame(() => {
    if (hasDrawn.current || !sparkRef.current?.activeSplats) return;
    hasDrawn.current = true;
    // useFrame runs before Three draws. Release the poster on the following paint.
    const spark = sparkRef.current;
    requestAnimationFrame(() => {
      if (sparkRef.current !== spark) return;
      cb.current.onFirstFrame();
      invalidate();
    });
  });

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const [rx, ry, rz] = scene.rotation;
    mesh.rotation.set(THREE.MathUtils.degToRad(rx) + (flipped ? Math.PI : 0), THREE.MathUtils.degToRad(ry), THREE.MathUtils.degToRad(rz), 'XYZ');
    mesh.updateMatrixWorld(true);
    invalidate();
  }, [budget, flipped, invalidate, lodScale, scene.rotation, url]);

  return null;
}

function CameraRig({ scene, openingPose, mode, rigRef, moveRef, hotspots, activeId, ready, markerRefs, onPose }: {
  scene: TourScene;
  openingPose: Pose;
  activeId: string | null;
  ready: boolean;
  mode: 'walk' | 'orbit';
  rigRef: React.MutableRefObject<Rig | null>;
  moveRef: React.MutableRefObject<{ x: number; y: number }>;
  hotspots: TourHotspot[];
  markerRefs: React.MutableRefObject<Map<string, HTMLElement>>;
  onPose: (x: number, z: number, dirX: number, dirZ: number) => void;
}) {
  const { camera, gl, invalidate, size } = useThree();
  const cam = camera as THREE.PerspectiveCamera;
  const orbitRef = useRef<OrbitControls | null>(null);
  const keys = useRef<Record<string, boolean>>({});
  const yaw = useRef(0);
  const pitch = useRef(0);
  const flight = useRef<null | { t0: number; ms: number; fromPos: THREE.Vector3; toPos: THREE.Vector3; fromQ: THREE.Quaternion; toQ: THREE.Quaternion; fromT: THREE.Vector3; toT: THREE.Vector3; sample?: (t: number) => FloorPoint }>(null);
  const lastPoseSent = useRef(0);
  const tmp = useMemo(() => ({ v: new THREE.Vector3(), d: new THREE.Vector3(), m: new THREE.Matrix4() }), []);
  const diag = scene.bounds ? new THREE.Vector3(...scene.bounds.max).sub(new THREE.Vector3(...scene.bounds.min)).length() : 6;
  const speed = scene.kind === 'capture' ? 1.25 : 0.75;
  const grid = scene.navigation;
  const orbitTarget = useRef<Vec3>(scene.startCamera.target);
  const lastPose = useRef({ x: Infinity, z: Infinity, dx: Infinity, dz: Infinity });

  const syncAngles = useCallback(() => {
    const e = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ');
    yaw.current = e.y;
    pitch.current = THREE.MathUtils.clamp(e.x, -1.4, 1.4);
  }, [cam]);

  const lookQuat = (pos: THREE.Vector3, target: THREE.Vector3) => {
    tmp.m.lookAt(pos, target, new THREE.Vector3(0, 1, 0));
    return new THREE.Quaternion().setFromRotationMatrix(tmp.m);
  };

  const setPose = useCallback((p: Pose) => {
    flight.current = null;
    cam.position.set(...p.position);
    cam.lookAt(...p.target);
    syncAngles();
    orbitTarget.current = p.target;
    if (orbitRef.current) { orbitRef.current.target.set(...(scene.orbitCenter ?? p.target)); orbitRef.current.enabled = true; orbitRef.current.update(); }
    invalidate();
  }, [cam, invalidate, scene.orbitCenter, syncAngles]);

  // Start inside the splat at the scene's start camera, eye at cameraHeight.
  useEffect(() => {
    cam.near = 0.05;
    cam.far = 500;
    cam.fov = scene.startCamera.fov;
    cam.updateProjectionMatrix();
    setPose(openingPose);
  }, [cam, openingPose, scene.startCamera.fov, setPose]);

  useEffect(() => {
    rigRef.current = {
      wake: () => invalidate(),
      setPose,
      pose: () => {
        cam.getWorldDirection(tmp.d);
        const t = cam.position.clone().add(tmp.d.multiplyScalar(1));
        return { position: cam.position.toArray() as Vec3, target: (mode === 'orbit' && orbitRef.current ? orbitRef.current.target.toArray() : t.toArray()) as Vec3 };
      },
      reset: (ms, pose) => {
        cam.fov = scene.startCamera.fov;
        cam.updateProjectionMatrix();
        return rigRef.current?.flyTo(pose ?? scene.startCamera, ms) ?? false;
      },
      flyTo: (p, ms) => {
        if (mode === 'orbit' && grid) return false;
        if (ms <= 0) { setPose(p); return true; }
        const path = grid ? walkPath(grid, [cam.position.x, cam.position.z], [p.position[0], p.position[2]]) : undefined;
        if (path === null) return false;
        const toPos = new THREE.Vector3(...p.position);
        const toT = new THREE.Vector3(...(mode === 'orbit' ? scene.orbitCenter ?? p.target : p.target));
        cam.getWorldDirection(tmp.d);
        const fromT = orbitRef.current && mode === 'orbit' ? orbitRef.current.target.clone() : cam.position.clone().add(tmp.d);
        flight.current = { t0: performance.now(), ms, fromPos: cam.position.clone(), toPos, fromQ: cam.quaternion.clone(), toQ: lookQuat(toPos, toT), fromT, toT, sample: path ? pathSampler(path) : undefined };
        if (orbitRef.current) orbitRef.current.enabled = false;
        invalidate();
        return true;
      },
    };
    return () => { rigRef.current = null; };
  });
  useEffect(() => { invalidate(); }, [activeId, invalidate, ready]);

  const orbitPivot = scene.orbitCenter ?? scene.startCamera.target;

  useEffect(() => {
    flight.current = null;
    if (mode === 'walk') {
      cam.position.y = scene.cameraHeight;
      clampToBounds(cam.position, scene.bounds);
      syncAngles();
    }
    invalidate();
  }, [cam, invalidate, mode, scene.bounds, scene.cameraHeight, syncAngles]);

  // Walk-mode input: one-pointer drag looks, two-pointer pinch / wheel zooms (fov).
  useEffect(() => {
    const el = gl.domElement;
    el.style.touchAction = 'none';
    const pts = new Map<number, { x: number; y: number }>();
    let pinch0 = 0;
    let fov0 = cam.fov;
    const setFov = (f: number) => { cam.fov = THREE.MathUtils.clamp(f, 30, 90); cam.updateProjectionMatrix(); invalidate(); };
    const down = (e: PointerEvent) => {
      if (mode !== 'walk') return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); fov0 = cam.fov; }
    };
    const move = (e: PointerEvent) => {
      if (mode !== 'walk' || !pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId)!;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0 > 0) setFov(fov0 * (pinch0 / d));
        return;
      }
      flight.current = null;
      yaw.current += (e.clientX - prev.x) * 0.004;
      pitch.current = THREE.MathUtils.clamp(pitch.current + (e.clientY - prev.y) * 0.004, -1.4, 1.4);
      cam.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
      invalidate();
    };
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = 0; };
    const wheel = (e: WheelEvent) => { if (mode !== 'walk') return; e.preventDefault(); setFov(cam.fov + e.deltaY * 0.03); };
    const kd = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      // Cmd/Ctrl/Alt shortcuts: macOS never sends the letter's keyup, so don't start walking.
      if (e.metaKey || e.ctrlKey || e.altKey) { keys.current = {}; return; }
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
        keys.current[k] = true;
        if (k.startsWith('arrow')) e.preventDefault();
        invalidate();
      }
    };
    const ku = (e: KeyboardEvent) => {
      if (e.key === 'Meta' || e.key === 'Control' || e.key === 'Alt') keys.current = {};
      else keys.current[e.key.toLowerCase()] = false;
      invalidate();
    };
    const blur = () => { keys.current = {}; };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
    };
  }, [cam, gl, invalidate, mode]);

  useFrame((_, delta) => {
    // Cap the step at 0.25 s so a slow device still walks at real speed without jumping through walls.
    const dt = Math.min(delta, 0.25);
    let moving = false;

    const f = flight.current;
    if (f) {
      const t = Math.min(1, (performance.now() - f.t0) / f.ms);
      const k = easeInOutCubic(t);
      cam.position.lerpVectors(f.fromPos, f.toPos, k);
      if (f.sample) {
        const [x, z] = f.sample(k);
        cam.position.x = x;
        cam.position.z = z;
      }
      if (mode === 'orbit' && orbitRef.current) {
        orbitRef.current.target.lerpVectors(f.fromT, f.toT, k);
        cam.lookAt(orbitRef.current.target);
      } else {
        cam.quaternion.slerpQuaternions(f.fromQ, f.toQ, k);
      }
      if (t >= 1) {
        flight.current = null;
        syncAngles();
        orbitTarget.current = f.toT.toArray() as Vec3;
        if (orbitRef.current) { orbitRef.current.enabled = true; orbitRef.current.update(); }
      }
      moving = true;
    } else if (mode === 'walk') {
      const k = keys.current;
      const joy = moveRef.current;
      if (Math.abs(joy.x) > 0.01 || Math.abs(joy.y) > 0.01) moving = true;
      const fwd = (k['w'] || k['arrowup'] ? 1 : 0) - (k['s'] || k['arrowdown'] ? 1 : 0) - joy.y;
      const right = (k['d'] || k['arrowright'] ? 1 : 0) - (k['a'] || k['arrowleft'] ? 1 : 0) + joy.x;
      if (Math.abs(fwd) > 0.01 || Math.abs(right) > 0.01) {
        const s = (k['shift'] ? 2 : 1) * speed * dt;
        const sin = Math.sin(yaw.current);
        const cos = Math.cos(yaw.current);
        tmp.v.set(-sin * fwd + cos * right, 0, -cos * fwd - sin * right);
        if (tmp.v.lengthSq() > 1) tmp.v.normalize();
        const x = cam.position.x + tmp.v.x * s;
        const z = cam.position.z + tmp.v.z * s;
        if (!grid || walkSegmentIsClear(grid, [cam.position.x, cam.position.z], [x, z])) {
          cam.position.x = x;
          cam.position.z = z;
        } else if (walkSegmentIsClear(grid, [cam.position.x, cam.position.z], [x, cam.position.z])) {
          cam.position.x = x;
        } else if (walkSegmentIsClear(grid, [cam.position.x, cam.position.z], [cam.position.x, z])) {
          cam.position.z = z;
        }
        clampToBounds(cam.position, scene.bounds);
        cam.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
        moving = true;
      }
    }

    // Keep the selected marker first, then fill remaining space nearest-first.
    cam.updateMatrixWorld();
    cam.getWorldDirection(tmp.d);
    if (ready) {
      const view = hotspots.map((h) => ({
        h, el: markerRefs.current.get(h.id),
        distance: tmp.v.set(...h.position).distanceTo(cam.position),
      })).sort((a, b) => Number(b.h.id === activeId) - Number(a.h.id === activeId) || a.distance - b.distance);
      const shown: Array<{ left: number; top: number; right: number; bottom: number }> = [];
      for (const { h, el, distance } of view) {
        if (!el) continue;
        const behind = tmp.v.set(...h.position).sub(cam.position).dot(tmp.d) <= 0.05;
        const occluded = grid && labelOccluded(grid, [cam.position.x, cam.position.z], [h.position[0], h.position[2]]);
        tmp.v.set(...h.position).project(cam);
        const x = ((tmp.v.x + 1) / 2) * size.width;
        const y = ((1 - tmp.v.y) / 2) * size.height;
        const box = { left: x - el.offsetWidth / 2, right: x + el.offsetWidth / 2, top: y - el.offsetHeight, bottom: y };
        const overlap = shown.some((b) => box.left < b.right + 8 && box.right > b.left - 8 && box.top < b.bottom + 8 && box.bottom > b.top - 8);
        const outside = box.left < 8 || box.right > size.width - 8 || box.top < 84 || box.bottom > size.height - 146;
        const hidden = behind || occluded || overlap || outside;
        el.style.visibility = hidden ? 'hidden' : 'visible';
        if (hidden) continue;
        shown.push(box);
        el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        el.style.opacity = String(THREE.MathUtils.clamp(1.2 - distance / diag, 0.3, 1));
      }
    }

    const now = performance.now();
    // Throttled while moving; always sent on the frame the camera comes to rest.
    const lp = lastPose.current;
    const changed = Math.abs(lp.x - cam.position.x) > 1e-4 || Math.abs(lp.z - cam.position.z) > 1e-4 || Math.abs(lp.dx - tmp.d.x) > 1e-4 || Math.abs(lp.dz - tmp.d.z) > 1e-4;
    if (changed && (!moving || now - lastPoseSent.current > 90)) {
      lastPoseSent.current = now;
      lastPose.current = { x: cam.position.x, z: cam.position.z, dx: tmp.d.x, dz: tmp.d.z };
      onPose(cam.position.x, cam.position.z, tmp.d.x, tmp.d.z);
    }
    if (moving) invalidate();
  });

  return mode === 'orbit' ? (
    <VControls enableDamping={!reducedMotion()} target={orbitPivot} controlsRef={orbitRef} lockTarget
      level={scene.kind === 'capture'} minDistance={scene.kind === 'capture' ? 0.3 : 0.15} maxDistance={scene.orbitRadius ?? Math.max(2, diag)} />
  ) : null;
}

// ---------- overlay pieces ----------

function Minimap({ sceneId, cam, activeId, expanded, onExpand, onClose, onPick }: {
  sceneId: string;
  cam: { x: number; z: number; dx: number; dz: number } | null;
  activeId: string | null;
  expanded: boolean;
  onExpand: () => void;
  onClose: () => void;
  onPick: (h: TourHotspot) => void;
}) {
  const align = TOUR.floorplan.alignments[sceneId];
  const plan = planById(align?.planId);
  if (!plan || !align) return null;
  const [x0, y0, W, H] = parseViewBox(plan.viewBox)!;
  const at = (x: number, z: number) => worldToPlan(align, x, z);
  const camPt = cam ? at(cam.x, cam.z) : null;
  const planHeading = cam ? headingOnPlan(align, cam.dx, cam.dz) : 0;
  const heading = Math.atan2(Math.sin(planHeading) * H, Math.cos(planHeading) * W);
  const cone = W * 0.105;
  const spread = 0.5;
  const pois = plan.pois.flatMap((poi) => {
    const stop = TOUR.hotspots.find((h) => h.id === poi.view3d?.hotspotId && h.sceneId === sceneId);
    return stop && poi.x !== null && poi.y !== null ? [{ poi, stop, x: (poi.x - x0) / W, y: (poi.y - y0) / H }] : [];
  });
  const selectedRoom = pois.find(({ stop }) => stop.id === activeId)?.poi.roomId;

  return (
    <div className={expanded ? 'w-full max-w-[min(640px,72dvh)]' : 'w-full'}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="truncate px-2 text-[0.75rem] font-medium text-white/85">{plan.title} · Plan</p>
        <div className="flex gap-1">
          {!expanded && (
            <button type="button" onClick={onExpand} aria-label="Expand floor plan" className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20">
              <Expand className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={onClose} aria-label={expanded ? 'Close expanded floor plan' : 'Close floor plan'} className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="relative">
        <svg viewBox={plan.viewBox} className="block w-full rounded-[10px] bg-[#f5f0e7]" role="img" aria-label="Floor-plan minimap" data-testid="minimap">
          {plan.rooms.map((room) => (
            <path key={room.id} d={room.d} fill={room.id === selectedRoom ? '#f9dfad' : '#fffdf8'} />
          ))}
          {plan.walls.map(({ d }, i) => (<path key={i} d={d} fill="none" stroke="#526071" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />))}
          {camPt && (() => {
            const x = x0 + camPt.x * W;
            const y = y0 + camPt.y * H;
            return (
              <g data-testid="minimap-camera" data-x={camPt.x.toFixed(4)} data-y={camPt.y.toFixed(4)} data-heading={heading.toFixed(3)}>
                <path d={`M ${x} ${y} L ${x + cone * Math.cos(heading - spread)} ${y + cone * Math.sin(heading - spread)} A ${cone} ${cone} 0 0 1 ${x + cone * Math.cos(heading + spread)} ${y + cone * Math.sin(heading + spread)} Z`}
                  fill="#425c74" fillOpacity="0.28" stroke="#425c74" strokeWidth="1.4" />
                <circle cx={x} cy={y} r={W * 0.015} fill="#314a61" stroke="#fff" strokeWidth="1.6" />
              </g>
            );
          })()}
        </svg>
        {pois.map(({ poi, stop, x, y }) => (
          <button key={stop.id} type="button" aria-label={`Go to ${poi.label}`} aria-pressed={stop.id === activeId} title={poi.label}
            data-testid={`minimap-hotspot-${stop.id}`} onClick={() => onPick(stop)}
            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
            className="absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full focus-visible:ring-2 focus-visible:ring-slate-900">
            <span className={`h-3.5 w-3.5 rounded-full border-2 border-white shadow ${stop.id === activeId ? 'bg-amber-600 ring-2 ring-amber-400/65' : 'bg-slate-600'}`} />
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- the viewer ----------

export function TourViewer({ initialSceneId, onClose, initialPose, initialStopId, onStopChange, hashSync = true, variant = 'fullscreen', closeLabel = 'Close tour and return to the checklist' }: {
  initialSceneId: string;
  onClose: () => void;
  /** Start here instead of the scene's startCamera (Spatial Studio POIs). Splat coordinates. */
  initialPose?: Pose;
  initialStopId?: string;
  onStopChange?: (stop: TourHotspot) => void;
  /** Keep #/tour/<sceneId> in the address bar. Off when opened from the Spatial Studio. */
  hashSync?: boolean;
  /** 'modal' is an inset dialog on desktop (>=1024px) and still full screen on phones. */
  variant?: 'fullscreen' | 'modal';
  closeLabel?: string;
}) {
  const phone = useMemo(isPhone, []);
  const glOk = useMemo(webgl2Ok, []);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<Rig | null>(null);
  const moveRef = useRef({ x: 0, y: 0 });
  const markerRefs = useRef(new Map<string, HTMLElement>());
  const sceneSwitch = useRef<number | undefined>();
  const openedAt = useRef(performance.now());
  const stripRef = useRef<HTMLDivElement | null>(null);

  const [sceneId, setSceneId] = useState(initialSceneId);
  const scene = sceneById(sceneId) ?? TOUR.scenes[0];
  const lowPower = phone || saveDataOn() || navigator.hardwareConcurrency <= 4 ||
    ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
  const [quality, setQuality] = useState<Quality>(lowPower ? 'fast' : 'sharp');
  const [splatMode, setSplatMode] = useState<'raw' | 'smoothed'>(() => {
    const q = new URLSearchParams(window.location.search).get('splat');
    return q === 'raw' || q === 'smoothed' ? q : scene.smoothedUrl ? 'smoothed' : 'raw';
  });
  const [mode, setMode] = useState<'walk' | 'orbit'>(() => sceneMode(scene));
  const [openingPose, setOpeningPose] = useState<Pose>(() => initialPose ?? openingStop(scene, initialStopId)?.cameraPose ?? scene.startCamera);
  const [flipped, setFlipped] = useState(() => readFlip(scene.id));
  const [attempt, setAttempt] = useState(0);
  const activeSizeMB = splatMode === 'smoothed' && scene.smoothedUrl ? (scene.smoothedSizeMB ?? scene.sizeMB) : scene.sizeMB;
  const gated = phone || activeSizeMB > 30 || saveDataOn();
  const [phase, setPhase] = useState<Phase>(gated ? 'gate' : 'loading');
  const [bytes, setBytes] = useState({ loaded: 0, total: 0 });
  const [error, setError] = useState('');
  const [activeId, setActiveId] = useState<string | null>(() => openingStop(scene, initialStopId)?.id ?? null);
  const [poseText, setPoseText] = useState('');
  const authoring = import.meta.env.DEV && new URLSearchParams(window.location.search).has('authoring');
  const [firstFrameMs, setFirstFrameMs] = useState<number | undefined>();
  const [infoOpen, setInfoOpen] = useState(false);
  const [savedPose, setSavedPose] = useState<{ id: string; pose: Pose }>();
  useEffect(() => () => window.clearTimeout(sceneSwitch.current), []);
  const [cardOpen, setCardOpen] = useState(false);
  const [fade, setFade] = useState(false);
  const [mapOpen, setMapOpen] = useState(!phone);
  const [mapExpanded, setMapExpanded] = useState(false);
  const mapModalRef = useRef<HTMLDivElement | null>(null);
  // Expanded plan is a modal: focus goes in, Tab stays in, focus returns to the viewer on close.
  useEffect(() => {
    if (!mapExpanded) return;
    const box = mapModalRef.current;
    const focusables = () => Array.from(box?.querySelectorAll<HTMLElement>('button, [tabindex="0"]') ?? []);
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (!f.length) return;
      const i = f.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i === f.length - 1 ? 0 : i + 1);
      e.preventDefault();
      f[next].focus();
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); rootRef.current?.focus(); };
  }, [mapExpanded]);
  const [cam, setCam] = useState<{ x: number; z: number; dx: number; dz: number } | null>(null);
  const [isFull, setIsFull] = useState(false);
  const [showModel, setShowModel] = useState(false);
  const [posterBroken, setPosterBroken] = useState(false);
  const joyRef = useRef<HTMLDivElement | null>(null);
  const joyPointer = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const sceneHotspots = useMemo(() => TOUR.hotspots.filter((h) => h.sceneId === scene.id), [scene.id]);
  const active = TOUR.hotspots.find((h) => h.id === activeId && h.sceneId === scene.id) ?? null;
  const guided = TOUR_STOPS.filter((stop) => stop.sceneId === scene.id);
  const strip = guided.length ? guided : sceneHotspots;
  const hasMap = Boolean(TOUR.floorplan.alignments[scene.id]?.planId);
  const roomNumber = (scene.roomKey ?? scene.id).split('-').pop() ?? '';
  const pack = PACKS[roomNumber];
  const posterUrl = localMedia(openingStop(scene)?.thumbnail ?? scene.poster) ?? (pack ? `${SUITE_BASE}${pack.dir}/${pack.dollhouseFile}?${pack.v}` : undefined);
  const glbUrl = pack?.glbFile ? `${SUITE_BASE}${pack.glbPath ?? `${pack.dir}/${pack.glbFile}`}?${pack.v}` : undefined;

  let url = '';
  let urlError = '';
  try { url = resolveSplatUrl(splatMode === 'smoothed' && scene.smoothedUrl ? scene.smoothedUrl : scene.url, SUITE_BASE); } catch (e) { urlError = (e as Error).message; }
  const lodScale = quality === 'fast' ? 0.52 : phone ? 0.72 : 1;
  const budget = quality === 'fast' ? (phone ? 180_000 : 350_000) : phone ? 320_000 : undefined;
  const dpr: number | [number, number] = quality === 'fast' ? (phone ? 0.85 : 1) : phone ? [1, 1.5] : [1, 2];

  // Lock page scroll; Esc closes the card first, then the viewer.
  useEffect(() => {
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = prev; };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (mapExpanded) setMapExpanded(false);
      else if (cardOpen) setCardOpen(false);
      else if (!document.fullscreenElement) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cardOpen, mapExpanded, onClose]);
  useEffect(() => {
    const onFs = () => setIsFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Scene changes (deep link, hotspot in another room, strip).
  useEffect(() => {
    setFlipped(readFlip(scene.id));
    setBytes({ loaded: 0, total: 0 });
    setError('');
    setShowModel(false);
    setPosterBroken(false);
    setFirstFrameMs(undefined);
    setCam(null);
    // Gate every scene that needs it, not just the first one opened.
    setPhase(gated ? 'gate' : 'loading');
    if (gated) setFade(false);

  }, [gated, scene.id]);

  // 30 s timeout while loading.
  // One 30 s budget for loading + preparing (it doesn't restart at "Preparing…").
  const loadingActive = phase === 'loading' || phase === 'preparing';
  useEffect(() => {
    if (!loadingActive) return;
    const id = window.setTimeout(() => { setError('Loading timed out after 30 seconds.'); setPhase('error'); }, LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [loadingActive, attempt, scene.id, quality]);

  useEffect(() => { if (urlError) { setError(urlError); setPhase('error'); } }, [urlError]);

  const writeRoute = useCallback((id: string, stopId?: string) => {
    if (hashSync) history.replaceState(null, '', `#/tour/${id}${stopId ? `/${stopId}` : ''}`);
  }, [hashSync]);

  const openScene = useCallback((next: TourScene, stop = openingStop(next)) => {
    window.clearTimeout(sceneSwitch.current);
    setFade(true);
    setCardOpen(false);
    const switchScene = () => {
      openedAt.current = performance.now();
      setCam(null);
      setPhase(phone || next.sizeMB > 30 || saveDataOn() ? 'gate' : 'loading');
      setMode(sceneMode(next));
      setOpeningPose(stop?.cameraPose ?? next.startCamera);
      setActiveId(stop?.id ?? null);
      setSceneId(next.id);
      writeRoute(next.id, stop?.id);
    };
    if (reducedMotion()) switchScene();
    else sceneSwitch.current = window.setTimeout(switchScene, FADE_MS);
  }, [phone, writeRoute]);

  // Move focus into the dialog on open (the page behind is inert).
  useEffect(() => { rootRef.current?.focus(); }, []);
  const onPose = useCallback((x: number, z: number, dx: number, dz: number) => setCam({ x, z, dx, dz }), []);

  const moveToPose = useCallback((pose: Pose, reset = false) => {
    window.clearTimeout(sceneSwitch.current);
    const rig = rigRef.current;
    const ms = reducedMotion() ? 0 : FLIGHT_MS;
    if (rig && (reset ? rig.reset(ms, pose) : rig.flyTo(pose, ms))) {
      setFade(false);
      return;
    }
    const jump = () => {
      setMode(sceneMode(scene));
      if (reset) rigRef.current?.reset(0, pose);
      rigRef.current?.setPose(pose);
      setOpeningPose(pose);
      setFade(false);
    };
    if (phase !== 'ready' || reducedMotion()) jump();
    else { setFade(true); sceneSwitch.current = window.setTimeout(jump, FADE_MS); }
  }, [phase, scene]);

  const goTo = useCallback((h: TourHotspot) => {
    if (h.sceneId !== scene.id) {
      const next = sceneById(h.sceneId);
      if (next) openScene(next, h);
      return;
    }
    setActiveId(h.id);
    // Keep the scan visible while stepping. Stop details are opt-in.
    setCardOpen(false);
    if (phone) setMapOpen(false);
    onStopChange?.(h);
    writeRoute(scene.id, h.id);
    moveToPose(h.cameraPose);
  }, [moveToPose, onStopChange, openScene, phone, scene.id, writeRoute]);

  useEffect(() => {
    if (!hashSync) return;
    const onHash = () => {
      const m = /^#\/tour\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/.exec(window.location.hash);
      const next = sceneById(m?.[1]);
      if (!next) return;
      const stop = openingStop(next, m?.[2]);
      if (next.id !== scene.id) openScene(next, stop);
      else if (stop && stop.id !== activeId) goTo(stop);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [activeId, goTo, hashSync, openScene, scene.id]);

  const step = (dir: 1 | -1) => {
    if (!strip.length) return;
    const i = strip.findIndex((h) => h.id === activeId);
    goTo(strip[(i === -1 ? (dir > 0 ? 0 : strip.length - 1) : (i + dir + strip.length) % strip.length)]);
  };

  useEffect(() => {
    if (!activeId) return;
    const el = stripRef.current?.querySelector<HTMLElement>(`[data-stop="${activeId}"]`);
    el?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
  }, [activeId]);

  const reload = (keepPose: boolean) => {
    openedAt.current = performance.now();
    setFirstFrameMs(undefined);
    if (keepPose && rigRef.current) setOpeningPose(rigRef.current.pose());
    setError('');
    setBytes({ loaded: 0, total: 0 });
    setPhase('loading');
    setAttempt((n) => n + 1);
  };

  const onLoaded = useCallback(() => setPhase('preparing'), []);
  const onFirstFrame = useCallback(() => {
    const elapsed = Math.round(performance.now() - openedAt.current);
    setFirstFrameMs(elapsed);
    recordScanTiming(scene.roomKey ?? scene.id, elapsed);
    setPhase('ready');
    setFade(false);
  }, [scene.id, scene.roomKey]);

  const toggleFull = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await rootRef.current?.requestFullscreen();
    } catch { /* not allowed here */ }
  };

  const joyDown = (e: React.PointerEvent) => {
    joyPointer.current = e.pointerId;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    joyMove(e);
  };
  const joyMove = (e: React.PointerEvent) => {
    if (joyPointer.current !== e.pointerId || !joyRef.current) return;
    const r = joyRef.current.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    moveRef.current = { x: dx, y: dy };
    setKnob({ x: dx * 26, y: dy * 26 });
    rigRef.current?.wake();
  };
  const joyUp = (e: React.PointerEvent) => {
    if (joyPointer.current !== e.pointerId) return;
    joyPointer.current = null;
    moveRef.current = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
    rigRef.current?.wake();
  };

  const failed = !glOk || phase === 'error';
  const joyVisible = !failed && phase === 'ready' && mode === 'walk' && phone;
  useEffect(() => {
    if (joyVisible) return;
    joyPointer.current = null;
    moveRef.current = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
  }, [joyVisible]);
  const loadingVisible = !failed && phase !== 'ready';
  const btn = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full bg-black/55 px-3 text-[0.8125rem] font-medium text-white backdrop-blur hover:bg-black/75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400';
  const totalBytes = bytes.total || activeSizeMB * 1_000_000;
  const progressPct = phase === 'preparing' || phase === 'ready' ? 100 : Math.min(100, Math.round(bytes.loaded / totalBytes * 100));
  const badge = scene.splatKind === 'pointcloud'
    ? (splatMode === 'smoothed' ? 'Point-cloud scan (smoothed)' : 'Point-cloud scan (raw)')
    : scanBadge(scene.kind);

  return (
    <>
    {variant === 'modal' && (
      <div className="fixed inset-0 z-[99] hidden bg-[rgb(31_42_55/0.55)] lg:block" onClick={onClose} aria-hidden="true" data-testid="tour-backdrop" />
    )}
    <div
      ref={rootRef}
      className={`fixed inset-0 z-[100] h-[100dvh] w-screen overflow-hidden bg-[#1f2a37] text-white ${variant === 'modal' ? 'lg:left-[4vw] lg:top-[5vh] lg:h-[90vh] lg:w-[92vw] lg:rounded-[20px] lg:shadow-[0_24px_64px_rgba(31,42,55,0.35)]' : ''}`}
      data-variant={variant}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      aria-label={`Tour: ${scene.title}`}
      data-testid="tour-viewer"
      data-first-frame-ms={firstFrameMs}
    >
      {/* 3D canvas */}
      {!failed && phase !== 'gate' && (
        <CanvasBoundary key={`${scene.id}:${attempt}:${quality}:${splatMode}`} onError={(m) => { setError(m); setPhase('error'); }}>
          <Canvas
            key={`${scene.id}:${attempt}:${quality}:${splatMode}`}
            frameloop="demand"
            dpr={dpr}
            gl={{ antialias: true, alpha: false, powerPreference: lowPower ? 'default' : 'high-performance' }}
            camera={{ fov: scene.startCamera.fov, near: 0.05, far: 500, position: scene.startCamera.position }}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
            onCreated={({ gl }) => {
              gl.setClearColor(SLATE);
              const canvasEl = gl.domElement;
              canvasEl.addEventListener('webglcontextlost', (e) => {
                e.preventDefault();
                // R3F calls forceContextLoss() when a canvas unmounts (scene switch, Retry,
                // quality change). That loss belongs to the old canvas, not the new scene.
                if (!canvasEl.isConnected) return;
                setError((prev) => prev || 'The graphics context was lost.');
                setPhase('error');
              });
            }}
          >
            <SplatLayer
              scene={scene}
              url={url}
              flipped={flipped}
              lodScale={lodScale}
              budget={budget}
              onFirstFrame={onFirstFrame}
              onProgress={(loaded, total) => setBytes({ loaded, total })}
              onLoaded={onLoaded}
              onError={(m) => { setError(m); setPhase('error'); }}
            />
            <CameraRig scene={scene} openingPose={openingPose} mode={mode} rigRef={rigRef} moveRef={moveRef}
              hotspots={scene.kind === 'capture' ? sceneHotspots : []} activeId={activeId} ready={phase === 'ready'} markerRefs={markerRefs} onPose={onPose} />
          </Canvas>
        </CanvasBoundary>
      )}

      {/* 3D hotspot markers (positioned every frame by CameraRig) */}
      {!failed && phase === 'ready' && scene.kind === 'capture' && (
        <div className="pointer-events-none absolute inset-0 isolate z-[10]">
          {sceneHotspots.map((h) => {
            const Icon = ICONS[h.icon];
            const on = h.id === activeId;
            return (
              <button
                key={h.id}
                ref={(el) => { if (el) markerRefs.current.set(h.id, el); else markerRefs.current.delete(h.id); }}
                type="button"
                onClick={() => goTo(h)}
                aria-pressed={on}
                data-testid={`hotspot-${h.id}`}
                style={{ visibility: 'hidden', position: 'absolute', left: 0, top: 0 }}
                className="pointer-events-auto flex flex-col items-center gap-1"
              >
                <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[0.75rem] font-semibold shadow-lg ${on ? 'bg-[#f3d8a4] text-[#302918]' : 'bg-[#1f2a37]/85 text-white'}`}>{h.title}</span>
                <span className={`grid h-11 w-11 place-items-center rounded-full border-2 shadow-lg ${on ? 'border-amber-300 bg-amber-500 text-black' : 'border-white bg-black/70 text-white'}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Cross-fade between scenes */}
      <div className="pointer-events-none absolute inset-0 z-[12] bg-[#1f2a37] transition-opacity" style={{ opacity: fade ? 1 : 0, transitionDuration: `${reducedMotion() ? 0 : FADE_MS}ms` }} />

      {/* Fallback: never a blank screen */}
      {failed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 overflow-auto bg-[#1f2a37] px-4 pb-36 pt-20" data-testid="tour-fallback">
          <div className="w-full max-w-[920px] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-amber-500/50 bg-amber-500/10 px-4 py-3">
              <div>
                <p className="text-[0.9375rem] font-semibold">3D view is unavailable</p>
                <p className="text-[0.8125rem] text-white/65">{glOk ? error || 'The scan file did not load.' : 'This browser has no WebGL2.'}</p>
              </div>
              <div className="flex gap-2">
                {glbUrl && glOk && (
                  <button type="button" className={btn} onClick={() => setShowModel((v) => !v)}>{showModel ? 'Show cutaway image' : 'Open 3D model'}</button>
                )}
                <button type="button" className={`${btn} border border-amber-500/60`} onClick={() => reload(false)} data-testid="tour-retry">
                  <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry
                </button>
              </div>
            </div>
            {showModel && glbUrl ? (
              <SafeBoundary fallback={<p className="rounded-[12px] bg-white/5 p-6 text-center text-white/70">The 3D model couldn’t load either. Check the connection and press Retry.</p>}>
                <Suspense fallback={<p className="text-white/60">Opening 3D model…</p>}><GlbViewer url={glbUrl} posterUrl={posterUrl} roomLabel={scene.title} /></Suspense>
              </SafeBoundary>
            ) : posterUrl && !posterBroken ? (
              <img src={posterUrl} alt={`Preview of ${scene.title}`} onError={() => setPosterBroken(true)} className="max-h-[58dvh] w-full rounded-[12px] object-contain" />
            ) : (
              <p className="rounded-[12px] bg-white/5 p-6 text-center text-white/70">No preview image exists for this room yet.</p>
            )}
          </div>
        </div>
      )}

      {/* Keep the poster mounted through the first sorted frame, then fade it away. */}
      {!failed && (
        <div className={`absolute inset-0 z-[14] grid place-items-center bg-[#1f2a37] px-6 text-center motion-safe:transition-opacity motion-safe:duration-300 ${loadingVisible ? '' : 'pointer-events-none opacity-0'}`}
          role={loadingVisible ? 'status' : undefined} aria-hidden={!loadingVisible} data-testid={loadingVisible ? 'tour-loader' : undefined}>
          {posterUrl && <img src={posterUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" />}
          {loadingVisible && (
            <div className="relative max-w-xs space-y-3">
              <p className="text-xs font-medium tracking-wide text-[#f3d8a4]">Victory Village</p>
              <p className="text-[1.125rem] font-semibold">{scene.title}</p>
              {phase === 'gate' ? (
                <button type="button" onClick={() => { openedAt.current = performance.now(); setPhase('loading'); }}
                  className="min-h-12 rounded-full bg-[#f3d8a4] px-6 text-[0.9375rem] font-semibold text-[#302918]" data-testid="tour-load-button">
                  {scene.kind === 'demo' ? 'Load demo' : 'Load scan'} ({mb(totalBytes)} MB)
                </button>
              ) : (
                <>
                  <p className="text-[2rem] font-semibold tabular-nums" data-testid="tour-progress">{progressPct}%</p>
                  <div className="mx-auto h-1.5 w-64 max-w-full overflow-hidden rounded-full bg-white/20" role="progressbar" aria-label="Scan download" aria-valuenow={progressPct}>
                    <div className="h-full bg-[#f3d8a4] transition-[width]" style={{ width: `${progressPct}%` }} />
                  </div>
                  <p className="text-[0.8125rem] tabular-nums text-white/80">{mb(progressPct === 100 ? totalBytes : bytes.loaded)} of {mb(totalBytes)} MB{phase === 'preparing' ? ' · Preparing view' : ''}</p>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Top bar */}
      <div className="absolute inset-x-0 top-0 z-[20] flex items-start justify-between gap-2 p-3 sm:p-4" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <div className="min-w-0 rounded-[12px] bg-[#1f2a37]/90 px-2.5 py-1 backdrop-blur">
          <h2 className="truncate px-1 pt-1 text-[0.9375rem] font-semibold" data-testid="tour-title">{scene.title}</h2>
          <button type="button" className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-[0.6875rem] font-medium text-[#f3d8a4]" aria-expanded={infoOpen} onClick={() => setInfoOpen((v) => !v)}>
            <Info className="h-3.5 w-3.5" aria-hidden="true" /> {badge}
          </button>
          {infoOpen && (
            <div className="max-w-[17rem] px-1 pb-2 text-xs leading-relaxed text-white/85" data-testid="scan-info">
              {scene.kind === 'capture' && scene.capturedOn && <p>Captured <time dateTime={scene.capturedOn}>{scene.capturedOn}</time></p>}
              {scene.splatCount && (splatMode === 'smoothed' && scene.smoothedUrl
                ? <p>{(scene.smoothedSplatCount ?? scene.splatCount).toLocaleString('en-US')} splats (smoothed point cloud) · {(scene.smoothedSizeMB ?? scene.sizeMB).toFixed(2)} MB · opacity 0.70</p>
                : <p>{scene.splatCount.toLocaleString('en-US')} points · {scene.sizeMB.toFixed(2)} MB</p>)}
              {scene.label && <p>{scene.label}</p>}
              <label className="mt-1 block">
                <span className="sr-only">Scan quality</span>
                <select aria-label="Scan quality" className="min-h-11 rounded-full bg-slate-700 px-2" value={quality} onChange={(e) => {
                  const q = e.target.value as Quality;
                  if (rigRef.current) setOpeningPose(rigRef.current.pose());
                  openedAt.current = performance.now();
                  setFirstFrameMs(undefined);
                  setQuality(q);
                  setPhase((p) => p === 'gate' ? p : 'loading');
                }}>
                  <option value="fast">Fast</option>
                  <option value="sharp">Sharp</option>
                </select>
              </label>
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-start gap-1.5">
          <select aria-label="Choose scan" value={scene.id} onChange={(e) => { const next = sceneById(e.target.value); if (next) openScene(next); }}
            className="h-11 max-w-[5.3rem] rounded-full bg-[#1f2a37]/90 px-2 text-xs text-white sm:max-w-[11rem]">
            {TOUR.scenes.map((item) => <option key={item.id} value={item.id}>{item.roomKey?.split('-').pop()} · {item.splatKind === 'pointcloud' ? 'Point-cloud' : scanBadge(item.kind)}</option>)}
          </select>
          {typeof document !== 'undefined' && document.fullscreenEnabled && (
            <button type="button" className={btn} onClick={toggleFull} aria-label={isFull ? 'Exit full screen' : 'Full screen'}>
              {isFull ? <Minimize className="h-4 w-4" aria-hidden="true" /> : <Maximize className="h-4 w-4" aria-hidden="true" />}
            </button>
          )}
          <button type="button" className={btn} onClick={onClose} aria-label={closeLabel} data-testid="tour-close">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Secondary controls */}
      {!failed && phase === 'ready' && (
        <div className="absolute left-3 top-[5.6rem] z-[20] flex flex-col gap-1.5 sm:left-4 sm:top-[5.25rem]">
          <div className="inline-flex rounded-full bg-black/55 p-0.5 backdrop-blur" role="group" aria-label="Camera mode">
            <button type="button" aria-pressed={mode === 'walk'} onClick={() => { if (scene.navigation && mode === 'orbit') moveToPose(active?.cameraPose ?? scene.startCamera); else setMode('walk'); }} className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] ${mode === 'walk' ? 'bg-white text-black' : 'text-white/80'}`}>
              <Footprints className="h-4 w-4" aria-hidden="true" /> Walk
            </button>
            <button type="button" aria-pressed={mode === 'orbit'} onClick={() => setMode('orbit')} className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] ${mode === 'orbit' ? 'bg-white text-black' : 'text-white/80'}`}>
              <Compass className="h-4 w-4" aria-hidden="true" /> Orbit
            </button>
          </div>
          {scene.smoothedUrl && (
            <div className="inline-flex rounded-full bg-black/55 p-0.5 backdrop-blur" role="group" aria-label="Scan version">
              {(['raw', 'smoothed'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={splatMode === m} onClick={() => {
                  if (m === splatMode) return;
                  if (rigRef.current) setOpeningPose(rigRef.current.pose());
                  openedAt.current = performance.now();
                  setFirstFrameMs(undefined);
                  setSplatMode(m);
                  setPhase((p) => p === 'gate' ? p : 'loading');
                }} className={`inline-flex min-h-11 items-center rounded-full px-3 text-[0.8125rem] capitalize ${splatMode === m ? 'bg-white text-black' : 'text-white/80'}`}>
                  {m}
                </button>
              ))}
            </div>
          )}
          <button type="button" className={`${btn} justify-start`} onClick={() => moveToPose((savedPose && savedPose.id === activeId ? savedPose.pose : active?.cameraPose) ?? openingPose, true)}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" /> {active ? 'Reset to this stop' : 'Reset to starting view'}
          </button>
          {authoring && (
            <details className="max-w-[16rem] rounded-xl bg-slate-800 p-2 text-xs">
              <summary className="min-h-11 cursor-pointer px-1 pt-3">Capture</summary>
              <button type="button" className={btn} onClick={() => {
                const pose = rigRef.current?.pose();
                if (!pose) return;
                const id = activeId ?? 'new-stop';
                setSavedPose({ id, pose });
                setPoseText(JSON.stringify({ id, sceneId: scene.id, cameraPose: pose }, null, 2));
              }}>Save camera as stop pose</button>
              {poseText && (
                <>
                  <pre className="max-h-40 overflow-auto p-2" data-testid="capture-pose">{poseText}</pre>
                  <button type="button" className={btn} onClick={() => void navigator.clipboard?.writeText(poseText)}>Copy JSON</button>
                </>
              )}
            </details>
          )}
          <button type="button" aria-pressed={flipped} className={`${btn} justify-start ${flipped ? 'ring-2 ring-amber-400' : ''}`} onClick={() => setFlipped((v) => { writeFlip(scene.id, !v); return !v; })} data-testid="tour-flip">
            <RotateCw className="h-4 w-4" aria-hidden="true" /> Flip upside-down
          </button>
        </div>
      )}

      {/* Hotspot info card */}
      {/* On phones the card would cover the loader / Load button, so it waits for the scene. */}
      {cardOpen && active && !(phone && loadingVisible) && (
        <div className="absolute right-3 top-[4.75rem] z-[25] w-[min(340px,calc(100vw-1.5rem))] overflow-hidden rounded-[14px] bg-[#141416]/95 shadow-2xl backdrop-blur max-sm:bottom-[calc(9.5rem+116px)] max-sm:top-auto sm:right-4 sm:top-[5.25rem]" data-testid="hotspot-card">
          {active.thumbnail && (
            <img src={localMedia(active.thumbnail)} alt="" className="h-36 w-full object-cover max-sm:h-24" />
          )}
          <div className="space-y-1.5 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-[0.9375rem] font-semibold">{active.title}</h3>
              <button type="button" onClick={() => setCardOpen(false)} aria-label="Close info card" className="-mr-1 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-white/10">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {active.description && <p className="text-[0.8125rem] leading-relaxed text-white/70">{active.description}</p>}
          </div>
        </div>
      )}

      {/* Mobile joystick (walk mode) */}
      {joyVisible && (
        <div
          ref={joyRef}
          role="application"
          aria-label="Walk joystick"
          className="absolute bottom-[9.5rem] left-4 z-[20] grid h-[104px] w-[104px] place-items-center rounded-full border border-white/30 bg-black/40 backdrop-blur"
          style={{ touchAction: 'none' }}
          onPointerDown={joyDown}
          onPointerMove={joyMove}
          onPointerUp={joyUp}
          onPointerCancel={joyUp}
          data-testid="tour-joystick"
        >
          <div className="h-11 w-11 rounded-full bg-white/70" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
        </div>
      )}

      {!failed && phase === 'ready' && (
        <p className="pointer-events-none absolute bottom-[9.25rem] left-1/2 z-[15] hidden -translate-x-1/2 rounded-full bg-black/55 px-3 py-1 text-[0.75rem] text-white/75 sm:block">
          {mode === 'walk' ? 'Drag to look · WASD or arrows to walk · scroll to zoom' : 'Drag to orbit · scroll or pinch to zoom'}
        </p>
      )}

      {/* Minimap: bottom-right on desktop, toggled on phones, expandable to a modal */}
      {hasMap && mapOpen && !mapExpanded && (
        <div className="absolute bottom-[calc(9.5rem+116px)] right-3 z-[22] w-[min(300px,calc(100vw-1.5rem))] sm:bottom-[9.25rem] rounded-[14px] bg-black/70 p-2.5 backdrop-blur sm:right-4" data-testid="minimap-panel">
          <Minimap sceneId={scene.id} cam={cam} activeId={activeId} expanded={false} onExpand={() => setMapExpanded(true)} onClose={() => setMapOpen(false)} onPick={goTo} />
        </div>
      )}
      {hasMap && mapExpanded && (
        <div ref={mapModalRef} className="absolute inset-0 z-[60] grid place-items-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-label="Floor plan" onClick={(e) => { if (e.target === e.currentTarget) setMapExpanded(false); }}>
          <Minimap sceneId={scene.id} cam={cam} activeId={activeId} expanded onExpand={() => undefined} onClose={() => setMapExpanded(false)} onPick={(h) => { setMapExpanded(false); goTo(h); }} />
        </div>
      )}

      {/* Bottom: pill bar + thumbnail strip */}
      <div className="absolute inset-x-0 bottom-0 z-[30] space-y-2 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-3 pb-3 pt-6 sm:px-4" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
        <div className="mx-auto flex w-fit max-w-full items-center gap-1 rounded-full bg-black/70 p-1 backdrop-blur">
          <button type="button" className={btn} onClick={() => step(-1)} aria-label="Previous stop" data-testid="tour-prev"><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>
          <button type="button" className="min-h-11 min-w-11 max-w-[46vw] truncate rounded-full px-2 text-[0.8125rem] tabular-nums text-white/85"
            disabled={!active} aria-expanded={cardOpen} onClick={() => setCardOpen((v) => !v)}>
            {active ? `${strip.includes(active) && guided.length ? `${strip.indexOf(active) + 1} / ${strip.length} · ` : ''}${active.title}` : 'Stops'}
          </button>
          <button type="button" className={btn} onClick={() => step(1)} aria-label="Next stop" data-testid="tour-next"><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>
          {hasMap && <button type="button" className={`${btn} ${mapOpen ? 'bg-white/20' : ''}`} aria-pressed={mapOpen} onClick={() => setMapOpen((v) => { if (!v && phone) setCardOpen(false); return !v; })} aria-label="Floor plan" data-testid="tour-map-toggle">
            <MapIcon className="h-4 w-4" aria-hidden="true" />
          </button>}
        </div>
        <div ref={stripRef} className="flex snap-x gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]" role="group" aria-label="Tour stops" data-testid="tour-strip">
          {strip.map((h) => {
            const on = h.id === activeId;
            const thumb = localMedia(h.thumbnail);
            return (
              <button
                key={h.id}
                type="button"
                data-stop={h.id}
                onClick={() => goTo(h)}
                aria-current={on ? 'true' : undefined}
                className={`relative h-[68px] w-[112px] shrink-0 snap-start overflow-hidden rounded-[10px] border-2 text-left ${on ? 'border-amber-400' : 'border-white/15'}`}
              >
                {thumb ? <img src={thumb} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" /> : <span className="absolute inset-0 bg-white/10" />}
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1.5 py-0.5 text-[0.6875rem] font-medium">{h.title}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
    </>
  );
}
