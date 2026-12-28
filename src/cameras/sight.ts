// Which camera can see a simulated walker. Nothing is drawn here: it checks the
// line of sight against the same boxes the 3D pictures are built from.
import type { Rect } from '../tower/commons.ts';
import { commonBoxes, facadeBars } from '../tower/commonScenery.ts';
import type { BuildingLayout, FloorLayout, PlacedRoom } from '../tower/layout.ts';
import { REAL_STEP, hallBoxes } from '../tower/scenery.ts';
import { PITCH, WIDE, type Angle, type Camera } from './cameras.ts';

/** How far away a walker is still worth following, metres. */
export const REACH = 45;
/** Following can zoom in further than a person can by hand, so a distant walker still fills the picture. */
export const FOLLOW_ZOOM: [number, number] = [1, 6];
const HEAD = 1.55, CHEST = 1.05;

interface Box extends Rect { y0: number; y1: number }
const known = new WeakMap<FloorLayout, Box[]>();
/** Everything solid on a floor, from the same boxes the picture is drawn with. Glass and its thin frames are left out. */
function solids(layout: BuildingLayout, floor: FloorLayout): Box[] {
  const had = known.get(floor);
  if (had) return had;
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, k = 0.5): Box => {
    const [c, s] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))];
    const [hx, hz] = [(w * c + d * s) * k, (w * s + d * c) * k];
    return { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, y0: y - h * k, y1: y + h * k };
  };
  const bar = ([x, y, z, w, h, d, yaw]: number[]) => box(x, y, z, w, h, d, yaw);
  const home = (r: PlacedRoom, y: number) => box(r.x, y + 1.4, r.z, r.width - 0.2, 2.8, r.depth - 0.2);
  const { lists, lids, parts } = commonBoxes(layout, floor, 'full');
  const { piers, bands } = facadeBars(floor, REAL_STEP);
  const above = layout.floors[layout.floors.indexOf(floor) + 1];
  const made = [
    ...floor.rooms.map((r) => home(r, 0)),
    // Of the metal, only the panels over doors are big enough to hide anybody.
    ...[...lists.paint, ...lists.frame.filter((f) => f[4] > 0.3 && Math.max(f[3], f[5]) > 0.3), ...lids, ...hallBoxes(layout, floor).plaster, ...piers, ...bands].map(bar),
    // A ball fills less than the box around it.
    ...parts.filter((p) => Math.max(p.w, p.d) > 0.25).map((p) => box(p.x, p.y, p.z, p.w, p.h, p.d, p.yaw, p.shape === 2 ? 0.42 : 0.5)),
    // Room names over the doors.
    ...floor.commons.filter((c) => !c.outdoor).flatMap((c) => c.doors.filter((d) => !d.out).slice(0, 2)).map((d) => box(d.x, 2.41, d.z, d.axis === 'z' ? 1.5 : 0.26, 0.28, d.axis === 'z' ? 0.26 : 1.5)),
    // An outside camera hangs higher than the next floor starts.
    ...(above ? above.rooms.map((r) => home(r, REAL_STEP)) : []),
  ].filter((b) => b.y1 > CHEST);
  known.set(floor, made);
  return made;
}

type Spot = [number, number, number];
function hits(b: Box, [x, y, z]: Spot, [tx, ty, tz]: Spot): boolean {
  let near = 0, far = 1;
  for (const [from, to, lo, hi] of [[x, tx, b.x0, b.x1], [y, ty, b.y0, b.y1], [z, tz, b.z0, b.z1]]) {
    const by = to - from;
    if (Math.abs(by) < 1e-9) { if (from < lo || from > hi) return false; continue; }
    const [p, q] = [(lo - from) / by, (hi - from) / by];
    near = Math.max(near, Math.min(p, q));
    far = Math.min(far, Math.max(p, q));
    if (near > far) return false;
  }
  // Something the lens itself hangs in, or the walker is standing in, does not count.
  return far > 0.01 && near < 0.985;
}
export function canSee(layout: BuildingLayout, floor: FloorLayout, camera: Camera, x: number, z: number): boolean {
  const far = Math.hypot(x - camera.x, z - camera.z);
  if (far > REACH || far < 0.75) return false;
  const boxes = solids(layout, floor), eye: Spot = [camera.x, camera.y, camera.z];
  return [HEAD, CHEST].some((y) => !boxes.some((b) => hits(b, eye, [x, y, z])));
}

/** Point a camera at a walker, near enough that the figure stands about a third as tall as the picture. */
export function aimAt(camera: Camera, x: number, z: number): Angle {
  const flat = Math.max(0.5, Math.hypot(x - camera.x, z - camera.z)), slant = Math.hypot(flat, camera.y - 0.95);
  const open = (2 * Math.atan(1.75 / 0.36 / 2 / slant) * 180) / Math.PI;
  return { yaw: Math.atan2(x - camera.x, z - camera.z), pitch: Math.atan2(camera.y - 0.95, flat), zoom: Math.min(FOLLOW_ZOOM[1], Math.max(FOLLOW_ZOOM[0], WIDE / open)) };
}
/**
 * The camera with the best view of a walker. It stays with the one it has until
 * that loses sight or another is clearly nearer, so the picture does not flicker.
 */
export function bestCamera(layout: BuildingLayout, floor: FloorLayout, cameras: Camera[], x: number, z: number, held?: string): Camera | undefined {
  return cameras
    .map((camera) => ({ camera, far: Math.hypot(x - camera.x, z - camera.z) }))
    .filter(({ camera, far }) => far < REACH && Math.atan2(camera.y - 0.95, far) < PITCH[1])
    .map(({ camera, far }) => ({ camera, cost: (far + (far < 2 ? 6 : 0)) * (camera.id === held ? 0.55 : 1) }))
    .sort((a, b) => a.cost - b.cost)
    .find(({ camera }) => canSee(layout, floor, camera, x, z))?.camera;
}
