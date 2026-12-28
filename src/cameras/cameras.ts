// Where a camera might hang in each building, worked out from the floor plans.
// These are suggestions for a demo: no real camera is shown or connected, and
// none looks into an apartment. Pure module: no three.js and no DOM.
import { BUILDING_NAMES, type JourneyBuilding } from '../lib/journey.ts';
import type { BuildingLayout, FloorLayout, Point } from '../tower/layout.ts';
import { boundsOf, holds, stepTo, type PlacedCommon, type Rect } from '../tower/commons.ts';
import { footprint, partsOf } from '../tower/pieces.ts';

export type CameraArea = 'outside' | 'lobbies' | 'halls' | 'rooms' | 'parking';
export const AREA_LABELS: Record<CameraArea, string> = { outside: 'Outside', lobbies: 'Lobbies', halls: 'Halls', rooms: 'Common rooms', parking: 'Parking' };
export const CAMERA_AREAS = Object.keys(AREA_LABELS) as CameraArea[];
export interface Angle { /** 0 looks toward +z, radians. */ yaw: number; /** Down is positive. */ pitch: number; zoom: number }
export interface Camera extends Angle {
  id: string; name: string; area: CameraArea; building: JourneyBuilding; floor: number;
  x: number; z: number;
  /** Height above that floor, metres. */
  y: number;
  outdoors: boolean;
  /** Hung by the visitor. */
  mine?: true;
  /** Nothing on file says what this place is; Sand's shared rooms. */
  guess?: true;
  /** The shared place it watches, to walk to. */
  placeId?: string;
}

export const PITCH: [number, number] = [-0.5, 1.3];
export const ZOOM: [number, number] = [1, 4];
/** Vertical field of view at zoom 1, degrees. */
export const WIDE = 62;
const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const tidyAngle = (a: Angle): Angle => ({ yaw: wrap(a.yaw), pitch: clamp(a.pitch, PITCH), zoom: clamp(a.zoom, ZOOM) });
export const nudge = (a: Angle, turn: number, tilt: number, zoom = 1): Angle => tidyAngle({ yaw: a.yaw + turn / a.zoom, pitch: a.pitch + tilt / a.zoom, zoom: a.zoom * zoom });
/** A slow look from side to side. Every camera has its own rhythm. */
export function sweep(a: Angle, id: string, seconds: number): Angle {
  let seed = 0;
  for (const c of id) seed = (seed * 31 + c.charCodeAt(0)) % 997;
  return { ...a, yaw: a.yaw + Math.sin(seconds * 0.16 + seed) * 0.3 / a.zoom };
}
const aim = (x: number, z: number, y: number, tx: number, tz: number, ty = 0.8): Angle => ({ yaw: Math.atan2(tx - x, tz - z), pitch: Math.atan2(y - ty, Math.hypot(tx - x, tz - z)), zoom: 1 });
const middle = (r: Rect): Point => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
const round = (c: Camera): Camera => ({ ...c, x: Math.round(c.x * 100) / 100, z: Math.round(c.z * 100) / 100, yaw: Math.round(c.yaw * 1000) / 1000, pitch: Math.round(c.pitch * 1000) / 1000 });

const areaOf = (c: PlacedCommon): CameraArea => (c.kind === 'parking' || c.kind === 'drive' ? 'parking' : c.group === 'lobby' ? 'lobbies' : c.group === 'outside' ? 'outside' : 'rooms');

/* ---------- keeping the view clear ---------- */

/** Furniture that reaches camera height, so nothing hangs inside it or stares at its back. */
const tallIn = (c: PlacedCommon): Rect[] => c.pieces.filter((p) => partsOf(p).some((s) => s.y + s.h / 2 > 1.7)).map(footprint);
/** How far one can see from a point before a wall or something tall, up to `reach`. */
function sight(rooms: Rect[], tall: Rect[], x: number, z: number, yaw: number, reach = 12): number {
  const [ux, uz] = [Math.sin(yaw), Math.cos(yaw)];
  let far = 0;
  while (far < reach) {
    const [px, pz] = [x + ux * (far + 0.25), z + uz * (far + 0.25)];
    if (!rooms.some((r) => holds(r, px, pz, -0.02)) || tall.some((r) => holds(r, px, pz, -0.1))) break;
    far += 0.25;
  }
  return far;
}
/** What a camera there would show: the whole width of the picture counts, its middle most. */
const view = (rooms: Rect[], tall: Rect[], x: number, z: number, yaw: number) =>
  [-0.5, -0.25, 0, 0, 0.25, 0.5].reduce((sum, off) => sum + sight(rooms, tall, x, z, yaw + off), 0) / 6;

