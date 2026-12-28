// The shared parts of each building: lobbies, common rooms, stairs, elevators,
// parking, courtyards and the ground around the walls. Also where a visitor can
// walk. Kept apart from the apartment roster, so the 295 rooms stay 295.
//
// Sail and Surf are traced from the architect sheets (src/data/commonPlan.ts).
// Sand has no sheet: its shared places stand where floor 1 skips room numbers,
// and are guesses until somebody checks them.
//
// Pure module: no three.js and no DOM.
import { COMMON_PLAN } from '../data/commonPlan.ts';
import type { JourneyBuilding } from '../lib/journey.ts';
import { expandSet, footprint, piece, type Piece } from './pieces.ts';

type Point = [number, number];
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export type CommonGroup = 'lobby' | 'room' | 'outside' | 'stairs';
export type CommonKind = 'lobby' | 'foyer' | 'lounge' | 'study' | 'studio' | 'lab' | 'laundry' | 'meeting' | 'vending' | 'stair' | 'elevator' | 'courtyard' | 'passage' | 'plaza' | 'parking' | 'drive' | 'bikes' | 'walkway';
export interface CommonDoor { x: number; z: number; axis: 'x' | 'z'; width: number; out: boolean }

export interface PlacedCommon {
  id: string;
  building: JourneyBuilding;
  floor: number;
  /** Room code on the sheet, or a short name where the sheet has none. */
  code: string;
  title: string;
  kind: CommonKind;
  group: CommonGroup;
  /** Where the outline came from. */
  source: 'plan' | 'map' | 'guess';
  outdoor: boolean;
  walkable: boolean;
  rects: Rect[];
  doors: CommonDoor[];
  pieces: Piece[];
  /** Middle of the main rectangle. */
  x: number;
  z: number;
  /** Where a visitor starts, and which way they face. */
  start: { x: number; z: number; heading: number };
  note: string;
}
export interface FloorCommons {
  commons: PlacedCommon[];
  /** Staff and utility rooms: drawn as closed blocks, never entered. */
  closed: Rect[];
  /** Strips of corridor that join a common room to the hall. */
  links: Rect[];
  /** Outdoor ground that joins one outside place to the next. */
  paths: Rect[];
  /** Ways through a wall: doors, and where two spaces meet. */
  openings: Rect[];
  /** Walkable ground, then the things standing on it. */
  zones: Rect[];
  blocks: Rect[];
}

export const GROUP_LABELS: Record<CommonGroup, string> = { lobby: 'Lobbies and foyers', room: 'Common rooms', outside: 'Outside', stairs: 'Stairs and elevators' };
const GROUP_OF: Record<CommonKind, CommonGroup> = {
  lobby: 'lobby', foyer: 'lobby', lounge: 'room', study: 'room', studio: 'room', lab: 'room', laundry: 'room', meeting: 'room', vending: 'room',
  stair: 'stairs', elevator: 'stairs', courtyard: 'outside', passage: 'outside', plaza: 'outside', parking: 'outside', drive: 'outside', bikes: 'outside', walkway: 'outside',
};
const PLAIN: Record<string, string> = { 'Res Study': 'Study', 'Res Lab': 'Lab', 'Res Studio': 'Studio', 'Res Lounge': 'Lounge' };
const NOTES: Partial<Record<CommonKind, string>> = {
  lobby: 'Furniture follows the pieces drawn on the plan. Colours are ours.', foyer: 'The elevators open here.', lounge: 'Soft seating by the windows.', study: 'Tables and desks for residents.',
  studio: 'Work tables for studio projects.', lab: 'Computer desks and a small table.', laundry: 'Washers and dryers.', meeting: 'One long table for groups.', vending: 'Drinks and snacks.',
  courtyard: 'Open to the sky, with lawn, trees and string lights.', passage: 'A covered way through the building, with a gate.', plaza: 'Paved, between Surf and Sail.',
  parking: 'The deck inside Sail’s U.', drive: 'Cars come in here from the west.', bikes: 'Racks along the south wall.', walkway: 'The sidewalk along this side.',
};

