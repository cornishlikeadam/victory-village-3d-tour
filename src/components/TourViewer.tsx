// Full-screen immersive splat tour: one continuous scan with saved camera stops.
// First-person walk (drag-look, WASD/arrows, joystick) or orbit, eased flights
// between stops, stop strip with Previous / Next and optional autoplay, info card
// with real unit data, live floor-plan minimap, quality menu, loader, fallback, flip.
// Tour data comes only from src/data/tour.json (see src/data/tourRegistry.ts);
// unit facts only from src/data/unitDetails.json (see StopInfoCard).
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';
import {
  Bath, BedDouble, ChevronLeft, ChevronRight, Compass, CookingPot, DoorOpen, Expand, Footprints, Info, Map as MapIcon,
  Maximize, Minimize, Pause, Play, RefreshCw, RotateCcw, SlidersHorizontal, Sofa, X, Footprints as StairsIcon,
} from 'lucide-react';
import { ASSET_BASE, SUITE_HOME } from '../config';
import { exploreMode, journeySegment, suiteRoomUrl, type ExploreMode } from '../lib/journey';
import { useScrollExplore } from './useScrollExplore';
import { ExploreControls } from './ExploreControls';
import { TOUR, TOUR_STOPS, openingStop, sceneById } from '../data/tourRegistry';
import { planById } from '../data/floorplanRegistry';
import { UNIT_DETAILS } from '../data/unitDetailsRegistry';
import { parseViewBox } from '../lib/floorplans';
import { labelOccluded, pathSampler, walkPath, walkSegmentIsClear, type FloorPoint } from '../lib/scanNavigation';
import { scanBadge } from '../lib/spatialData';
import { recordScanTiming } from '../lib/scanTimings';
import renderPacks from '../data/renderPacks.json';
import { resolveOptionalAssetUrl, resolveSplatUrl } from '../lib/splatUrl';
import {
  TOUR_VIEW_DEFAULTS, autoplayEase, autoplayFlightMs, clampToBounds, easeInOutCubic, headingOnPlan, manualFlightMs, pathLength, worldToPlan,
  type HotspotIcon, type PlanAlignment, type TourHotspot, type TourScene, type TourView, type Vec3,
} from '../lib/tourData';
import { DESKTOP_GOVERNOR, MOBILE_GOVERNOR, createDprGovernor, startDpr, type DprGovernorOptions } from '../lib/dprGovernor';
import { enterFullscreen, exitFullscreen, fullscreenElement, fullscreenSupported, onFullscreenChange } from '../lib/fullscreen';
import { VControls } from './VControls';
import { StopInfoCard } from './StopInfoCard';

const GlbViewer = lazy(() => import('./GlbViewer').then((m) => ({ default: m.GlbViewer })));

const FLIP_KEY = 'vv3d-tour-flip:';
const LOAD_TIMEOUT_MS = 30_000;
const FADE_MS = 280;
/** Loader fades off the first frame this fast, then the opening move runs. */
const LOADER_FADE_MS = 150;
const OPENING_MS = 1130;
const OPENING_BACKOFF_M = 0.6;
const SLATE = '#1d1d1f';
const localMedia = (url?: string) => resolveOptionalAssetUrl(url, url?.startsWith('/tour-media/') ? '' : ASSET_BASE);
const sceneMode = (scene: TourScene) => scene.kind === 'demo' ? 'orbit' : 'walk';
const shortTitle = (t: string) => t.replace(/^\d+\s·\s/, '');