function hallCameras(layout: BuildingLayout, floor: FloorLayout): Camera[] {
  const [cx, cz] = middle(boundsOf(floor.outline));
  const taken = new Map<string, number>();
  return floor.halls.flatMap(([a, b]) => {
    const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 8) return [];
    const [p, q] = (alongX ? a[0] < b[0] : a[1] < b[1]) ? [a, b] : [b, a];
    const side = alongX ? ((a[1] + b[1]) / 2 < cz ? 'north' : 'south') : ((a[0] + b[0]) / 2 < cx ? 'west' : 'east');
    const n = (taken.get(side) ?? 0) + 1;
    taken.set(side, n);
    const slug = n > 1 ? `${side}-${n}` : side;
    const at = (from: Point, to: Point, end: string): Camera => {
      const [ux, uz] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
      // High in the corner of the hall, looking down its length.
      const off = layout.hallWidth / 2 - 0.32;
      // Doors, room signs and scanned rooms reach into the hall here and there, so try a few steps along it and keep the clearest.
      const spots = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5].flatMap((d) => [off, -off, 0].map((o) => {
        const [px, pz]: Point = [from[0] + ux * d - uz * o, from[1] + uz * d + ux * o];
        const inRoom = floor.rooms.some((r) => Math.abs(r.x - px) < r.width / 2 + 0.06 && Math.abs(r.z - pz) < r.depth / 2 + 0.06);
        const signs = floor.rooms.filter((r) => {
          const [dx, dz] = [r.door[0] + r.front[0] * 0.37 + r.front[1] * 0.62 - px, r.door[1] + r.front[1] * 0.37 + r.front[0] * 0.62 - pz];
          const ahead = dx * ux + dz * uz;
          return ahead > -0.4 && ahead < 2.4;
        }).length;
        // Walls of a stair or a lobby that cross the hall just in front.
        const walls = [0, 0.6, 1.2, 1.8, 2.4, 3].filter((s) => floor.commons.some((c) => !c.outdoor && c.rects.some((r) => holds(r, px + ux * s, pz + uz * s, -0.12)))).length;
        return { at: [px, pz] as Point, cost: (inRoom ? 100 : 0) + signs * 3 + walls * 2 + d * 0.3 + (o ? 0 : 0.8) };
      }));
      const [x, z] = spots.reduce((a, b) => (b.cost < a.cost - 1e-9 ? b : a)).at;
      return round({ id: `${layout.building}-${floor.level}-hall-${slug}${end ? `-${end}` : ''}`, name: `Floor ${floor.level} ${side} hall${n > 1 ? ` ${n}` : ''}${end ? `, ${end} end` : ''}`, area: 'halls', building: layout.building, floor: floor.level, y: 2.42, outdoors: false, x, z, ...aim(x, z, 2.42, from[0] + ux * 9, from[1] + uz * 9) });
    };
    const ends = alongX ? ['west', 'east'] : ['north', 'south'];
    return length > 30 ? [at(p, q, ends[0]), at(q, p, ends[1])] : [at(p, q, '')];
  });
}