const FT = 0.3048;
/** How much room a walker needs on each side. */
export const BODY = 0.22;
const r3 = (v: number) => Math.round(v * 1e3) / 1e3;
export const rect = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0: r3(Math.min(x0, x1)), z0: r3(Math.min(z0, z1)), x1: r3(Math.max(x0, x1)), z1: r3(Math.max(z0, z1)) });
export const holds = (r: Rect, x: number, z: number, by = 0) => x >= r.x0 + by && x <= r.x1 - by && z >= r.z0 + by && z <= r.z1 - by;
const middle = (r: Rect): Point => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
export const boundsOf = (points: Point[]): Rect => rect(Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1])));
type Ground = Pick<FloorCommons, 'zones' | 'blocks'>;

export function canStand({ zones, blocks }: Ground, x: number, z: number) {
  return zones.some((r) => holds(r, x, z, BODY)) && !blocks.some((r) => holds(r, x, z, -BODY * 0.8));
}
/** Move as far as the walls and furniture allow, sliding along them. */
export function stepTo(ground: Ground, from: Point, to: Point): Point {
  const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.12));
  let [x, z] = from;
  const [dx, dz] = [(to[0] - from[0]) / steps, (to[1] - from[1]) / steps];
  for (let i = 0; i < steps; i++) {
    if (canStand(ground, x + dx, z + dz)) { x += dx; z += dz; } else if (dx && canStand(ground, x + dx, z)) x += dx; else if (dz && canStand(ground, x, z + dz)) z += dz; else break;
  }
  return [x, z];
}
/** The closest place to stand, looking outward in rings. */
export function nearestSpot(ground: Ground, x: number, z: number, reach = 12): Point | null {
  if (canStand(ground, x, z)) return [x, z];
  for (let r = 0.3; r <= reach; r += 0.3) {
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const p: Point = [x + Math.sin(a) * r, z + Math.cos(a) * r];
      if (canStand(ground, ...p)) return p;
    }
  }
  return null;
}
/** Which shared place a point is in: the smallest one that holds it. */
export function placeAt(commons: PlacedCommon[], x: number, z: number): PlacedCommon | undefined {
  const size = (r: Rect) => (r.x1 - r.x0) * (r.z1 - r.z0);
  return commons.flatMap((c) => c.rects.filter((r) => holds(r, x, z)).map((r) => ({ c, size: size(r) }))).sort((a, b) => a.size - b.size)[0]?.c;
}

/* ---------- outside ---------- */

interface Draft { code: string; title: string; kind: CommonKind; source: PlacedCommon['source']; rects: Rect[]; doors: CommonDoor[]; pieces: Piece[]; note?: string }

/** The sidewalk starts this far from the walls and is this wide. */
export const RING_GAP = 0.5;
export const RING = 4.2;
const every = (from: number, to: number, gap: number) => { const n = Math.max(1, Math.floor((to - from) / gap)); return Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 0.5)) / n); };
const tree = (x: number, z: number, w = 2.8) => piece('tree', x, z, 0, w, w, false);

