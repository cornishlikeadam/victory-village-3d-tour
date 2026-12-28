// One renderer draws every camera picture on the page, a few at a time, and
// copies each into its own small canvas. Browsers only allow a handful of 3D
// views at once, so nine pictures must share one.
import * as THREE from 'three';
import { BUILDING_NAMES, type JourneyBuilding } from '../lib/journey';
import { makePerson, type Person } from '../tower/people';
import type { FloorLayout } from '../tower/layout';
import { TowerWorld } from '../tower/world';
import { WIDE, sweep, walkerAt, walkersOf, type Angle, type Camera, type Walker } from './cameras';
import { aimAt, keepUp, type Held, canSee } from './sight';
import { cameraStore, layoutOf } from './store';

export interface WalkerTag { id: string; x: number; y: number }
export const walkerLabel = (id: string) => {
  const [building, floor, person] = id.split('-');
  return `${BUILDING_NAMES[building as JourneyBuilding] ?? 'Walker'} ${floor}-${String(Number(person) + 1).padStart(2, '0')}`;
};
export interface FeedSpec { canvas: HTMLCanvasElement; camera: Camera; big: boolean; visible: boolean; followId?: string; onTags?: (tags: WalkerTag[]) => void }
interface Feed extends FeedSpec { next: number; dirty: boolean }
interface Site { scene: THREE.Scene; world: TowerWorld; people: { id: string; floor: number; walker: Walker; figure: Person }[]; crowds: Set<number> }

/** Pictures a second: small ones and the large one. */
const RATE = matchMedia('(pointer: coarse)').matches ? { small: 5, big: 15 } : { small: 9, big: 24 };
/** Share of each second that drawing may take, so the rest of the page stays quick. */
const SHARE = 0.4;

let gl: THREE.WebGLRenderer | null = null;
let broken = false;
let sites = new Map<JourneyBuilding, Site>();
const feeds = new Set<Feed>();
const lens = new THREE.PerspectiveCamera(WIDE, 16 / 9, 0.1, 700);
let following = 0;
let frame = 0, rest = 0, playing = false, cost = 6;
/** Seconds the demo has been running. It stops with the pictures. */
let clock = 40, before = 0;
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((w) => w());