function placeCameras(layout: BuildingLayout, floor: FloorLayout, c: PlacedCommon): Camera[] {
  const r = c.rects[0];
  const [cx, cz] = middle(r);
  const base = { building: layout.building, floor: floor.level, placeId: c.id, ...(c.source === 'guess' ? { guess: true as const } : {}) };
  const outdoors = c.outdoor && c.kind !== 'passage' && !(c.kind === 'parking');
  if (c.kind === 'walkway') {
    // From a corner of the building, along the wall and the sidewalk. The strip's own
    // trees stand in that line, so try both ends and each lane across the strip and
    // keep the view that reaches furthest past them (the usual end wins a tie).
    const alongX = r.x1 - r.x0 > r.z1 - r.z0;
    const y = 5.2;
    const tall = tallIn(c);
    const lanes = alongX ? [r.z0 + 0.6, cz, r.z1 - 0.6] : [r.x0 + 0.6, cx, r.x1 - 0.6];
    const ends: [number, number][] = alongX ? [[r.x0 + 0.6, r.x1 - 0.6], [r.x1 - 0.6, r.x0 + 0.6]] : [[r.z0 + 0.6, r.z1 - 0.6], [r.z1 - 0.6, r.z0 + 0.6]];
    if (c.code === 'south' || c.code === 'west') ends.reverse();
    let top = { score: -1, x: 0, z: 0, tx: 0, tz: 0 };
    for (const [from, to] of ends) for (const lane of lanes) {
      const [x, z] = alongX ? [from, lane] : [lane, from];
      if (tall.some((t) => holds(t, x, z, -0.3))) continue;
      const [tx, tz] = alongX ? [to, cz] : [cx, to];
      const score = view(c.rects, tall, x, z, Math.atan2(tx - x, tz - z));
      if (score > top.score + 0.01) top = { score, x, z, tx, tz };
    }
    if (top.score < 0) return [];
    return [round({ ...base, id: c.id, name: c.title, area: 'outside', outdoors: true, x: top.x, z: top.z, y, ...aim(top.x, top.z, y, top.tx, top.tz, 1.2) })];
  }
  // The drive runs under the floor above, so a camera there hangs below it.
  const y = c.kind === 'drive' ? 2.7 : outdoors ? 4.2 : 2.45;
  const by = outdoors ? 0.6 : c.kind === 'parking' && c.outdoor ? 2.6 : 0.35;
  const corners: Point[] = [[r.x0 + by, r.z0 + by], [r.x1 - by, r.z0 + by], [r.x1 - by, r.z1 - by], [r.x0 + by, r.z1 - by]];
  // The corner that sees the doors best is the one furthest from them.
  const score = ([x, z]: Point) => Math.min(...(c.doors.length ? c.doors.map((d) => Math.hypot(d.x - x, d.z - z)) : [0]));
  const best = corners.reduce((a, b) => (score(b) > score(a) + 0.01 ? b : a));
  // In a long yard or deck, look at a point a little way in rather than the far middle.
  const look = ([x, z]: Point): Angle => { const far = Math.hypot(cx - x, cz - z); const t = Math.min(1, (outdoors || c.outdoor ? 15 : 9) / far); return aim(x, z, y, x + (cx - x) * t, z + (cz - z) * t, 0.6); };
  const make = (p: Point, end: string, label: string): Camera => round({ ...base, id: `${c.id}${end}`, name: `${layout.fromPlan && floor.level > 1 && !/\d/.test(c.title) ? `Floor ${floor.level} ${c.title.toLowerCase()}` : c.title}${label}`, area: areaOf(c), outdoors, x: p[0], z: p[1], y, ...look(p) });
  if (c.kind === 'courtyard' || (c.kind === 'parking' && r.x1 - r.x0 > 30)) {
    const across = corners[(corners.indexOf(best) + 2) % 4];
    const side = (p: Point) => (p[0] < cx ? 'west' : 'east');
    return [make(best, '', `, ${side(best)} side`), make(across, '-2', `, ${side(across)} side`)];
  }
  const tall = tallIn(c);
  const small = Math.min(r.x1 - r.x0, r.z1 - r.z0) < 4 || c.kind === 'drive';
  if (!small && !tall.some((t) => holds(t, ...best, -0.3))) return [make(best, '', '')];
  // A narrow or crowded place: try every corner and heading, and keep the view that reaches furthest.
  const edges: Point[] = [[cx, r.z0 + by], [r.x1 - by, cz], [cx, r.z1 - by], [r.x0 + by, cz]];
  const room = c.kind === 'drive' ? [...c.rects, ...floor.zones] : c.rects;
  let top = { score: -1, at: best, yaw: 0 };
  for (const at of [...corners, ...edges]) {
    if (tall.some((t) => holds(t, ...at, -0.3))) continue;
    for (let k = 0; k < 24; k++) {
      const yaw = (k / 24) * Math.PI * 2;
      const inward = Math.cos(yaw - Math.atan2(cx - at[0], cz - at[1])) * 1.5;
      const score = view(room, tall, ...at, yaw) + inward;
      if (score > top.score) top = { score, at, yaw };
    }
  }
  const far = Math.max(3, Math.min(7, sight(room, tall, ...top.at, top.yaw)));
  return [round({ ...make(top.at, '', ''), yaw: wrap(top.yaw), pitch: Math.atan2(y - 1, far) })];
}