const SIDES: Record<JourneyBuilding, [string, string, string, string]> = {
  surf: ['Victory Drive front', 'Jefferson Street side', '44th Street side', 'Montgomery Street side'],
  sail: ['Victory Drive front', 'Barnard Street side', '44th Street side', 'Jefferson Street side'],
  sand: ['Victory Drive front', 'East side', 'Garage side', 'West side'],
};
/** The four sidewalks, north first and then clockwise. */
function sidewalks(building: JourneyBuilding, outline: Point[]): Draft[] {
  const b = boundsOf(outline);
  const [ix0, iz0, ix1, iz1] = [b.x0 - RING_GAP, b.z0 - RING_GAP, b.x1 + RING_GAP, b.z1 + RING_GAP];
  const [ox0, oz0, ox1, oz1] = [ix0 - RING, iz0 - RING, ix1 + RING, iz1 + RING];
  const [north, east, south, west] = SIDES[building];
  const alongX = (z: number, inward: number) => [...every(ox0 + 2, ox1 - 2, 9).map((x) => tree(x, z + inward * 0.75)), ...every(ox0, ox1, 16).map((x) => piece('lamp', x + 3.4, z + inward * 0.5, 0, 0.2, 0.2))];
  const alongZ = (x: number, inward: number) => [...every(iz0 + 3, iz1 - 3, 9).map((z) => tree(x + inward * 0.75, z)), ...every(iz0 + 2, iz1 - 2, 18).map((z) => piece('lamp', x + inward * 0.5, z + 3.2, 0, 0.2, 0.2))];
  const side = (code: string, title: string, r: Rect, pieces: Piece[]): Draft => ({ code, title, kind: 'walkway', source: 'map', rects: [r], doors: [], pieces });
  return [
    side('north', north, rect(ox0, oz0, ox1, iz0), [...alongX(oz0, 1), piece('callbox', b.x0 + 6, oz0 + 0.5, 0, 0.3, 0.3)]),
    side('east', east, rect(ix1, iz0, ox1, iz1), alongZ(ox1, -1)),
    side('south', south, rect(ox0, iz1, ox1, oz1), [...alongX(oz1, -1), piece('callbox', b.x1 - 6, oz1 - 0.5, 0, 0.3, 0.3)]),
    side('west', west, rect(ox0, iz0, ix0, iz1), alongZ(ox0, 1)),
  ];
}
function courtPieces(r: Rect): Piece[] {
  const [cx, cz] = middle(r);
  const [w, d] = [r.x1 - r.x0, r.z1 - r.z0];
  const spot = (x: number) => [piece('round', x, cz, 0, 0.9, 0.9), piece('stool', x - 0.9, cz, 0, 0.38, 0.38), piece('stool', x + 0.9, cz, 0, 0.38, 0.38)];
  return [
    ...[0.12, 0.37, 0.63, 0.88].map((t, i) => tree(r.x0 + w * t, r.z0 + d * (i % 2 ? 0.3 : 0.7), 3)),
    ...[0.25, 0.5, 0.75].flatMap((t) => [piece('bench', r.x0 + w * t, r.z0 + 1.6, 0, 1.6, 0.45), piece('bench', r.x0 + w * t, r.z1 - 1.6, Math.PI, 1.6, 0.45)]),
    ...[0.2, 0.4, 0.6, 0.8].map((t) => piece('festoon', r.x0 + w * t, cz, Math.PI / 2, d - 0.6, 0.1, false)),
    ...[0.18, 0.82].flatMap((t) => [piece('bollard', r.x0 + w * t, r.z0 + 2.6, 0, 0.16, 0.16), piece('bollard', r.x0 + w * t, r.z1 - 2.6, 0, 0.16, 0.16)]),
    ...spot(cx - 2.6), ...spot(cx + 2.6),
  ];
}
const CARS = ['#7b8794', '#b7bcc2', '#31363c', '#8c3b3b', '#355a7a', '#d9d6cf'];
/** Pillars, lights and a few parked cars, in the bays the sheets draw along each aisle. */
function deckPieces(r: Rect, floor: number): Piece[] {
  const [w, d] = [r.x1 - r.x0, r.z1 - r.z0];
  const rows = d > 20 ? [0.075, 0.415, 0.585] : [0.2];
  const inside = [r.x0 + 1, r.x1 - 1] as const;
  const columns = d > 20 ? [0.25, 0.5, 0.75].flatMap((t) => every(...inside, 9.5).map((x) => piece('column', x, r.z0 + d * t, 0, 0.5, 0.5))) : [];
  const strips = (d > 20 ? [0.17, 0.33, 0.67, 0.83] : [0.5]).flatMap((t) => every(...inside, 7).map((x) => piece('striplight', x, r.z0 + d * t, 0, 1.6, 0.16, false)));
  return [...columns, ...strips, ...rows.flatMap((t, row) => every(r.x0 + w * 0.17, r.x1 - w * 0.17, 2.7).flatMap((x, i) => ((i * 7 + row * 5 + floor * 3) % 5 < 2
    ? [piece('car', x, r.z0 + d * t + (d > 20 ? 0.4 : 0), row === 1 ? Math.PI : 0, 1.8, 4.3, true, CARS[(i + row * 2 + floor) % CARS.length])] : [])))];
}
function bikePieces(x0: number, x1: number, z: number, gap: number): Piece[] {
  return every(x0, x1, gap).flatMap((x, i) => [piece('rack', x, z, Math.PI / 2, 0.6, 0.1), ...(i % 3 ? [piece('bike', x + 0.22, z, Math.PI / 2, 1.6, 0.4, true, ['#d1495b', '#2e86ab', '#edae49', '#66a182'][i % 4])] : [])]);
}