function start(): THREE.WebGLRenderer | null {
  if (gl || broken) return gl;
  try {
    gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch { broken = true; tell(); return null; }
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.16;
  gl.setClearColor('#12100e');
  gl.setSize(640, 360, false);
  gl.setScissorTest(true);
  const mine = gl;
  gl.domElement.addEventListener('webglcontextlost', (e) => {
    if (gl !== mine) return;
    e.preventDefault();
    // Too many 3D views, or the device ran short. Start once more from nothing, then give up plainly.
    close();
    // Nobody is looking: the next visit starts fresh.
    if (!feeds.size) return;
    const again = performance.now() - lostAt > 30000;
    lostAt = performance.now();
    if (again) window.setTimeout(() => { feeds.forEach((f) => { f.dirty = true; }); wake(); }, 800); else { broken = true; tell(); }
  });
  return gl;
}
/** When the 3D view was last lost: once in a while is restarted, twice in half a minute is not. */
let lostAt = -1e9;

function site(building: JourneyBuilding): Site {
  let found = sites.get(building);
  if (found) return found;
  const layout = layoutOf(building);
  const world = new TowerWorld(layout, true, true);
  const scene = new THREE.Scene();
  scene.add(world.root);
  found = { scene, world, people: [], crowds: new Set() };
  sites.set(building, found);
  return found;
}
function crowd(s: Site, index: number) {
  if (s.crowds.has(index)) return;
  s.crowds.add(index);
  walkersOf(s.world.layout.floors[index]).forEach((walker, i) => {
    const figure = makePerson(walker.color, Math.round(walker.phase * 7) + i * 13 + s.world.layout.floors[index].level * 101);
    s.scene.add(figure.group);
    s.people.push({ id: `${s.world.layout.building}-${s.world.layout.floors[index].level}-${i}`, floor: index, walker, figure });
  });
}

/** The angle in the picture right now, sweep included. */
function angleOf(camera: Camera): Angle {
  const set = cameraStore.angle(camera);
  return set.still ? set : sweep(set, camera.id, clock);
}
const sims = new Map<FloorLayout, Walker[]>();
/** The camera with the best view of one walker right now, or none between cameras. Works without drawing anything. */
/** One per walker, so two panels on the same person always show the same camera. */
const holds = new Map<string, Held>();
function coverage(id: string): Camera | undefined {
  const [building, level, person] = id.split('-');
  if (building !== 'sand' && building !== 'sail' && building !== 'surf') return;
  const layout = layoutOf(building), floor = layout.floors.find((f) => f.level === Number(level));
  if (!floor) return;
  let walkers = sims.get(floor);
  if (!walkers) sims.set(floor, walkers = walkersOf(floor));
  const walker = walkers[Number(person)];
  if (!walker) return;
  const { x, z } = walkerAt(walker, clock);
  const cameras = cameraStore.all().filter((c) => c.building === building && c.floor === floor.level);
  const held = keepUp(layout, floor, cameras, x, z, holds.get(id) ?? { since: clock, seen: clock }, clock);
  holds.set(id, held);
  return cameras.find((c) => c.id === held.id);
}
const none: WalkerTag[] = [];
const spot = new THREE.Vector3();
/** Where to put the tag of everybody this picture shows. */
function tagsIn(s: Site, index: number, feed: Feed): WalkerTag[] {
  const floor = s.world.layout.floors[index], out: WalkerTag[] = [];
  // Below the camera's name, and never cut off at the sides.
  const top = (feed.followId ? 28 : 68) / Math.max(1, feed.canvas.clientHeight) * 100, edge = Math.min(20, 32 / Math.max(1, feed.canvas.clientWidth) * 100);
  for (const p of s.people) {
    if (p.floor !== index || (feed.followId && p.id !== feed.followId)) continue;
    const { x, z } = p.figure.group.position;
    spot.set(x, s.world.y(index) + 1.95, z).project(lens);
    if (Math.abs(spot.x) > 0.96 || spot.y > 1.1 || spot.y < -0.9 || Math.abs(spot.z) >= 1 || !canSee(s.world.layout, floor, feed.camera, x, z)) continue;
    out.push({ id: p.id, x: Math.min(100 - edge, Math.max(edge, (spot.x + 1) * 50)), y: Math.max(top, (1 - spot.y) * 50) });
  }
  return out.length ? out : none;
}
function paint(feed: Feed) {
  const r = start();
  const { canvas, camera } = feed;
  const target = canvas.getContext('2d');
  if (!r || !target) return;
  const density = Math.min(feed.big ? 1.5 : 1.25, window.devicePixelRatio || 1);
  const w = Math.max(16, Math.min(feed.big ? 1440 : 560, Math.round(canvas.clientWidth * density)));
  const h = Math.max(9, Math.round((w * canvas.clientHeight) / Math.max(1, canvas.clientWidth)));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const sheet = r.domElement;
  if (sheet.width < w || sheet.height < h) r.setSize(Math.max(sheet.width, w), Math.max(sheet.height, h), false);

  const s = site(camera.building);
  const index = Math.max(0, s.world.layout.floors.findIndex((f) => f.level === camera.floor));
  s.world.standOn(index, camera.outdoors || camera.floor === 1);
  crowd(s, index);
  for (const p of s.people) {
    p.figure.group.visible = p.floor === index;
    if (!p.figure.group.visible) continue;
    const at = walkerAt(p.walker, clock);
    p.figure.group.position.set(at.x, s.world.y(index), at.z);
    p.figure.group.rotation.y = at.heading;
    // The same travelled distance walkerAt uses, so the stride meets the ground.
    p.figure.pose(clock * p.walker.speed + p.walker.phase);
  }
  const focus = feed.followId && s.people.find((p) => p.id === feed.followId);
  const point = focus ? focus.figure.group.position : undefined;
  const angle = point ? aimAt(camera, point.x, point.z) : angleOf(camera);
  const y = s.world.y(index) + camera.y;
  lens.fov = WIDE / angle.zoom;
  lens.aspect = w / h;
  lens.updateProjectionMatrix();
  lens.position.set(camera.x, y, camera.z);
  lens.lookAt(camera.x + Math.sin(angle.yaw) * Math.cos(angle.pitch), y - Math.sin(angle.pitch), camera.z + Math.cos(angle.yaw) * Math.cos(angle.pitch));
  r.setViewport(0, 0, w, h);
  r.setScissor(0, 0, w, h);
  r.render(s.scene, lens);
  target.drawImage(sheet, 0, sheet.height - h, w, h, 0, 0, w, h);
  canvas.dataset.drawn = '1';
  feed.onTags?.(tagsIn(s, index, feed));
}

function loop(now: number) {
  frame = 0;
  if (document.hidden) return;
  const live = [...feeds].filter((f) => f.visible);
  if (!live.length && !following) return;
  if (playing) clock += Math.min(0.25, (now - before) / 1000);
  before = now;
  const slowest = (cost * live.length) / SHARE;
  let left = 12;
  for (const feed of live.sort((a, b) => a.next - b.next)) {
    if (left <= 0) break;
    if (!feed.dirty && !(playing && now >= feed.next)) continue;
    const from = performance.now();
    feed.dirty = false;
    paint(feed);
    const took = performance.now() - from;
    cost += (Math.min(60, took) - cost) * 0.12;
    left -= took;
    feed.next = now + Math.max(1000 / (feed.big ? RATE.big : RATE.small), slowest);
  }
  if (!broken && ((following && playing) || (gl && (playing || live.some((f) => f.dirty))))) frame = requestAnimationFrame(loop);
}
function wake() { if (!frame && !document.hidden && !broken) { before = performance.now(); frame = requestAnimationFrame(loop); } }
function close() {
  cancelAnimationFrame(frame);
  frame = 0;
  // People's geometries and materials are shared by every figure (people.ts), so only the world is disposed.
  sites.forEach((s) => s.world.dispose());
  sites = new Map();
  const old = gl;
  gl = null;
  old?.dispose();
  old?.forceContextLoss();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
cameraStore.subscribe(() => { feeds.forEach((f) => { f.dirty = true; }); wake(); });

export const engine = {
  coverage,
  /** Begin on the camera somebody was picked on. */
  startOn(id: string, cameraId: string) { holds.set(id, { id: cameraId, since: clock, seen: clock }); },
  watchWalker() { following++; wake(); return () => { following--; }; },
  add(spec: FeedSpec) {
    window.clearTimeout(rest);
    const feed: Feed = { ...spec, next: 0, dirty: true };
    feeds.add(feed);
    wake();
    return {
      set(change: Partial<FeedSpec>) { Object.assign(feed, change); feed.dirty = true; wake(); },
      remove() {
        feeds.delete(feed);
        // Going from the wall to one camera should not load everything twice.
        if (!feeds.size) { window.clearTimeout(rest); rest = window.setTimeout(() => { if (!feeds.size) { close(); broken = false; lostAt = -1e9; if (following) wake(); } }, 6000); }
      },
    };
  },
  play(on: boolean) { playing = on; if (on) wake(); tell(); },
  angleOf,
  /** The resting angle from which a sweep shows this one now, so starting it does not jump. */
  restOf(camera: Camera, shown: Angle): Angle { return { ...shown, yaw: 2 * shown.yaw - sweep(shown, camera.id, clock).yaw }; },
  isPlaying: () => playing,
  isBroken: () => broken,
  subscribe(l: () => void) { watchers.add(l); return () => { watchers.delete(l); }; },
};
// Movement starts on its own only when the visitor has not asked for less of it.
playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