export function listCameras(layout: BuildingLayout): Camera[] {
  return layout.floors.flatMap((floor) => {
    const places = floor.commons.filter((c) => c.walkable).flatMap((c) => placeCameras(layout, floor, c));
    return [...places, ...hallCameras(layout, floor)];
  });
}
/** A first wall that goes around and through the whole property. */
export function startWall(all: Camera[]): string[] {
  const pick = (test: (c: Camera) => boolean) => all.find(test)?.id;
  return (['surf', 'sail', 'sand'] as const).flatMap((b) => [
    pick((c) => c.building === b && c.area === 'lobbies' && c.floor === 1),
    pick((c) => c.building === b && c.outdoors && (b === 'sail' ? /north$/.test(c.id) : /court$/.test(c.id))),
    pick((c) => c.building === b && c.area === 'halls' && c.floor === (b === 'surf' ? 3 : 2)),
  ]).filter((id): id is string => Boolean(id));
}
export const whereIs = (c: Camera) => `${BUILDING_NAMES[c.building]}, ${c.outdoors ? 'outside' : `floor ${c.floor}`}${c.guess ? ', a guess' : ''}`;

/* ---------- people passing by, so a demo picture has something moving in it ---------- */

export interface Walker { points: Point[]; length: number; speed: number; phase: number; color: string }
const COATS = ['#6b7f99', '#a3675a', '#5f8a72', '#8c7aa9', '#b08c4f', '#4f6f86'];
export function walkersOf(floor: FloorLayout): Walker[] {
  const tracks: Point[][] = [];
  for (const [a, b] of floor.halls) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 6) continue;
    const [nx, nz] = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
    for (const side of length > 24 ? [-0.42, 0.42] : [0.35]) tracks.push([[a[0] + nx * side, a[1] + nz * side], [b[0] + nx * side, b[1] + nz * side]]);
  }
  for (const c of floor.commons) {
    if (!c.walkable || c.kind === 'elevator') continue;
    // Whichever straight line from the door runs furthest before a wall or a chair.
    const from: Point = [c.start.x, c.start.z];
    let best: Point = from;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      let to: Point = from;
      for (let s = 0.4; s < 34; s += 0.4) {
        const next: Point = [from[0] + Math.sin(a) * s, from[1] + Math.cos(a) * s];
        const got = stepTo(floor, to, next);
        if (Math.hypot(got[0] - next[0], got[1] - next[1]) > 0.02 || !c.rects.some((r) => next[0] > r.x0 && next[0] < r.x1 && next[1] > r.z0 && next[1] < r.z1)) break;
        to = next;
      }
      if (Math.hypot(to[0] - from[0], to[1] - from[1]) > Math.hypot(best[0] - from[0], best[1] - from[1])) best = to;
    }
    if (Math.hypot(best[0] - from[0], best[1] - from[1]) > 1.5) tracks.push([from, best]);
  }
  return tracks.map((points, i) => ({ points, length: Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]), speed: 0.8 + (i % 4) * 0.13, phase: (i * 7.3) % 23, color: COATS[(i + floor.level) % COATS.length] }));
}
/** There and back again. */
export function walkerAt(w: Walker, seconds: number): { x: number; z: number; heading: number } {
  const trip = ((seconds * w.speed + w.phase) / w.length) % 2;
  const [t, back] = trip < 1 ? [trip, false] : [2 - trip, true];
  const [a, b] = w.points;
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, heading: Math.atan2(b[0] - a[0], b[1] - a[1]) + (back ? Math.PI : 0) };
}