/* ---------- putting a floor together ---------- */

/** Scanned rooms are a little deeper than the plan draws them, so a shared place gives way where they meet. */
function giveWay(r: Rect, rooms: Rect[]): Rect {
  const out = { ...r };
  for (const o of rooms) {
    const [w, d] = [Math.min(out.x1, o.x1) - Math.max(out.x0, o.x0), Math.min(out.z1, o.z1) - Math.max(out.z0, o.z0)];
    if (Math.min(w, d) <= 0 || Math.min(w, d) > 1.8) continue;
    if (w < d) { if (o.x0 > out.x0) out.x1 = r3(o.x0); else out.x0 = r3(o.x1); } else if (o.z0 > out.z0) out.z1 = r3(o.z0); else out.z0 = r3(o.z1);
  }
  return out;
}

const away = (r: Rect, p: { x: number; z: number }) => Math.hypot(Math.max(r.x0 - p.x, 0, p.x - r.x1), Math.max(r.z0 - p.z, 0, p.z - r.z1));

/** The way across between two rectangles that touch, when there is one. */
function crossing(a: Rect, b: Rect): Rect | null {
  const [x0, x1, z0, z1] = [Math.max(a.x0, b.x0), Math.min(a.x1, b.x1), Math.max(a.z0, b.z0), Math.min(a.z1, b.z1)];
  if (x1 - x0 > 0.9 && Math.abs(z0 - z1) < 0.95) return rect(x0, Math.min(z0, z1) - 0.7, x1, Math.max(z0, z1) + 0.7);
  if (z1 - z0 > 0.9 && Math.abs(x0 - x1) < 0.95) return rect(Math.min(x0, x1) - 0.7, z0, Math.max(x0, x1) + 0.7, z1);
  return null;
}