type Pose = { position: Vec3; target: Vec3 };
type Phase = 'gate' | 'loading' | 'preparing' | 'ready' | 'error';
type Quality = 'auto' | 'sharp' | 'fast';
type CamPose = { x: number; z: number; dx: number; dz: number };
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
function useMedia(query: string) {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const fn = () => setOn(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [query]);
  return on;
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

type FlyOptions = { autoplay?: boolean; ms?: number };

/** Imperative handle the overlay uses to move the camera. */
interface Rig {
  /** Request frames (demand frameloop) while outside input such as the joystick is active. */
  wake: () => void;
  seek: (from: Pose, to: Pose, t: number) => boolean;
  /** Starts a flight. Returns its length in ms (0 = cut), or false when it can't fly there. */
  flyTo: (pose: Pose, opts?: FlyOptions) => number | false;
  setPose: (pose: Pose) => void;
  pose: () => Pose;
  /** Fly back to the given pose (default: the scene start pose) and undo wheel/pinch zoom. */
  reset: (pose?: Pose, opts?: FlyOptions) => number | false;
}

/** Camera position + heading, published every frame it changes (the minimap cone listens). */
interface PoseBus { last: CamPose | null; listeners: Set<(p: CamPose | null) => void> }
const publish = (bus: PoseBus, p: CamPose | null) => { bus.last = p; bus.listeners.forEach((fn) => fn(p)); };

// ---------- inside the Canvas ----------

function SplatLayer({ scene, url, flipped, lodScale, budget, onProgress, onLoaded, onFirstFrame, onError }: {
  scene: TourScene; url: string; flipped: boolean; lodScale: number; budget?: number;
  onProgress: (loaded: number, total: number) => void;
  onLoaded: () => void; onFirstFrame: () => void; onError: (m: string) => void;
}) {
  const { gl, scene: three, invalidate } = useThree();
  const cb = useRef({ onProgress, onLoaded, onFirstFrame, onError });
  cb.current = { onProgress, onLoaded, onFirstFrame, onError };
  const lod = useRef({ lodScale, budget });
  lod.current = { lodScale, budget };
  const meshRef = useRef<SplatMesh | null>(null);
  const sparkRef = useRef<SparkRenderer | null>(null);
  const hasDrawn = useRef(false);

  // The mesh depends on the URL only, so changing quality never downloads the scan again.
  useEffect(() => {
    let dead = false;
    hasDrawn.current = false;
    const spark = new SparkRenderer({ renderer: gl, lodSplatCount: lod.current.budget, onDirty: () => { if (!dead) invalidate(); } });
    const mesh = new SplatMesh({
      url,
      lod: true,
      lodScale: lod.current.lodScale,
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
  }, [gl, invalidate, three, url]);

  // Quality: level-of-detail scale and splat budget change in place.
  useEffect(() => {
    if (meshRef.current) meshRef.current.lodScale = lodScale;
    if (sparkRef.current) sparkRef.current.lodSplatCount = budget;
    invalidate();
  }, [budget, invalidate, lodScale]);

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
  }, [flipped, invalidate, scene.rotation, url]);

  return null;
}

/** Frame-rate governed pixel ratio (Auto quality). Measures only continuous frames. */
function AdaptiveDpr({ initial, opts }: { initial: number; opts: DprGovernorOptions }) {
  const setDpr = useThree((s) => s.setDpr);
  const gov = useMemo(() => createDprGovernor(initial, opts), [initial, opts]);
  const last = useRef(0);
  useEffect(() => { setDpr(gov.dpr); }, [gov, setDpr]);
  useFrame(() => {
    const now = performance.now();
    const next = gov.frame(now - last.current, now);
    last.current = now;
    if (next !== null) setDpr(next);
  });
  return null;
}

function CameraRig({ scene, openingPose, introRef, mode, rigRef, moveRef, hotspots, activeId, ready, markerRefs, hudRef, poseBus, onUserInput, manualInput, motionReduced }: {
  scene: TourScene;
  openingPose: Pose;
  /** True until the first load's opening move has run. */
  introRef: React.MutableRefObject<boolean>;
  activeId: string | null;
  ready: boolean;
  mode: 'walk' | 'orbit';
  rigRef: React.MutableRefObject<Rig | null>;
  moveRef: React.MutableRefObject<{ x: number; y: number }>;
  hotspots: TourHotspot[];
  markerRefs: React.MutableRefObject<Map<string, HTMLElement>>;
  /** Screen margins (px) the HUD covers; markers hide under them. */
  hudRef: React.MutableRefObject<{ top: number; bottom: number }>;
  poseBus: PoseBus;
  onUserInput: () => void;
  manualInput: boolean;
  motionReduced: boolean;
}) {
  const { camera, gl, invalidate, size } = useThree();
  const cam = camera as THREE.PerspectiveCamera;
  const orbitRef = useRef<OrbitControls | null>(null);
  const keys = useRef<Record<string, boolean>>({});
  const yaw = useRef(0);
  const pitch = useRef(0);
  // Drag sets the targets; the camera eases toward them (settles ~0.2 s after release).
  const yawT = useRef(0);
  const pitchT = useRef(0);
  const vel = useRef(new THREE.Vector3());
  const heldFor = useRef(0);
  const flight = useRef<null | { t0: number; ms: number; ease: (t: number) => number; fromPos: THREE.Vector3; toPos: THREE.Vector3; fromQ: THREE.Quaternion; toQ: THREE.Quaternion; fromT: THREE.Vector3; toT: THREE.Vector3; sample?: (t: number) => FloorPoint }>(null);
  const seekCache = useRef<{ from: Pose; to: Pose; sample: (t: number) => FloorPoint }>();
  const pendingIntro = useRef<Pose | null>(null);
  const tmp = useMemo(() => ({ v: new THREE.Vector3(), d: new THREE.Vector3(), m: new THREE.Matrix4() }), []);
  const diag = scene.bounds ? new THREE.Vector3(...scene.bounds.max).sub(new THREE.Vector3(...scene.bounds.min)).length() : 6;
  const speed = scene.kind === 'capture' ? 1.25 : 0.75;
  const grid = scene.navigation;
  const view: TourView = scene.view ?? TOUR_VIEW_DEFAULTS;
  const pitchMin = THREE.MathUtils.degToRad(view.pitchMinDeg);
  const pitchMax = THREE.MathUtils.degToRad(view.pitchMaxDeg);
  const lastPose = useRef({ x: Infinity, z: Infinity, dx: Infinity, dz: Infinity });
  const inputCb = useRef(onUserInput);
  inputCb.current = onUserInput;

  const syncAngles = useCallback(() => {
    const e = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ');
    yaw.current = yawT.current = e.y;
    pitch.current = pitchT.current = THREE.MathUtils.clamp(e.x, pitchMin, pitchMax);
  }, [cam, pitchMax, pitchMin]);

  const lookQuat = (pos: THREE.Vector3, target: THREE.Vector3) => {
    tmp.m.lookAt(pos, target, new THREE.Vector3(0, 1, 0));
    return new THREE.Quaternion().setFromRotationMatrix(tmp.m);
  };

  const setPose = useCallback((p: Pose) => {
    flight.current = null;
    vel.current.set(0, 0, 0);
    cam.position.set(...p.position);
    cam.lookAt(...p.target);
    syncAngles();
    if (orbitRef.current) { orbitRef.current.target.set(...(scene.orbitCenter ?? p.target)); orbitRef.current.enabled = true; orbitRef.current.update(); }
    invalidate();
  }, [cam, invalidate, scene.orbitCenter, syncAngles]);

  const startFlight = useCallback((p: Pose, ms: number, ease: (t: number) => number, path?: FloorPoint[]) => {
    const toPos = new THREE.Vector3(...p.position);
    const toT = new THREE.Vector3(...(mode === 'orbit' ? scene.orbitCenter ?? p.target : p.target));
    cam.getWorldDirection(tmp.d);
    const fromT = orbitRef.current && mode === 'orbit' ? orbitRef.current.target.clone() : cam.position.clone().add(tmp.d);
    vel.current.set(0, 0, 0);
    flight.current = { t0: performance.now(), ms, ease, fromPos: cam.position.clone(), toPos, fromQ: cam.quaternion.clone(), toQ: lookQuat(toPos, toT), fromT, toT, sample: path ? pathSampler(path) : undefined };
    if (orbitRef.current) orbitRef.current.enabled = false;
    invalidate();
  }, [cam, invalidate, mode, scene.orbitCenter, tmp]);

  useEffect(() => {
    if (!motionReduced) return;
    // A live OS preference change must also stop a flight already in progress.
    flight.current = null;
    pendingIntro.current = null;
    vel.current.set(0, 0, 0);
    syncAngles();
    invalidate();
  }, [motionReduced, invalidate, syncAngles]);

  // Start inside the splat at the opening pose. On the very first load, start a
  // step behind it (if that spot is open floor) and glide in once the scan shows.
  useEffect(() => {
    cam.near = 0.05;
    cam.far = 500;
    cam.fov = scene.startCamera.fov;
    cam.updateProjectionMatrix();
    pendingIntro.current = null;
    if (introRef.current && !reducedMotion() && mode === 'walk') {
      const [px, , pz] = openingPose.position;
      const dx = openingPose.target[0] - px;
      const dz = openingPose.target[2] - pz;
      const len = Math.hypot(dx, dz);
      if (len > 1e-3) {
        const back: FloorPoint = [px - (dx / len) * OPENING_BACKOFF_M, pz - (dz / len) * OPENING_BACKOFF_M];
        const inBounds = !scene.bounds || (back[0] > scene.bounds.min[0] && back[0] < scene.bounds.max[0] && back[1] > scene.bounds.min[2] && back[1] < scene.bounds.max[2]);
        if (inBounds && (!grid || walkSegmentIsClear(grid, back, [px, pz]))) {
          setPose({ position: [back[0], openingPose.position[1], back[1]], target: openingPose.target });
          pendingIntro.current = openingPose;
          return;
        }
      }
    }
    introRef.current = false;
    setPose(openingPose);
    // mode is read once per opening pose on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, openingPose, scene.startCamera.fov, setPose]);

  useEffect(() => {
    if (!ready || !pendingIntro.current) return;
    const p = pendingIntro.current;
    pendingIntro.current = null;
    introRef.current = false;
    // Let the loader fade off the first frame, then move.
    const id = window.setTimeout(() => startFlight(p, OPENING_MS, easeInOutCubic), LOADER_FADE_MS);
    return () => window.clearTimeout(id);
  }, [introRef, ready, startFlight]);

  useEffect(() => {
    rigRef.current = {
      wake: () => invalidate(),
      seek: (from, to, progress) => {
        const t = Math.max(0, Math.min(1, progress));
        if (reducedMotion()) { setPose(t < .5 ? from : to); return true; }
        // Without an observed path, refuse to interpolate through unknown space.
        if (!grid || mode !== 'walk') return false;
        if (seekCache.current?.from !== from || seekCache.current?.to !== to) {
          const path = walkPath(grid, [from.position[0], from.position[2]], [to.position[0], to.position[2]]);
          if (!path) return false;
          seekCache.current = { from, to, sample: pathSampler(path) };
        }
        pendingIntro.current = null;
        flight.current = null;
        vel.current.set(0, 0, 0);
        keys.current = {};
        const [x, z] = seekCache.current.sample(t);
        cam.position.set(x, from.position[1] + (to.position[1] - from.position[1]) * t, z);
        cam.quaternion.slerpQuaternions(lookQuat(new THREE.Vector3(...from.position), new THREE.Vector3(...from.target)), lookQuat(new THREE.Vector3(...to.position), new THREE.Vector3(...to.target)), t);
        syncAngles();
        invalidate();
        return true;
      },
      setPose,
      pose: () => {
        cam.getWorldDirection(tmp.d);
        const t = cam.position.clone().add(tmp.d.multiplyScalar(1));
        return { position: cam.position.toArray() as Vec3, target: (mode === 'orbit' && orbitRef.current ? orbitRef.current.target.toArray() : t.toArray()) as Vec3 };
      },
      reset: (pose, opts) => {
        cam.fov = scene.startCamera.fov;
        cam.updateProjectionMatrix();
        return rigRef.current?.flyTo(pose ?? scene.startCamera, opts) ?? false;
      },
      flyTo: (p, opts = {}) => {
        if (mode === 'orbit' && grid) return false;
        const path = grid ? walkPath(grid, [cam.position.x, cam.position.z], [p.position[0], p.position[2]]) : undefined;
        if (path === null) return false;
        const distance = path ? pathLength(path) : cam.position.distanceTo(new THREE.Vector3(...p.position));
        const ms = reducedMotion() ? 0 : opts.ms ?? (opts.autoplay ? autoplayFlightMs(distance) : manualFlightMs(distance));
        if (ms <= 0) { setPose(p); return 0; }
        startFlight(p, ms, opts.autoplay ? autoplayEase : easeInOutCubic, path);
        return ms;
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
    const setFov = (f: number) => { cam.fov = THREE.MathUtils.clamp(f, view.fovMinDeg, view.fovMaxDeg); cam.updateProjectionMatrix(); invalidate(); };
    const down = (e: PointerEvent) => {
      inputCb.current();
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
      if (flight.current) { flight.current = null; syncAngles(); }
      yawT.current += (e.clientX - prev.x) * 0.004;
      pitchT.current = THREE.MathUtils.clamp(pitchT.current + (e.clientY - prev.y) * 0.004, pitchMin, pitchMax);
      invalidate();
    };
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = 0; };
    const wheel = (e: WheelEvent) => { inputCb.current(); if (mode !== 'walk') return; e.preventDefault(); setFov(cam.fov + e.deltaY * 0.03); };
    const kd = (e: KeyboardEvent) => {
      if (!manualInput) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, button, a')) return;
      // Cmd/Ctrl/Alt shortcuts: macOS never sends the letter's keyup, so don't start walking.
      if (e.metaKey || e.ctrlKey || e.altKey) { keys.current = {}; return; }
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
        if (k !== 'shift') inputCb.current();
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
      keys.current = {};
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
    };
  }, [cam, gl, invalidate, mode, manualInput, pitchMax, pitchMin, syncAngles, view.fovMaxDeg, view.fovMinDeg]);

  useFrame((_, delta) => {
    // Cap the step at 0.25 s so a slow device still walks at real speed without jumping through walls.
    const dt = Math.min(delta, 0.25);
    let moving = false;

    const f = flight.current;
    if (f) {
      const t = Math.min(1, (performance.now() - f.t0) / f.ms);
      const k = f.ease(t);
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
        if (orbitRef.current) { orbitRef.current.enabled = true; orbitRef.current.update(); }
      }
      moving = true;
    } else if (mode === 'walk') {
      // Look: ease toward the drag target (time constant 50 ms; instant with reduced motion).
      const dy = yawT.current - yaw.current;
      const dp = pitchT.current - pitch.current;
      if (Math.abs(dy) > 1e-4 || Math.abs(dp) > 1e-4) {
        const a = reducedMotion() ? 1 : 1 - Math.exp(-dt / 0.05);
        yaw.current += dy * a;
        pitch.current += dp * a;
        moving = true;
      } else {
        yaw.current = yawT.current;
        pitch.current = pitchT.current;
      }

      // Move: speed builds over ~2 s of holding, then decays ~0.35 s after release.
      const k = keys.current;
      const joy = moveRef.current;
      const fwd = (k['w'] || k['arrowup'] ? 1 : 0) - (k['s'] || k['arrowdown'] ? 1 : 0) - joy.y;
      const right = (k['d'] || k['arrowright'] ? 1 : 0) - (k['a'] || k['arrowleft'] ? 1 : 0) + joy.x;
      const v = vel.current;
      if (Math.abs(fwd) > 0.01 || Math.abs(right) > 0.01) {
        heldFor.current += dt;
        const ramp = 0.4 + 0.6 * THREE.MathUtils.smoothstep(heldFor.current, 0, 2);
        const s = (k['shift'] ? 2 : 1) * speed * ramp;
        const sin = Math.sin(yaw.current);
        const cos = Math.cos(yaw.current);
        tmp.v.set(-sin * fwd + cos * right, 0, -cos * fwd - sin * right);
        if (tmp.v.lengthSq() > 1) tmp.v.normalize();
        tmp.v.multiplyScalar(s);
        v.lerp(tmp.v, 1 - Math.exp(-dt / 0.08));
      } else {
        heldFor.current = 0;
        if (reducedMotion()) v.set(0, 0, 0);
        else v.multiplyScalar(Math.exp(-dt / 0.09));
        if (v.lengthSq() < 1e-4) v.set(0, 0, 0);
      }
      if (v.lengthSq() > 0) {
        const x = cam.position.x + v.x * dt;
        const z = cam.position.z + v.z * dt;
        if (!grid || walkSegmentIsClear(grid, [cam.position.x, cam.position.z], [x, z])) {
          cam.position.x = x;
          cam.position.z = z;
        } else if (walkSegmentIsClear(grid, [cam.position.x, cam.position.z], [x, cam.position.z])) {
          cam.position.x = x;
          v.z = 0;
        } else if (walkSegmentIsClear(grid, [cam.position.x, cam.position.z], [cam.position.x, z])) {
          cam.position.z = z;
          v.x = 0;
        } else {
          v.set(0, 0, 0);
        }
        clampToBounds(cam.position, scene.bounds);
        moving = true;
      }
      if (moving) cam.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
      if (Math.abs(joy.x) > 0.01 || Math.abs(joy.y) > 0.01) moving = true;
    }

    // Keep the selected marker first, then fill remaining space nearest-first.
    cam.updateMatrixWorld();
    cam.getWorldDirection(tmp.d);
    if (ready) {
      const hud = hudRef.current;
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
        if (behind) {
          el.style.visibility = 'hidden';
          continue;
        }
        // A marker behind a wall is dimmed, never removed: it is a navigation
        // target, not a physical object, and the flight is path-checked.
        let dy = 0;
        let box = { left: x - el.offsetWidth / 2, right: x + el.offsetWidth / 2, top: y - el.offsetHeight, bottom: y };
        const hits = (b: typeof box) => shown.some((s) => b.left < s.right + 8 && b.right > s.left - 8 && b.top < s.bottom + 8 && b.bottom > s.top - 8);
        while (hits(box) && dy < 208) {
          dy += 52;
          box = { ...box, top: box.top + 52, bottom: box.bottom + 52 };
        }
        const outside = box.left < 8 || box.right > size.width - 8 || box.top < hud.top || box.bottom > size.height - hud.bottom;
        if (outside) {
          el.style.visibility = 'hidden';
          continue;
        }
        shown.push(box);
        el.style.visibility = 'visible';
        el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${(y + dy).toFixed(1)}px)`;
        el.style.opacity = String(THREE.MathUtils.clamp(1.2 - distance / diag, 0.35, 1) * (occluded ? 0.45 : 1));
      }
    }

    // Every frame the camera changed: the minimap cone follows without a React render.
    const lp = lastPose.current;
    const changed = Math.abs(lp.x - cam.position.x) > 1e-4 || Math.abs(lp.z - cam.position.z) > 1e-4 || Math.abs(lp.dx - tmp.d.x) > 1e-4 || Math.abs(lp.dz - tmp.d.z) > 1e-4;
    if (changed) {
      lastPose.current = { x: cam.position.x, z: cam.position.z, dx: tmp.d.x, dz: tmp.d.z };
      publish(poseBus, { ...lastPose.current });
    }
    if (moving) invalidate();
  });

  return mode === 'orbit' ? (
    <VControls enableDamping={!reducedMotion()} dampingFactor={0.05} target={orbitPivot} controlsRef={orbitRef} lockTarget
      minPolarAngle={THREE.MathUtils.degToRad(5)} maxPolarAngle={THREE.MathUtils.degToRad(80)}
      minDistance={scene.kind === 'capture' ? 0.5 : 0.15} maxDistance={scene.orbitRadius ?? Math.max(2, diag)} />
  ) : null;
}

// ---------- overlay pieces ----------

const CONE_SPREAD = 0.5;

function conePath(align: PlanAlignment, vb: [number, number, number, number], p: CamPose) {
  const [x0, y0, W, H] = vb;
  const pt = worldToPlan(align, p.x, p.z);
  const planHeading = headingOnPlan(align, p.dx, p.dz);
  // The SVG is drawn in viewBox units, so convert the 0–1 plan heading into that aspect.
  const heading = Math.atan2(Math.sin(planHeading) * H, Math.cos(planHeading) * W);
  const r = W * 0.105;
  const x = x0 + pt.x * W;
  const y = y0 + pt.y * H;
  const d = `M ${x.toFixed(2)} ${y.toFixed(2)} L ${(x + r * Math.cos(heading - CONE_SPREAD)).toFixed(2)} ${(y + r * Math.sin(heading - CONE_SPREAD)).toFixed(2)} A ${r} ${r} 0 0 1 ${(x + r * Math.cos(heading + CONE_SPREAD)).toFixed(2)} ${(y + r * Math.sin(heading + CONE_SPREAD)).toFixed(2)} Z`;
  return { d, x, y, pt, heading };
}

function Minimap({ sceneId, poseBus, activeId, expanded, onExpand, onClose, onPick }: {
  sceneId: string;
  poseBus: PoseBus;
  activeId: string | null;
  expanded: boolean;
  onExpand: () => void;
  onClose: () => void;
  onPick: (h: TourHotspot) => void;
}) {
  const align = TOUR.floorplan.alignments[sceneId];
  const plan = planById(align?.planId);
  const gRef = useRef<SVGGElement | null>(null);
  const coneRef = useRef<SVGPathElement | null>(null);
  const dotRef = useRef<SVGCircleElement | null>(null);
  const vb = plan ? parseViewBox(plan.viewBox) : null;

  useEffect(() => {
    if (!align || !vb) return;
    const draw = (p: CamPose | null) => {
      const g = gRef.current;
      if (!g || !coneRef.current || !dotRef.current) return;
      if (!p) { g.style.display = 'none'; return; }
      const c = conePath(align, vb, p);
      g.style.display = '';
      coneRef.current.setAttribute('d', c.d);
      dotRef.current.setAttribute('cx', c.x.toFixed(2));
      dotRef.current.setAttribute('cy', c.y.toFixed(2));
      g.dataset.x = c.pt.x.toFixed(4);
      g.dataset.y = c.pt.y.toFixed(4);
      g.dataset.heading = c.heading.toFixed(3);
    };
    draw(poseBus.last);
    poseBus.listeners.add(draw);
    return () => { poseBus.listeners.delete(draw); };
    // vb is derived from plan.viewBox
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [align, plan?.viewBox, poseBus]);

  if (!plan || !align || !vb) return null;
  const [x0, y0, W, H] = vb;
  const pois = plan.pois.flatMap((poi) => {
    const stop = TOUR.hotspots.find((h) => h.id === poi.view3d?.hotspotId && h.sceneId === sceneId);
    return stop && poi.x !== null && poi.y !== null ? [{ poi, stop, x: (poi.x - x0) / W, y: (poi.y - y0) / H }] : [];
  });
  const stopForRoom = new Map(pois.flatMap(({ poi, stop }) => (poi.roomId ? [[poi.roomId, stop] as const] : [])));
  const selectedRoom = pois.find(({ stop }) => stop.id === activeId)?.poi.roomId;
  const iconBtn = 'grid h-9 w-9 place-items-center rounded-full text-[#1d1d1f] hover:bg-[#f2f2f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#a84a00] max-md:h-11 max-md:w-11';

  return (
    <div className="w-full">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="truncate px-1.5 text-[0.75rem] font-semibold text-[#1d1d1f]">{plan.title} · floor plan</p>
        <div className="flex gap-0.5">
          {!expanded && (
            <button type="button" onClick={onExpand} aria-label="Expand floor plan" className={iconBtn}>
              <Expand className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={onClose} aria-label={expanded ? 'Close expanded floor plan' : 'Close floor plan'} className={iconBtn}>
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="relative">
        <svg viewBox={plan.viewBox} className="block w-full rounded-[12px] bg-[#f2f2f4]" role="img" aria-label="Floor-plan minimap" data-testid="minimap">
          {plan.rooms.map((room) => {
            const stop = stopForRoom.get(room.id);
            return (
              <path key={room.id} d={room.d} fill={room.id === selectedRoom ? '#ffe3bd' : '#ffffff'}
                className={stop ? 'cursor-pointer hover:fill-[#f5f5f7]' : undefined}
                data-room={room.id}
                onClick={stop ? () => onPick(stop) : undefined} />
            );
          })}
          {plan.walls.map(({ d }, i) => (<path key={i} d={d} fill="none" stroke="#1d1d1f" strokeWidth="1.4" vectorEffect="non-scaling-stroke" pointerEvents="none" />))}
          <g ref={gRef} data-testid="minimap-camera" pointerEvents="none" style={{ display: 'none' }}>
            <path ref={coneRef} fill="#ff9500" fillOpacity="0.22" stroke="#a84a00" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
            <circle ref={dotRef} r={W * 0.015} fill="#a84a00" stroke="#ffffff" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
          </g>
        </svg>
        {pois.map(({ poi, stop, x, y }) => (
          <button key={stop.id} type="button" aria-label={`Go to ${poi.label}`} aria-pressed={stop.id === activeId} title={poi.label}
            data-testid={`minimap-hotspot-${stop.id}`} onClick={() => onPick(stop)}
            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
            className="absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#a84a00]">
            <span className={`h-3 w-3 rounded-full border-2 border-[#ffffff] ${stop.id === activeId ? 'bg-[#a84a00]' : 'bg-[#515154]'}`} />
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- the viewer ----------

export function TourViewer({ initialSceneId, onClose, initialPose, initialStopId, onStopChange, hashSync = true, variant = 'fullscreen', closeLabel = 'Close tour' }: {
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
  /** Wide enough for the info card and the minimap to share the right side. */
  const wide = useMedia('(min-width: 1408px)');
  const glOk = useMemo(webgl2Ok, []);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<Rig | null>(null);
  const moveRef = useRef({ x: 0, y: 0 });
  const markerRefs = useRef(new Map<string, HTMLElement>());
  const hudRef = useRef({ top: 72, bottom: 200 });
  const poseBus = useMemo<PoseBus>(() => ({ last: null, listeners: new Set() }), []);
  const introRef = useRef(!initialPose);
  const sceneSwitch = useRef<number | undefined>();
  const openedAt = useRef(performance.now());
  const stripRef = useRef<HTMLDivElement | null>(null);
  const lastFlightMs = useRef(0);
  const syncScrollRef = useRef<(p: number, seek: boolean) => void>();

  const [sceneId, setSceneId] = useState(initialSceneId);
  const scene = sceneById(sceneId) ?? TOUR.scenes[0];
  const lowPower = phone || saveDataOn() || navigator.hardwareConcurrency <= 4 ||
    ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
  const [quality, setQuality] = useState<Quality>(saveDataOn() ? 'fast' : 'auto');
  const [qualityOpen, setQualityOpen] = useState(false);
  const [splatMode, setSplatMode] = useState<'raw' | 'smoothed'>(() => {
    const q = new URLSearchParams(window.location.search).get('splat');
    return q === 'raw' || q === 'smoothed' ? q : 'raw';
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
  const [stripOpen, setStripOpen] = useState(!phone);
  const [fade, setFade] = useState(false);
  const [mapOpen, setMapOpen] = useState(!phone);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [exploration, setExploration] = useState<ExploreMode>(() => exploreMode(new URLSearchParams(window.location.search).get('explore')));
  const reduce = useMedia('(prefers-reduced-motion: reduce)');
  const [autoplay, setAutoplay] = useState(false);
  const [hintVisible, setHintVisible] = useState(true);
  const [scrollBlocked, setScrollBlocked] = useState(false);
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
  const fsApi = useMemo(fullscreenSupported, []);
  const [isFull, setIsFull] = useState(false);
  /** CSS full-viewport mode where the Fullscreen API is missing (iPhone Safari) and the viewer is an inset modal. */
  const [cssFull, setCssFull] = useState(false);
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
  const posterUrl = localMedia(openingStop(scene)?.thumbnail ?? scene.poster) ?? (pack ? `${ASSET_BASE}${pack.dir}/${pack.dollhouseFile}?${pack.v}` : undefined);
  const glbUrl = pack?.glbFile ? `${ASSET_BASE}${pack.glbPath ?? `${pack.dir}/${pack.glbFile}`}?${pack.v}` : undefined;
  const unit = UNIT_DETAILS.units[scene.id];

  let url = '';
  let urlError = '';
  try { url = resolveSplatUrl(splatMode === 'smoothed' && scene.smoothedUrl ? scene.smoothedUrl : scene.url, ASSET_BASE); } catch (e) { urlError = (e as Error).message; }
  const lodScale = quality === 'fast' ? 0.52 : quality === 'sharp' ? (phone ? 0.85 : 1) : lowPower ? 0.72 : 1;
  const budget = quality === 'fast' ? (phone ? 180_000 : 350_000) : phone ? 320_000 : undefined;
  const deviceDpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const governor = useMemo<DprGovernorOptions>(() => ({ ...(phone ? MOBILE_GOVERNOR : DESKTOP_GOVERNOR), max: Math.min(2, Math.max(0.75, deviceDpr)) }), [deviceDpr, phone]);
  const autoDpr = useMemo(() => startDpr(deviceDpr, governor), [deviceDpr, governor]);
  const dpr = quality === 'fast' ? (phone ? 0.85 : 1) : quality === 'sharp' ? Math.min(deviceDpr, phone ? 1.5 : 2) : autoDpr;
  const qualityLabel = quality === 'auto' ? 'Auto' : quality === 'sharp' ? 'Sharp' : 'Fast';

  // Lock page scroll.
  useEffect(() => {
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = prev; };
  }, []);
  // Esc closes the innermost layer first, then the viewer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (qualityOpen) setQualityOpen(false);
      else if (mapExpanded) setMapExpanded(false);
      else if (cardOpen) setCardOpen(false);
      else if (cssFull) setCssFull(false);
      else if (!fullscreenElement()) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cardOpen, cssFull, mapExpanded, onClose, qualityOpen]);
  useEffect(() => onFullscreenChange(() => setIsFull(Boolean(fullscreenElement()))), []);

  // Scene changes (deep link, hotspot in another room, strip).
  useEffect(() => {
    setFlipped(readFlip(scene.id));
    setBytes({ loaded: 0, total: 0 });
    setError('');
    setShowModel(false);
    setPosterBroken(false);
    setFirstFrameMs(undefined);
    publish(poseBus, null);
    // Gate every scene that needs it, not just the first one opened.
    setPhase(gated ? 'gate' : 'loading');
    if (gated) setFade(false);
  }, [gated, poseBus, scene.id]);

  // One 30 s budget for loading + preparing (it doesn't restart at "Preparing…").
  const loadingActive = phase === 'loading' || phase === 'preparing';
  useEffect(() => {
    if (!loadingActive) return;
    const id = window.setTimeout(() => { setError('Loading timed out after 30 seconds.'); setPhase('error'); }, LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [loadingActive, attempt, scene.id, splatMode]);

  useEffect(() => { if (urlError) { setError(urlError); setPhase('error'); } }, [urlError]);

  // The walk hint shows for a few seconds after the scan appears, then gets out of the way.
  useEffect(() => {
    if (phase !== 'ready') return;
    setHintVisible(true);
    const id = window.setTimeout(() => setHintVisible(false), 6000);
    return () => window.clearTimeout(id);
  }, [phase]);

  const writeRoute = useCallback((id: string, stopId?: string) => {
    if (hashSync) history.replaceState(null, '', `#/tour/${id}${stopId ? `/${stopId}` : ''}`);
  }, [hashSync]);

  const openScene = useCallback((next: TourScene, stop = openingStop(next)) => {
    window.clearTimeout(sceneSwitch.current);
    setFade(true);
    setCardOpen(false);
    setAutoplay(false);
    const switchScene = () => {
      openedAt.current = performance.now();
      publish(poseBus, null);
      setPhase(phone || next.sizeMB > 30 || saveDataOn() ? 'gate' : 'loading');
      setMode(sceneMode(next));
      setOpeningPose(stop?.cameraPose ?? next.startCamera);
      setActiveId(stop?.id ?? null);
      setSceneId(next.id);
      writeRoute(next.id, stop?.id);
    };
    if (reducedMotion()) switchScene();
    else sceneSwitch.current = window.setTimeout(switchScene, FADE_MS);
  }, [phone, poseBus, writeRoute]);

  // Move focus into the dialog on open (the page behind is inert).
  useEffect(() => { rootRef.current?.focus(); }, []);

  /** Flies (or cuts) to a pose. Returns the flight length in ms. */
  const moveToPose = useCallback((pose: Pose, opts: FlyOptions & { reset?: boolean } = {}) => {
    window.clearTimeout(sceneSwitch.current);
    const rig = rigRef.current;
    const ms = rig ? (opts.reset ? rig.reset(pose, opts) : rig.flyTo(pose, opts)) : false;
    if (ms !== false) {
      setFade(false);
      return ms;
    }
    const jump = () => {
      setMode(sceneMode(scene));
      if (opts.reset) rigRef.current?.reset(pose, { ms: 0 });
      rigRef.current?.setPose(pose);
      setOpeningPose(pose);
      setFade(false);
    };
    if (phase !== 'ready' || reducedMotion()) { jump(); return 0; }
    setFade(true);
    sceneSwitch.current = window.setTimeout(jump, FADE_MS);
    return FADE_MS * 2;
  }, [phase, scene]);

  /** Opening a panel on a small screen closes the ones it would cover. */
  const openCard = useCallback(() => {
    setCardOpen(true);
    if (!wide) setMapOpen(false);
    if (phone) { setStripOpen(false); setQualityOpen(false); }
  }, [phone, wide]);
  const toggleMap = () => setMapOpen((v) => {
    if (!v) {
      if (!wide) setCardOpen(false);
      if (phone) { setStripOpen(false); setQualityOpen(false); }
    }
    return !v;
  });
  const toggleStrip = () => setStripOpen((v) => {
    if (!v && phone) { setCardOpen(false); setMapOpen(false); setQualityOpen(false); }
    return !v;
  });

  type GoSource = 'strip' | 'marker' | 'map' | 'step' | 'autoplay' | 'hash' | 'scroll';
  const goTo = useCallback((h: TourHotspot, source: GoSource = 'strip') => {
    if (source !== 'autoplay') setAutoplay(false);
    if (h.sceneId !== scene.id) {
      const next = sceneById(h.sceneId);
      if (next) openScene(next, h);
      return;
    }
    if (source !== 'scroll') syncScrollRef.current?.(Math.max(0, strip.findIndex((stop) => stop.id === h.id)) / Math.max(1, strip.length - 1), false);
    setActiveId(h.id);
    // Tapping the place itself opens its details; stepping keeps the card as it was.
    if (source === 'marker') openCard();
    if (phone && source === 'map') setMapOpen(false);
    onStopChange?.(h);
    writeRoute(scene.id, h.id);
    const fixed = h.transitionMs;
    lastFlightMs.current = moveToPose(h.cameraPose, { autoplay: source === 'autoplay', ms: source === 'autoplay' ? undefined : fixed });
  }, [moveToPose, onStopChange, openCard, openScene, phone, scene.id, strip, writeRoute]);

  useEffect(() => {
    if (!hashSync) return;
    const onHash = () => {
      const m = /^#\/tour\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/.exec(window.location.hash);
      const next = sceneById(m?.[1]);
      if (!next) return;
      const stop = openingStop(next, m?.[2]);
      if (next.id !== scene.id) openScene(next, stop);
      else if (stop && stop.id !== activeId) goTo(stop, 'hash');
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [activeId, goTo, hashSync, openScene, scene.id]);

  const nextStop = useCallback((dir: 1 | -1) => {
    if (!strip.length) return undefined;
    const i = strip.findIndex((h) => h.id === activeId);
    return strip[(i === -1 ? (dir > 0 ? 0 : strip.length - 1) : (i + dir + strip.length) % strip.length)];
  }, [activeId, strip]);
  const step = (dir: 1 | -1) => { const h = nextStop(dir); if (h) goTo(h, 'step'); };

  // Autoplay: next stop in guidedStops order once the flight has landed and the dwell has passed.
  // The active card follows along because every step goes through goTo.
  useEffect(() => {
    if (!autoplay || exploration !== 'guided' || reduce || phase !== 'ready' || strip.length < 2) return;
    const id = window.setTimeout(() => { const h = nextStop(1); if (h) goTo(h, 'autoplay'); }, lastFlightMs.current + TOUR.autoplay.dwellMs);
    return () => window.clearTimeout(id);
  }, [activeId, autoplay, exploration, reduce, goTo, nextStop, phase, strip.length]);
  const toggleAutoplay = () => {
    if (autoplay) { setAutoplay(false); return; }
    setExploration('guided');
    if (reduce) return;
    setAutoplay(true);
    const h = nextStop(1);
    if (h) goTo(h, 'autoplay');
  };
  const stopAutoplay = useCallback(() => setAutoplay(false), []);
  const seekJourney = useCallback((p: number) => {
    if (!strip.length || phase !== 'ready') return;
    const segment = journeySegment(p, strip.length);
    const nearest = strip[segment.nearest];
    const ok = rigRef.current?.seek(strip[segment.from].cameraPose, strip[segment.to].cameraPose, segment.t);
    if (!ok) {
      setScrollBlocked(true);
      // Retain safe navigation: a discrete stop change uses the existing cut/fly fallback.
      if (activeId !== nearest.id) goTo(nearest, 'scroll');
      return;
    }
    setScrollBlocked(false);
    if (activeId !== nearest.id) {
      setActiveId(nearest.id);
      onStopChange?.(nearest);
      writeRoute(scene.id, nearest.id);
    }
  }, [activeId, goTo, onStopChange, phase, scene.id, strip, writeRoute]);
  const scrollJourney = useScrollExplore(rootRef, exploration === 'scroll' && phase === 'ready' && !mapExpanded, seekJourney);
  syncScrollRef.current = scrollJourney.setProgress;
  const selectExploration = (next: ExploreMode) => {
    setAutoplay(false);
    setExploration(next);
    moveRef.current = { x: 0, y: 0 };
    if (next === 'scroll') {
      setMode('walk');
      scrollJourney.setProgress(Math.max(0, strip.findIndex((h) => h.id === activeId)) / Math.max(1, strip.length - 1), false);
    }
    if (hashSync) {
      const url = new URL(window.location.href);
      url.searchParams.set('explore', next);
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  };
  useEffect(() => {
    if (reduce) setAutoplay(false);
  }, [reduce]);
  useEffect(() => {
    if (!hashSync) return;
    const url = new URL(window.location.href);
    url.searchParams.set('explore', exploration);
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }, [exploration, hashSync]);
  useEffect(() => {
    if (exploration !== 'scroll') return;
    scrollJourney.setProgress(Math.max(0, strip.findIndex((h) => h.id === activeId)) / Math.max(1, strip.length - 1), false);
    // Stop changes via the strip must re-anchor the slider, but not a scrub's nearest label.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene.id, exploration]);

  useEffect(() => {
    if (!activeId) return;
    const el = stripRef.current?.querySelector<HTMLElement>(`[data-stop="${activeId}"]`);
    el?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
  }, [activeId, stripOpen]);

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
    if (fsApi) {
      if (fullscreenElement()) await exitFullscreen();
      else if (rootRef.current) await enterFullscreen(rootRef.current);
    } else {
      setCssFull((v) => !v);
    }
  };
  // Without the API, only the inset modal has anything to grow into.
  const showFullButton = fsApi || variant === 'modal';
  const fullOn = fsApi ? isFull : cssFull;

  const joyDown = (e: React.PointerEvent) => {
    stopAutoplay();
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
  const ready = !failed && phase === 'ready';
  const phoneSheetOpen = phone && (cardOpen || mapOpen || stripOpen || qualityOpen);
  const joyVisible = ready && exploration !== 'scroll' && mode === 'walk' && !phoneSheetOpen;
  useEffect(() => {
    if (joyVisible) return;
    joyPointer.current = null;
    moveRef.current = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
  }, [joyVisible]);
  const loadingVisible = !failed && phase !== 'ready';
  const totalBytes = bytes.total || activeSizeMB * 1_000_000;
  const progressPct = phase === 'preparing' || phase === 'ready' ? 100 : Math.min(100, Math.round(bytes.loaded / totalBytes * 100));
  const badge = scene.splatKind === 'pointcloud'
    ? (splatMode === 'smoothed' ? 'Point-cloud scan (smoothed)' : 'Point-cloud scan (raw)')
    : scanBadge(scene.kind);

  // Layout (px). Bar: 20 from the bottom; strip sits 5 above it; desktop minimap
  // 76 from the bottom when the window is wide enough to keep it clear of the strip.
  const BAR_H = phone ? 56 : 50;
  const BAR_BOTTOM = 20;
  const STRIP_H = phone ? 81 : 102;
  const aboveBar = BAR_BOTTOM + BAR_H + 8;
  const aboveStrip = BAR_BOTTOM + BAR_H + 5 + STRIP_H + 10;
  const stripVisible = stripOpen && strip.length > 0 && !failed;
  const mapBottom = wide ? 76 : stripVisible ? aboveStrip : aboveBar;
  const MAP_W = 340;
  const CARD_W = 360;
  const rightPanel = !phone && (cardOpen && active ? CARD_W : mapOpen && hasMap && !mapExpanded ? MAP_W : 0);
  hudRef.current = { top: exploration === 'free' ? 112 : 260, bottom: phone ? aboveBar : stripVisible ? aboveStrip : aboveBar };

  const glyph = 'h-[18px] w-[18px]';
  const barBtn = 'grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#f5f5f7]/80 hover:bg-white/10 hover:text-[#f5f5f7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#ff9500] max-md:h-11 max-md:w-11';
  const barOn = 'bg-[#ffffff] !text-[#1d1d1f] hover:bg-[#ffffff] hover:!text-[#1d1d1f]';
  const topBtn = 'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#1d1d1f]/75 backdrop-blur-xl text-[#f5f5f7] hover:bg-[#1d1d1f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#ff9500] max-md:h-11 max-md:w-11';
  const pillBtn = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[#1d1d1f]/75 backdrop-blur-xl px-4 text-[0.8125rem] font-medium text-[#f5f5f7] hover:bg-[#1d1d1f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ff9500]';
  const motion = (ms: number) => ({ transitionDuration: `${reducedMotion() ? 0 : ms}ms`, transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' });

  const qualityMenu = (
    <div className="w-[17rem] rounded-[16px] bg-[#ffffff] p-3 text-[#1d1d1f] shadow-[0_12px_32px_rgba(0,0,0,0.28)]" role="dialog" aria-label="Render quality" data-testid="quality-menu">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[0.8125rem] font-semibold">Auto</p>
          <p className="text-[0.6875rem] text-[#68686d]">Adjusts sharpness to keep motion smooth</p>
        </div>
        <button type="button" role="switch" aria-checked={quality === 'auto'} aria-label="Auto quality"
          onClick={() => setQuality((q) => (q === 'auto' ? (lowPower ? 'fast' : 'sharp') : 'auto'))}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#a84a00] ${quality === 'auto' ? 'bg-[#a84a00]' : 'bg-[#d2d2d7]'} after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']`}>
          <span className={`absolute left-0 top-1 h-5 w-5 rounded-full bg-white transition-transform ${quality === 'auto' ? 'translate-x-6' : 'translate-x-1'}`} style={motion(140)} />
        </button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-[#f2f2f4] p-1" role="radiogroup" aria-label="Fixed quality">
        {(['fast', 'sharp'] as const).map((q) => (
          <button key={q} type="button" role="radio" aria-checked={quality === q} onClick={() => setQuality(q)}
            className={`min-h-9 rounded-full text-[0.8125rem] font-medium capitalize focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#a84a00] max-md:min-h-11 ${quality === q ? 'bg-[#1d1d1f] text-[#f5f5f7]' : 'text-[#515154] hover:text-[#1d1d1f]'}`}>
            {q === 'fast' ? 'Fast' : 'Sharp'}
          </button>
        ))}
      </div>
      {scene.smoothedUrl && (
        <div className="mt-3">
          <p className="mb-1 text-[0.6875rem] font-medium text-[#68686d]">Scan version</p>
          <div className="grid grid-cols-2 gap-1 rounded-full bg-[#f2f2f4] p-1" role="group" aria-label="Scan version">
            {(['raw', 'smoothed'] as const).map((m) => (
              <button key={m} type="button" aria-pressed={splatMode === m} onClick={() => {
                if (m === splatMode) return;
                if (rigRef.current) setOpeningPose(rigRef.current.pose());
                openedAt.current = performance.now();
                setFirstFrameMs(undefined);
                setSplatMode(m);
                setPhase((p) => p === 'gate' ? p : 'loading');
              }} className={`min-h-9 rounded-full text-[0.8125rem] font-medium capitalize max-md:min-h-11 ${splatMode === m ? 'bg-[#1d1d1f] text-[#f5f5f7]' : 'text-[#515154] hover:text-[#1d1d1f]'}`}>
                {m}
              </button>
            ))}
          </div>
        </div>
      )}
      <button type="button" aria-pressed={flipped} onClick={() => setFlipped((v) => { writeFlip(scene.id, !v); return !v; })} data-testid="tour-flip"
        className={`mt-3 flex min-h-11 w-full items-center justify-between rounded-[12px] px-2 text-[0.8125rem] hover:bg-[#f2f2f4] ${flipped ? 'text-[#1d1d1f]' : ''}`}>
        Flip upside-down <span className="text-[0.75rem] text-[#68686d]">{flipped ? 'On' : 'Off'}</span>
      </button>
    </div>
  );

  return (
    <>
    {variant === 'modal' && !cssFull && (
      <div className="fixed inset-0 z-[99] hidden bg-[rgb(0_0_0/0.4)] lg:block" onClick={onClose} aria-hidden="true" data-testid="tour-backdrop" />
    )}
    <div
      ref={rootRef}
      className={`fixed inset-0 z-[100] h-[100dvh] w-screen overflow-hidden bg-[#1d1d1f] text-[#f5f5f7] ${variant === 'modal' && !cssFull ? 'lg:left-[4vw] lg:top-[5vh] lg:h-[90vh] lg:w-[92vw] lg:rounded-[20px] lg:shadow-[0_24px_64px_rgba(0,0,0,0.35)]' : ''}`}
      data-variant={variant}
      data-css-fullscreen={cssFull || undefined}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      aria-label={`Tour: ${scene.title}`}
      data-testid="tour-viewer"
      data-first-frame-ms={firstFrameMs}
      data-phase={phase}
      data-explore-mode={exploration}
      onKeyDown={(e) => {
        if (e.key !== 'Tab' || mapExpanded) return;
        const list = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex="0"]') ?? []).filter((el) => el.tabIndex >= 0 && el.getClientRects().length && !el.closest('[aria-hidden="true"]'));
        const first = list[0]; const last = list[list.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === rootRef.current)) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || document.activeElement === rootRef.current)) { e.preventDefault(); first?.focus(); }
      }}
    >
      {!failed && phase !== 'gate' && strip.length > 1 && <ExploreControls mode={exploration} onMode={selectExploration} progress={scrollJourney.progress} onProgress={scrollJourney.setProgress} stopLabel={active ? shortTitle(active.title) : ''} reduced={reduce} />}
      {scrollBlocked && exploration === 'scroll' && <p className="absolute left-6 top-[280px] z-[26] max-w-xs rounded bg-[#1d1d1f]/75 backdrop-blur-xl p-3 text-xs" role="status">No continuous scan path connects these stops. Using individual stop views.</p>}
      {/* 3D canvas. Quality changes never remount it (no second download). */}
      {!failed && phase !== 'gate' && (
        <CanvasBoundary key={`${scene.id}:${attempt}:${splatMode}`} onError={(m) => { setError(m); setPhase('error'); }}>
          <Canvas
            key={`${scene.id}:${attempt}:${splatMode}`}
            frameloop="demand"
            dpr={dpr}
            gl={{ antialias: !lowPower, alpha: false, powerPreference: lowPower ? 'default' : 'high-performance' }}
            camera={{ fov: scene.startCamera.fov, near: 0.05, far: 500, position: scene.startCamera.position }}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
            onCreated={({ gl }) => {
              gl.setClearColor(SLATE);
              const canvasEl = gl.domElement;
              canvasEl.addEventListener('webglcontextlost', (e) => {
                e.preventDefault();
                // R3F calls forceContextLoss() when a canvas unmounts (scene switch, Retry,
                // version change). That loss belongs to the old canvas, not the new scene.
                if (!canvasEl.isConnected) return;
                setError((prev) => prev || 'The graphics context was lost.');
                setPhase('error');
              });
            }}
          >
            {quality === 'auto' && <AdaptiveDpr initial={autoDpr} opts={governor} />}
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
            <CameraRig scene={scene} openingPose={openingPose} introRef={introRef} mode={mode} rigRef={rigRef} moveRef={moveRef}
              hotspots={scene.kind === 'capture' ? sceneHotspots : []} activeId={activeId} ready={phase === 'ready'} markerRefs={markerRefs}
              hudRef={hudRef} poseBus={poseBus} onUserInput={stopAutoplay} manualInput={exploration !== 'scroll'} motionReduced={reduce} />
          </Canvas>
        </CanvasBoundary>
      )}

      {/* 3D hotspot markers (positioned every frame by CameraRig) */}
      {ready && scene.kind === 'capture' && (
        <div className="pointer-events-none absolute inset-0 isolate z-[10]">
          {sceneHotspots.map((h) => {
            const Icon = ICONS[h.icon];
            const on = h.id === activeId;
            return (
              <button
                key={h.id}
                ref={(el) => { if (el) markerRefs.current.set(h.id, el); else markerRefs.current.delete(h.id); }}
                type="button"
                onClick={() => goTo(h, 'marker')}
                aria-pressed={on}
                aria-label={`${shortTitle(h.title)}: go here and show details`}
                data-testid={`hotspot-${h.id}`}
                style={{ visibility: 'hidden', position: 'absolute', left: 0, top: 0 }}
                className="pointer-events-auto flex flex-col items-center gap-1 focus-visible:outline-none [&:focus-visible>span:last-child]:outline [&:focus-visible>span:last-child]:outline-2 [&:focus-visible>span:last-child]:outline-[#ff9500]"
              >
                <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[0.75rem] font-semibold ${on ? 'bg-[#ffffff] text-[#1d1d1f]' : 'bg-[#1d1d1f]/75 backdrop-blur-xl text-[#f5f5f7]'}`}>{shortTitle(h.title)}</span>
                <span className={`grid h-11 w-11 place-items-center rounded-full border-2 ${on ? 'border-[#ffffff] bg-[#a84a00] text-white' : 'border-[#f5f5f7] bg-[#1d1d1f]/75 backdrop-blur-xl text-[#f5f5f7]'}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Cross-fade between scenes */}
      <div className="pointer-events-none absolute inset-0 z-[12] bg-[#1d1d1f] transition-opacity" style={{ opacity: fade ? 1 : 0, transitionDuration: `${reducedMotion() ? 0 : FADE_MS}ms` }} />

      {/* Fallback: never a blank screen */}
      {failed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 overflow-auto bg-[#1d1d1f] px-4 pb-24 pt-20" data-testid="tour-fallback">
          <div className="w-full max-w-[920px] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[#ff9500]/50 bg-[#ff9500]/10 px-4 py-3">
              <div>
                <p className="text-[0.9375rem] font-semibold">3D view is unavailable</p>
                <p className="text-[0.8125rem] text-[#f5f5f7]/70">{glOk ? error || 'The scan file did not load.' : 'This browser has no WebGL2.'}</p>
              </div>
              <div className="flex gap-2">
                {glbUrl && glOk && (
                  <button type="button" className={pillBtn} onClick={() => setShowModel((v) => !v)}>{showModel ? 'Show cutaway image' : 'Open 3D model'}</button>
                )}
                <button type="button" className={`${pillBtn} border border-[#ff9500]/60`} onClick={() => reload(false)} data-testid="tour-retry">
                  <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry
                </button>
              </div>
            </div>
            {showModel && glbUrl ? (
              <SafeBoundary fallback={<p className="rounded-[12px] bg-white/5 p-6 text-center text-[#f5f5f7]/70">The 3D model couldn’t load either. Check the connection and press Retry.</p>}>
                <Suspense fallback={<p className="text-[#f5f5f7]/60">Opening 3D model…</p>}><GlbViewer url={glbUrl} posterUrl={posterUrl} roomLabel={scene.title} /></Suspense>
              </SafeBoundary>
            ) : posterUrl && !posterBroken ? (
              <img src={posterUrl} alt={`Preview of ${scene.title}`} onError={() => setPosterBroken(true)} className="max-h-[58dvh] w-full rounded-[12px] object-contain" />
            ) : (
              <p className="rounded-[12px] bg-white/5 p-6 text-center text-[#f5f5f7]/70">No preview image exists for this room yet.</p>
            )}
          </div>
        </div>
      )}

      {/* Loader: kept through the first sorted frame, then a short fade. */}
      {!failed && (
        <div className={`absolute inset-0 z-[14] grid place-items-center bg-[#1d1d1f] px-6 text-center transition-opacity ${loadingVisible ? '' : 'pointer-events-none opacity-0'}`}
          style={{ transitionDuration: `${reducedMotion() ? 0 : LOADER_FADE_MS}ms` }}
          role={loadingVisible ? 'status' : undefined} aria-hidden={!loadingVisible} data-testid={loadingVisible ? 'tour-loader' : undefined}>
          {posterUrl && <img src={posterUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" />}
          {loadingVisible && (
            <div className="relative max-w-xs space-y-3">
              <p className="text-xs font-medium tracking-wide text-[#ffffff]">Victory Village</p>
              <p className="text-[1.125rem] font-semibold">{scene.title}</p>
              {phase === 'gate' ? (
                <button type="button" onClick={() => { openedAt.current = performance.now(); setPhase('loading'); }}
                  className="min-h-12 rounded-full bg-[#ffffff] px-6 text-[0.9375rem] font-semibold text-[#1d1d1f]" data-testid="tour-load-button">
                  {scene.kind === 'demo' ? 'Load demo' : 'Load scan'} ({mb(totalBytes)} MB)
                </button>
              ) : (
                <>
                  <p className="text-[2rem] font-semibold tabular-nums" data-testid="tour-progress">{progressPct}%</p>
                  <div className="mx-auto h-1.5 w-64 max-w-full overflow-hidden rounded-full bg-white/20" role="progressbar" aria-label="Scan download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct}>
                    <div className="h-full bg-[#ffffff] transition-[width]" style={{ width: `${progressPct}%` }} />
                  </div>
                  <p className="text-[0.8125rem] tabular-nums text-[#f5f5f7]/80">{mb(progressPct === 100 ? totalBytes : bytes.loaded)} of {mb(totalBytes)} MB{phase === 'preparing' ? ' · Preparing view' : ''}</p>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Header: title left; quality, full screen and close right. */}
      <div className="absolute inset-x-0 top-0 z-[40] flex min-h-[72px] items-start justify-between gap-2 px-3 pt-3 md:px-6 md:pt-4" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <div className="min-w-0 rounded-[16px] bg-[#1d1d1f]/75 backdrop-blur-xl px-3 py-1.5">
          <a className="inline-flex min-h-8 items-center gap-1 text-[11px] text-[#ffffff] underline max-md:min-h-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ff9500]" href={suiteRoomUrl(SUITE_HOME, scene.roomKey ?? scene.id)}>Open Suite room record</a>
          <h2 className="truncate text-[0.875rem] font-semibold leading-tight md:text-[0.9375rem]" data-testid="tour-title">{unit?.unit ?? scene.title}{unit?.drawingType ? <span className="font-normal text-[#f5f5f7]/70"> · {unit.drawingType.toLowerCase()}</span> : null}</h2>
          <button type="button" className="-ml-1 inline-flex min-h-7 items-center gap-1 rounded-full px-1 text-[0.6875rem] font-medium text-[#ffffff] max-md:min-h-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ff9500]" aria-expanded={infoOpen} onClick={() => setInfoOpen((v) => !v)}>
            <Info className="h-3.5 w-3.5" aria-hidden="true" /> {badge}
          </button>
          {infoOpen && (
            <div className="max-w-[17rem] pb-1 text-xs leading-relaxed text-[#f5f5f7]/85" data-testid="scan-info">
              {scene.kind === 'capture' && scene.capturedOn && <p>Captured <time dateTime={scene.capturedOn}>{scene.capturedOn}</time></p>}
              {scene.splatCount && (splatMode === 'smoothed' && scene.smoothedUrl
                ? <p>{(scene.smoothedSplatCount ?? scene.splatCount).toLocaleString('en-US')} splats (smoothed point cloud) · {(scene.smoothedSizeMB ?? scene.sizeMB).toFixed(2)} MB · opacity 0.70</p>
                : <p>{scene.splatCount.toLocaleString('en-US')} points · {scene.sizeMB.toFixed(2)} MB</p>)}
              {scene.label && <p>{scene.label}</p>}
            </div>
          )}
        </div>
        <div className="relative flex shrink-0 items-start gap-1.5">
          {TOUR.scenes.length > 1 && (
            <select aria-label="Choose scan" value={scene.id} onChange={(e) => { const next = sceneById(e.target.value); if (next) openScene(next); }}
              className="h-10 max-w-[5.3rem] rounded-full bg-[#1d1d1f]/75 backdrop-blur-xl px-2 text-xs text-[#f5f5f7] max-md:h-11 sm:max-w-[11rem]">
              {TOUR.scenes.map((item) => <option key={item.id} value={item.id}>{item.roomKey?.split('-').pop()} · {item.splatKind === 'pointcloud' ? 'Point-cloud' : scanBadge(item.kind)}</option>)}
            </select>
          )}
          {!phone && (
            <button type="button" className={`${topBtn} ${qualityOpen ? 'ring-2 ring-[#ff9500]' : ''}`} onClick={() => setQualityOpen((v) => !v)}
              aria-label="Render quality" aria-expanded={qualityOpen} title={`Render quality: ${qualityLabel}`} data-testid="tour-quality">
              <SlidersHorizontal className={glyph} aria-hidden="true" />
            </button>
          )}
          {showFullButton && (
            <button type="button" className={topBtn} onClick={() => void toggleFull()} aria-label={fullOn ? 'Exit full screen' : 'Full screen'} aria-pressed={fullOn} data-testid="tour-fullscreen">
              {fullOn ? <Minimize className={glyph} aria-hidden="true" /> : <Maximize className={glyph} aria-hidden="true" />}
            </button>
          )}
          <button type="button" className={topBtn} onClick={onClose} aria-label={closeLabel} data-testid="tour-close">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          {qualityOpen && !phone && <div className="absolute right-0 top-12 z-[45]">{qualityMenu}</div>}
        </div>
      </div>

      {/* Dev-only pose capture (?authoring=1) */}
      {ready && authoring && (
        <details className="absolute left-3 top-[5.5rem] z-[20] max-w-[16rem] rounded-xl bg-[#1d1d1f] p-2 text-xs md:left-6">
          <summary className="min-h-11 cursor-pointer px-1 pt-3">Capture</summary>
          <button type="button" className={pillBtn} onClick={() => {
            const pose = rigRef.current?.pose();
            if (!pose) return;
            const id = activeId ?? 'new-stop';
            setSavedPose({ id, pose });
            setPoseText(JSON.stringify({ id, sceneId: scene.id, cameraPose: pose }, null, 2));
          }}>Save camera as stop pose</button>
          {poseText && (
            <>
              <pre className="max-h-40 overflow-auto p-2" data-testid="capture-pose">{poseText}</pre>
              <button type="button" className={pillBtn} onClick={() => void navigator.clipboard?.writeText(poseText)}>Copy JSON</button>
            </>
          )}
        </details>
      )}

      {/* Walk hint: desktop, first seconds only */}
      {ready && !phone && exploration === 'free' && (
        <p className="pointer-events-none absolute left-1/2 top-[84px] z-[15] -translate-x-1/2 rounded-full bg-[#1d1d1f]/75 backdrop-blur-xl px-3 py-1 text-[0.75rem] text-[#f5f5f7]/80 transition-opacity"
          style={{ opacity: hintVisible ? 1 : 0, ...motion(520) }} aria-hidden={!hintVisible}>
          {mode === 'walk' ? 'Drag to look · WASD or arrows to walk · scroll to zoom' : 'Drag to orbit · scroll or pinch to zoom'}
        </p>
      )}

      {/* Previous / Next: mid-height at the edges */}
      {ready && strip.length > 1 && (
        <>
          <button type="button" onClick={() => step(-1)} aria-label="Previous hotspot" data-testid="tour-prev"
            className={`${topBtn} absolute z-[24] h-11 w-11 -translate-y-1/2 max-md:left-3 md:left-6`} style={{ top: phone ? (exploration === 'scroll' ? 'max(320px, 48dvh)' : '36dvh') : '42%' }}>
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Next hotspot" data-testid="tour-next"
            className={`${topBtn} absolute z-[24] h-11 w-11 -translate-y-1/2 transition-[right]`} style={{ top: phone ? (exploration === 'scroll' ? 'max(320px, 48dvh)' : '36dvh') : '42%', right: phone ? 12 : 24 + (rightPanel ? rightPanel + 12 : 0), ...motion(420) }}>
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </>
      )}

      {/* Info card: top right on desktop, a bottom sheet on phones. */}
      {cardOpen && active && !loadingVisible && (
        <StopInfoCard
          sceneId={scene.id}
          stop={active}
          onClose={() => setCardOpen(false)}
          className={phone ? 'absolute inset-x-3 z-[35]' : 'absolute right-6 top-[72px] z-[35]'}
          style={phone
            ? { bottom: aboveBar, maxHeight: `min(48dvh, calc(100dvh - ${aboveBar + 80}px))` }
            : { width: CARD_W, maxHeight: wide && mapOpen && hasMap ? `calc(100dvh - 72px - ${76 + 372 + 12}px)` : `calc(100dvh - 72px - ${(stripVisible ? aboveStrip : aboveBar) + 4}px)` }}
        />
      )}

      {/* Mobile joystick (walk mode) */}
      {joyVisible && (
        <div
          ref={joyRef}
          role="application"
          aria-label="Walk joystick"
          className="absolute left-4 z-[20] grid h-[104px] w-[104px] place-items-center rounded-full border border-[#f5f5f7]/30 bg-[#1d1d1f]/75 backdrop-blur-xl"
          style={{ touchAction: 'none', bottom: aboveBar + 8 }}
          onPointerDown={joyDown}
          onPointerMove={joyMove}
          onPointerUp={joyUp}
          onPointerCancel={joyUp}
          data-testid="tour-joystick"
        >
          <div className="h-11 w-11 rounded-full bg-[#f5f5f7]/75" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
          <span className="pointer-events-none absolute inset-x-0 top-1.5 text-center text-[10px] font-medium text-[#f5f5f7]/90">Walk</span>
        </div>
      )}

      {/* Minimap: bottom right on desktop, a sheet on phones, expandable to a modal */}
      {hasMap && mapOpen && !mapExpanded && !failed && (
        <div className={`absolute z-[22] rounded-[16px] bg-[#ffffff] p-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.22)] ${phone ? 'inset-x-3' : 'right-6'}`}
          style={phone ? { bottom: aboveBar, maxWidth: 420, marginInline: 'auto' } : { bottom: mapBottom, width: MAP_W }} data-testid="minimap-panel">
          <Minimap sceneId={scene.id} poseBus={poseBus} activeId={activeId} expanded={false} onExpand={() => setMapExpanded(true)} onClose={() => setMapOpen(false)} onPick={(h) => goTo(h, 'map')} />
        </div>
      )}
      {hasMap && mapExpanded && (
        <div ref={mapModalRef} className="absolute inset-0 z-[60] grid place-items-center bg-[#1d1d1f]/70 p-4" role="dialog" aria-modal="true" aria-label="Floor plan" onClick={(e) => { if (e.target === e.currentTarget) setMapExpanded(false); }}>
          <div className="w-full max-w-[min(640px,calc((100dvh-120px)*1.08))] rounded-[20px] bg-[#ffffff] p-3">
            <Minimap sceneId={scene.id} poseBus={poseBus} activeId={activeId} expanded onExpand={() => undefined} onClose={() => setMapExpanded(false)} onPick={(h) => { setMapExpanded(false); goTo(h, 'map'); }} />
          </div>
        </div>
      )}

      {/* Quality menu on phones: a small sheet above the bar */}
      {phone && qualityOpen && (
        <div className="absolute inset-x-3 z-[36] flex justify-center" style={{ bottom: aboveBar }}>{qualityMenu}</div>
      )}

      {/* Stop strip: 5 px above the bar */}
      {!failed && strip.length > 0 && (
        <div
          className={`absolute left-1/2 z-[30] w-max max-w-[calc(100vw-24px)] -translate-x-1/2 rounded-[18px] bg-[#1d1d1f]/75 backdrop-blur-xl transition-[opacity,transform] md:max-w-[664px] ${stripVisible ? '' : 'pointer-events-none translate-y-3 opacity-0'}`}
          style={{ bottom: BAR_BOTTOM + BAR_H + 5, transitionDuration: reducedMotion() ? '0ms' : `240ms, 420ms`, transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
          aria-hidden={!stripVisible}
        >
          <div ref={stripRef} className="flex snap-x gap-2 overflow-x-auto p-2 [scrollbar-width:none]" role="group" aria-label="Tour stops" data-testid="tour-strip">
            {strip.map((h, i) => {
              const on = h.id === activeId;
              const thumb = localMedia(h.thumbnail);
              const size = UNIT_DETAILS.units[scene.id]?.stops[h.id]?.roomSize;
              return (
                <button
                  key={h.id}
                  type="button"
                  data-stop={h.id}
                  tabIndex={stripVisible ? 0 : -1}
                  onClick={() => goTo(h, 'strip')}
                  aria-current={on ? 'true' : undefined}
                  aria-label={`Stop ${i + 1} of ${strip.length}: ${shortTitle(h.title)}`}
                  className={`relative shrink-0 snap-start overflow-hidden rounded-[12px] text-left transition-[transform,box-shadow] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#ff9500] ${phone ? 'h-[65px] w-[116px]' : 'h-[86px] w-[152px]'} ${on ? '-translate-y-0.5 bg-[#1d1d1f] shadow-[inset_0_0_0_2px_#ff9500]' : 'bg-[#2c2c2e] hover:bg-[#3a3a3c]'}`}
                  style={motion(240)}
                >
                  {thumb && <img src={thumb} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />}
                  <span className={`absolute left-2 top-1.5 text-[0.6875rem] font-semibold tabular-nums ${on ? 'text-[#ffffff]' : 'text-[#f5f5f7]/80'}`}>{String(i + 1).padStart(2, '0')}</span>
                  {size && !phone && <span className="absolute right-2 top-1.5 text-[0.625rem] tabular-nums text-[#f5f5f7]/80">{size.m[0].toFixed(1)} × {size.m[1].toFixed(1)} m</span>}
                  <span className="absolute inset-x-0 bottom-0 truncate bg-[#1d1d1f]/80 px-2 py-1 text-[0.6875rem] font-semibold">{shortTitle(h.title)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom control bar */}
      {!failed && phase !== 'gate' && (
        <div className="absolute left-1/2 z-[32] flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-1 rounded-full bg-[#1d1d1f]/75 backdrop-blur-xl p-1.5"
          style={{ bottom: `max(${BAR_BOTTOM}px, env(safe-area-inset-bottom))`, height: BAR_H }} role="toolbar" aria-label="Tour controls">
          <button type="button" onClick={toggleStrip} aria-label="Toggle Scenes" aria-expanded={stripOpen} data-testid="tour-stops-toggle"
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[0.8125rem] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#ff9500] max-md:h-11 ${stripOpen ? 'bg-[#f5f5f7] text-[#1d1d1f]' : 'text-[#f5f5f7] hover:bg-white/10'}`}>
            <span className="max-w-[7.5rem] truncate">{active && strip.includes(active) ? `${strip.indexOf(active) + 1}/${strip.length}${phone ? '' : ` ${shortTitle(active.title)}`}` : 'Stops'}</span>
          </button>
          {active && (
            <button type="button" className={`${barBtn} ${cardOpen ? barOn : ''}`} onClick={() => (cardOpen ? setCardOpen(false) : openCard())}
              aria-label={cardOpen ? 'Hide room details' : 'Show room details'} aria-pressed={cardOpen} data-testid="tour-card-toggle" disabled={!ready}>
              <Info className={glyph} aria-hidden="true" />
            </button>
          )}
          {hasMap && (
            <button type="button" className={`${barBtn} ${mapOpen ? barOn : ''}`} onClick={toggleMap}
              aria-label={mapOpen ? 'Hide floor plan' : 'Show floor plan'} aria-pressed={mapOpen} data-testid="tour-map-toggle">
              <MapIcon className={glyph} aria-hidden="true" />
            </button>
          )}
          <button type="button" className={barBtn} disabled={!ready}
            onClick={() => { stopAutoplay(); moveToPose((savedPose && savedPose.id === activeId ? savedPose.pose : active?.cameraPose) ?? openingPose, { reset: true }); }}
            aria-label={active ? 'Reset to this stop' : 'Reset to starting view'} title={active ? 'Reset to this stop' : 'Reset to starting view'} data-testid="tour-reset">
            <RotateCcw className={glyph} aria-hidden="true" />
          </button>
          <button type="button" className={barBtn} disabled={!ready}
            onClick={() => {
              stopAutoplay();
              setExploration('free');
              if (mode === 'orbit') { if (scene.navigation) moveToPose(active?.cameraPose ?? scene.startCamera); else setMode('walk'); }
              else setMode('orbit');
            }}
            aria-label={mode === 'orbit' ? 'Return to walk mode' : 'Switch to orbit view'} data-testid="tour-mode">
            {mode === 'orbit' ? <Footprints className={glyph} aria-hidden="true" /> : <Compass className={glyph} aria-hidden="true" />}
          </button>
          {strip.length > 1 && (
            <button type="button" className={`${barBtn} ${autoplay ? barOn : ''}`} onClick={toggleAutoplay} disabled={!ready || reduce}
              aria-label={autoplay ? 'Pause hotspot autoplay' : 'Start hotspot autoplay'} aria-pressed={autoplay} data-testid="tour-autoplay">
              {autoplay ? <Pause className={glyph} aria-hidden="true" /> : <Play className={glyph} aria-hidden="true" />}
            </button>
          )}
          {phone && (
            <button type="button" className={`${barBtn} ${qualityOpen ? barOn : ''}`} onClick={() => setQualityOpen((v) => { if (!v) { setCardOpen(false); setMapOpen(false); setStripOpen(false); } return !v; })}
              aria-label="Render quality" aria-expanded={qualityOpen} data-testid="tour-quality">
              <SlidersHorizontal className={glyph} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
    </>
  );
}