/* ---------- what a visitor keeps ---------- */

export const CAMERA_STORAGE = 'vv.cameras.v1';
export const MAX_MINE = 24;
export const MAX_WALL = 9;
export interface SavedAngle extends Angle { id: string; cameraId: string; name: string }
export interface CameraState { angles: Record<string, Angle & { still?: true }>; saved: SavedAngle[]; mine: Camera[]; wall: string[] | null; /** The highest number given to a camera so far, so a number never comes back. */ made: number }
export const emptyCameras = (): CameraState => ({ angles: {}, saved: [], mine: [], wall: null, made: 0 });
/** How high a visitor's camera hangs. Under a room upstairs it stays below that floor. */
export function hangHeight(layout: BuildingLayout, level: number, x: number, z: number, outdoors: boolean): number {
  if (!outdoors) return 2.45;
  const above = layout.floors.find((f) => f.level === level + 1);
  const covered = above && holds(boundsOf(above.outline), x, z, -0.3) && !above.holes.some((h) => holds(boundsOf(h), x, z, 0.3));
  return covered ? 2.7 : 3.4;
}

const isId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{3,60}$/.test(v);
const readAngle = (v: unknown): Angle | null => {
  const a = (v ?? {}) as Angle;
  return [a.yaw, a.pitch, a.zoom].every((n) => typeof n === 'number' && Number.isFinite(n)) ? tidyAngle(a) : null;
};
/** Saved settings are read defensively: anything that does not check out is dropped. */
export function readCameras(raw: unknown): CameraState {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((o) => o && typeof o === 'object') as Record<string, unknown>[] : []);
  const angles: CameraState['angles'] = {};
  for (const [id, v] of Object.entries((s.angles && typeof s.angles === 'object' ? s.angles : {}) as Record<string, unknown>).slice(0, 400)) {
    const a = readAngle(v);
    if (a && isId(id)) angles[id] = { ...a, ...((v as { still?: unknown }).still === true ? { still: true as const } : {}) };
  }
  const saved = list(s.saved).flatMap((v): SavedAngle[] => { const a = readAngle(v); return a && isId(v.id) && isId(v.cameraId) && typeof v.name === 'string' ? [{ ...a, id: v.id, cameraId: v.cameraId, name: v.name.slice(0, 40) }] : []; }).slice(0, 200);
  const mine = list(s.mine).flatMap((v): Camera[] => {
    const a = readAngle(v);
    const spot = [v.x, v.y, v.z].every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 200);
    if (!a || !spot || typeof v.id !== 'string' || !/^my-\d+$/.test(v.id) || typeof v.name !== 'string' || !(String(v.building) in BUILDING_NAMES) || !CAMERA_AREAS.includes(v.area as CameraArea) || !Number.isInteger(v.floor) || (v.floor as number) < 1 || (v.floor as number) > 9) return [];
    return [{ ...a, id: v.id, name: v.name.slice(0, 40), area: v.area as CameraArea, building: v.building as JourneyBuilding, floor: v.floor as number, x: v.x as number, y: v.y as number, z: v.z as number, outdoors: v.outdoors === true, mine: true, ...(v.guess === true ? { guess: true as const } : {}), ...(isId(v.placeId) ? { placeId: v.placeId } : {}) }];
  }).filter((c, i, all) => all.findIndex((o) => o.id === c.id) === i).slice(0, MAX_MINE);
  const made = Math.max(0, Number.isSafeInteger(s.made) ? (s.made as number) : 0, ...mine.map((c) => Number(c.id.slice(3))));
  return { angles, saved, mine, made, wall: Array.isArray(s.wall) ? [...new Set(s.wall.filter(isId))].slice(0, MAX_WALL) : null };
}
/** The camera nearest to what a page is looking at, for a panel that follows a selection. */
export const cameraFor = (all: Camera[], building: JourneyBuilding, floor: number) => all.find((c) => c.building === building && c.floor === floor && c.area === 'halls') ?? all.find((c) => c.building === building && c.area === 'halls') ?? all[0];