function finish(building: JourneyBuilding, level: number, rooms: Rect[], drafts: Draft[], closed: Rect[], links: Rect[], paths: Rect[], halls: [Point, Point][], hallWidth: number, outline: Point[]): FloorCommons {
  for (const d of drafts) {
    d.rects = d.rects.map((r) => giveWay(r, rooms));
    // A trimmed room can lose the strip a chair stood on.
    d.pieces = d.pieces.filter((p) => d.rects.some((r) => holds(r, p.x, p.z, -0.1)));
  }
  const half = hallWidth / 2;
  const hallRects = halls.map(([a, b]) => rect(Math.min(a[0], b[0]) - half, Math.min(a[1], b[1]) - half, Math.max(a[0], b[0]) + half, Math.max(a[1], b[1]) + half));
  const edge = boundsOf(outline);
  /** The way through an inside door: from its own room to whatever corridor or room is on the other side. */
  const through = (d: CommonDoor, own: Rect[], others: Rect[]): Rect => {
    const [u, v, u0, u1, v0, v1] = d.axis === 'x' ? ['x', 'z', 'x0', 'x1', 'z0', 'z1'] as const : ['z', 'x', 'z0', 'z1', 'x0', 'x1'] as const;
    const w = d.width / 2 + BODY;
    const room = [...own].sort((a, b) => away(a, d) - away(b, d))[0];
    // The door moves along with a room that gave way.
    const was = d[v];
    if (room[v1] - room[v0] > d.width) d[v] = r3(Math.min(room[v1] - d.width / 2, Math.max(room[v0] + d.width / 2, was)));
    const inward = (room[u0] + room[u1]) / 2 > d[u] ? 1 : -1;
    const inside = inward > 0 ? Math.max(d[u] + 1.1, room[u0] + 0.7) : Math.min(d[u] - 1.1, room[u1] - 0.7);
    const gaps = others.filter((o) => Math.min(o[v1], d[v] + w) - Math.max(o[v0], d[v] - w) > 0.7).map((o) => (inward > 0 ? d[u] - o[u1] : o[u0] - d[u])).filter((g) => g > -2 && g < 4.5);
    const outside = d[u] - inward * Math.max(1.1, (gaps.length ? Math.min(...gaps) : 0) + 0.7);
    const [lo, hi] = [Math.min(d[v], was) - w, Math.max(d[v], was) + w];
    return d.axis === 'x' ? rect(inside, lo, outside, hi) : rect(lo, inside, hi, outside);
  };
  const street = (d: CommonDoor): Rect => {
    const w = d.width / 2 + BODY;
    // A street door reaches out to the sidewalk.
    if (d.axis === 'x') { const west = d.x - edge.x0 < edge.x1 - d.x; return rect(west ? d.x + 1.1 : d.x - 1.1, d.z - w, west ? edge.x0 - RING_GAP - 0.8 : edge.x1 + RING_GAP + 0.8, d.z + w); }
    const north = d.z - edge.z0 < edge.z1 - d.z;
    return rect(d.x - w, north ? d.z + 1.1 : d.z - 1.1, d.x + w, north ? edge.z0 - RING_GAP - 0.8 : edge.z1 + RING_GAP + 0.8);
  };
  const enter = drafts.filter((d) => GROUP_OF[d.kind] !== 'stairs');
  const joins: Rect[] = [];
  const join = (list: Rect[]) => list.forEach((a, i) => list.slice(i + 1).forEach((b) => { const c = crossing(a, b); if (c) joins.push(c); }));
  join(drafts.filter((d) => GROUP_OF[d.kind] === 'outside').flatMap((d) => d.rects));
  for (const d of enter) if (d.rects.length > 1) join(d.rects);
  for (const link of links) for (const hall of hallRects) { const c = crossing(link, hall); if (c) joins.push(c); }
  const openings = [...enter.flatMap((d) => d.doors.map((g) => (g.out ? street(g) : through(g, d.rects, [...hallRects, ...links, ...enter.filter((o) => o !== d).flatMap((o) => o.rects)])))), ...joins];
  const zones = [...hallRects, ...links, ...paths, ...enter.flatMap((d) => d.rects), ...openings];
  const blocks = drafts.flatMap((d) => d.pieces.filter((p) => p.solid).map(footprint));

  const commons = drafts.map((d): PlacedCommon => {
    const main = d.rects[0];
    const [x, z] = middle(main);
    const own: Ground = { zones: d.rects, blocks };
    // Start just inside a door, or in the far corner of a place without one.
    const inward = (px: number, pz: number): Point => { const s = Math.min(1, 2 / Math.max(0.01, Math.hypot(x - px, z - pz))); return [px + (x - px) * s, pz + (z - pz) * s]; };
    const wanted = (d.doors.length ? d.doors.map((g): Point => [g.x, g.z]) : [[main.x0, main.z0], [main.x1, main.z0], [main.x0, main.z1], [main.x1, main.z1]] as Point[]).map((p) => inward(...p));
    const spots = [...wanted, [x, z] as Point].map((p) => nearestSpot(own, ...p, 6)).filter((p): p is Point => Boolean(p));
    const [sx, sz] = spots.sort((a, b) => Math.hypot(b[0] - x, b[1] - z) - Math.hypot(a[0] - x, a[1] - z))[0] ?? [x, z];
    return {
      id: `${building}-${level}-${d.code.toLowerCase()}`, building, floor: level, code: d.code, title: d.title, kind: d.kind, group: GROUP_OF[d.kind], source: d.source,
      outdoor: GROUP_OF[d.kind] === 'outside', walkable: GROUP_OF[d.kind] !== 'stairs', rects: d.rects, doors: d.doors, pieces: d.pieces, x: r3(x), z: r3(z),
      start: { x: r3(sx), z: r3(sz), heading: r3(Math.atan2(x - sx, z - sz)) },
      note: d.note ?? NOTES[d.kind] ?? '',
    };
  });
  return { commons, closed, links, paths, openings, zones, blocks };
}

/** Sail and Surf. `world` turns feet on the sheets into metres. */
export function planCommons(building: 'sail' | 'surf', level: number, world: (p: Point) => Point, halls: [Point, Point][], hallWidth: number, outline: Point[], rooms: Rect[]): FloorCommons {
  const box = ([a, b, c, d]: number[]) => rect(...world([a, b]), ...world([c, d]));
  const closed: Rect[] = [];
  const links: Rect[] = [];
  const paths: Rect[] = [];
  const drafts: Draft[] = [];
  for (const s of COMMON_PLAN[`${building}-${level}`] ?? []) {
    const rects = s.rects.map(box);
    if (s.kind === 'closed') { closed.push(...rects); continue; }
    const kind = s.kind as CommonKind;
    const [main] = rects;
    links.push(...(s.links ?? []).map(box));
    const pieces = (s.set ?? []).flatMap(([group, x, y, facing = 0, count]) => expandSet(group, ...world([x, y]), (facing * Math.PI) / 180, count));
    if (kind === 'courtyard') pieces.push(...courtPieces(main));
    if (kind === 'parking') pieces.push(...deckPieces(main, level));
    if (kind === 'bikes') pieces.push(...bikePieces(main.x0 + 0.5, main.x1 - 0.5, main.z0 + 1.1, 1));
    if (kind === 'stair') {
      const [w, d] = [main.x1 - main.x0 - 0.3, main.z1 - main.z0 - 0.3];
      pieces.push(w > d ? piece('stairs', ...middle(main), Math.PI / 2, d, w) : piece('stairs', ...middle(main), 0, w, d));
    }
    const plain = PLAIN[s.name] ?? s.name;
    drafts.push({
      code: s.code, title: /^\d/.test(s.code) && kind !== 'elevator' ? `${plain} ${s.code}` : plain, kind, source: 'plan', rects, pieces,
      doors: (s.doors ?? []).map(([x, y, axis, width, out]) => { const [px, pz] = world([x, y]); return { x: px, z: pz, axis, width: r3(width * FT), out: Boolean(out) }; }),
    });
  }
  if (level === 1) {
    drafts.push(...sidewalks(building, outline));
    const edge = boundsOf(outline);
    if (building === 'surf') {
      const paved = box([225.6, 48.2, 268, 84.7]);
      const plaza = rect(edge.x1 + RING_GAP + RING, paved.z0, paved.x1, paved.z1);
      drafts.push({ code: 'plaza', title: 'Jefferson Street plaza', kind: 'plaza', source: 'plan', rects: [plaza], doors: [], pieces: [
        ...[0.2, 0.8].flatMap((t) => [piece('planter', plaza.x1 - 2, plaza.z0 + (plaza.z1 - plaza.z0) * t, 0, 0.8, 2.2), piece('bench', plaza.x1 - 3.6, plaza.z0 + (plaza.z1 - plaza.z0) * t, -Math.PI / 2, 1.6, 0.45)]),
        ...every(plaza.z0, plaza.z1, 2).map((z) => piece('bollard', plaza.x1 - 0.4, z, 0, 0.16, 0.16)),
      ] });
      // The covered passage runs out onto the sidewalk.
      const [passage] = drafts.find((d) => d.kind === 'passage')!.rects;
      paths.push(rect(passage.x1 - 0.8, passage.z0, edge.x1 + RING_GAP + 0.8, passage.z1));
    } else {
      const plaza = box([-16.4, 60.8, 18.2, 92]);
      drafts.push({ code: 'plaza', title: 'Jefferson Street plaza', kind: 'plaza', source: 'plan', rects: [plaza], doors: [], pieces: [
        ...bikePieces(plaza.x0 + 1, plaza.x1 - 1, plaza.z1 - 0.9, 1),
        piece('planter', plaza.x1 - 1, middle(plaza)[1], 0, 0.8, 2.2), piece('bench', plaza.x1 - 2.4, middle(plaza)[1], -Math.PI / 2, 1.6, 0.45), piece('bench', middle(plaza)[0], plaza.z0 + 1, 0, 1.6, 0.45),
      ] });
      const [drive] = drafts.find((d) => d.kind === 'drive')!.rects;
      const [bikes] = drafts.find((d) => d.kind === 'bikes')!.rects;
      const west = edge.x0 - RING_GAP - 0.8;
      paths.push(rect(west, drive.z0, drive.x0 + 0.8, drive.z1), rect(west, plaza.z0, plaza.x0 + 0.8, plaza.z1), rect(bikes.x0, bikes.z1 - 0.8, bikes.x1, edge.z1 + RING_GAP + 0.8));
    }
  }
  return finish(building, level, rooms, drafts, closed, links, paths, halls, hallWidth, outline);
}

/** Sand. Nothing is on file about shared rooms upstairs, and there is no sheet to check, so none are drawn there. */
export function sandCommons(level: number, world: (p: Point) => Point, halls: [Point, Point][], hallWidth: number, outline: Point[], rooms: Rect[]): FloorCommons {
  if (level !== 1) return finish('sand', level, rooms, [], [], [], [], halls, hallWidth, outline);
  const box = (a: number, b: number, c: number, d: number) => rect(...world([a, b]), ...world([c, d]));
  const door = (x: number, z: number, axis: 'x' | 'z', width: number, out = false): CommonDoor => { const [px, pz] = world([x, z]); return { x: px, z: pz, axis, width, out }; };
  const set = (...list: [string, number, number, number?, number?][]) => list.flatMap(([group, x, z, facing = 0, count]) => expandSet(group, ...world([x, z]), (facing * Math.PI) / 180, count));
  const guess = (code: string, title: string, kind: CommonKind, rects: Rect[], doors: CommonDoor[], pieces: Piece[], skipped: string): Draft => ({
    code, title, kind, source: 'guess', rects, doors, pieces, note: `Floor 1 has no room ${skipped}, so this spot is shared or staff space. Its use and furniture are guesses.`,
  });
  const court = box(-19.7, -18.6, 41.2, -0.2);
  return finish('sand', level, rooms, [
    guess('entry', 'Street entry', 'foyer', [box(-38.3, -12, -30.5, -7.2)], [door(-30.5, -9.6, 'x', 2.4), door(-38.3, -9.6, 'x', 1.8, true)], set(['bench', -34, -11.6, 0], ['plant', -31.2, -11.5], ['plant', -37.6, -7.8], ['mat', -37.2, -9.6, 90]), '1115'),
    guess('lounge', 'Courtyard lounge', 'lobby', [box(-27.9, -12.6, -20.1, -8)], [door(-27.9, -9.2, 'x', 1.8), door(-19.9, -9.2, 'x', 1.8)], set(['sofaset', -24, -11, 0, 0], ['plant', -20.7, -12.1], ['plant', -27.3, -12.1]), '1114'),
    guess('corner', 'Corner room', 'laundry', [box(-28, 10.6, -24.4, 18.4)], [door(-26, 10.6, 'z', 1.4)], set(['washer', -27.5, 14.5, 90, 5], ['folding', -25.8, 17.9, 180]), '1123'),
    guess('garden', 'Garden room', 'lounge', [box(28.7, 0.2, 41, 8)], [door(34.8, 8, 'z', 2), door(34.8, 0.1, 'z', 1.8)], set(['sofaset', 31.6, 2.6, 0, 2], ['sofaset', 38, 2.6, 0, 2], ['round', 39.2, 6.2, 0, 3], ['screen', 28.8, 6, 90], ['plant', 40.4, 0.8]), '1134'),
    guess('study', 'Study room', 'study', [box(32.1, 10.6, 41, 18.4)], [door(36.4, 10.6, 'z', 1.6)], set(['table', 34.4, 14.4, 90, 6], ['table', 38.4, 14.4, 90, 6], ['desks', 36.5, 17.9, 0, 5], ['plant', 32.7, 11.2]), '1135 or 1137'),
    { code: 'court', title: 'Courtyard', kind: 'courtyard', source: 'map', rects: [court], doors: [], pieces: courtPieces(court) },
    ...sidewalks('sand', outline),
  ], [], [], [], halls, hallWidth, outline);
}

/** Where a walk begins: the place asked for, else the elevators or the lobby, else the middle of the hall. */
export function walkStart(floor: FloorCommons & { level: number; halls: [Point, Point][] }, placeId?: string): { x: number; z: number; heading: number } {
  const open = floor.commons.filter((c) => c.walkable);
  const place = open.find((c) => c.id === placeId) ?? (floor.level > 1 ? open.find((c) => c.kind === 'foyer') : undefined) ?? open.find((c) => c.kind === 'lobby');
  if (place) return place.start;
  const [a, b] = [...floor.halls].sort((p, q) => Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) - Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]))[0];
  const [x, z] = nearestSpot(floor, a[0] + (b[0] - a[0]) * 0.12, a[1] + (b[1] - a[1]) * 0.12) ?? a;
  return { x, z, heading: Math.atan2(b[0] - a[0], b[1] - a[1]) };
}
