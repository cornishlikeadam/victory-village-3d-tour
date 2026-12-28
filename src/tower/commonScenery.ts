// Draws the shared places: floors, walls, ceilings, signs, furniture and the
// ground outside. commons.ts decides where everything stands.
//
// 'open' is for the see-through building: low walls and no ceilings, so you look in.
// 'full' is for walking and cameras: real walls, glass fronts, ceilings and lights.
import * as THREE from 'three';
import { RING, RING_GAP, boundsOf, type FloorCommons, type PlacedCommon, type Rect } from './commons';
import type { BuildingLayout, FloorLayout } from './layout';
import { partsOf, piece, type Part, type Piece } from './pieces';
import { SHAPES, bars, canvasTexture, makeGlass } from './scenery';

/** Ceiling height inside the shared rooms. */
export const CEILING = 2.72;
const LOW = 1.05;

/** Many tinted parts in as few draw calls as there are shapes. */
export function makeParts(parts: Part[]): THREE.Group {
  const group = new THREE.Group();
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const colour = new THREE.Color();
  for (const glow of [false, true]) SHAPES.forEach((shape, kind) => {
    const list = parts.filter((p) => p.shape === kind && Boolean(p.glow) === glow);
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(shape, glow ? new THREE.MeshBasicMaterial() : new THREE.MeshStandardMaterial({ roughness: 0.82 }), list.length);
    list.forEach((p, i) => {
      mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(p.x, p.y, p.z), turn.setFromAxisAngle(up, p.yaw), new THREE.Vector3(p.w, p.h, p.d)));
      mesh.setColorAt(i, glow ? colour.set(p.color).multiplyScalar(1.5) : colour.set(p.color));
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  });
  return group;
}
export const makePieces = (pieces: Piece[]) => makeParts(pieces.flatMap(partsOf));

const slab = (r: Rect, top: number, thick: number, color: string): Part => ({ shape: 0, x: (r.x0 + r.x1) / 2, y: top - thick / 2, z: (r.z0 + r.z1) / 2, w: r.x1 - r.x0, h: thick, d: r.z1 - r.z0, yaw: 0, color });
const inset = (r: Rect, by: number): Rect => ({ x0: r.x0 + by, z0: r.z0 + by, x1: r.x1 - by, z1: r.z1 - by });

const FLOOR: Record<PlacedCommon['kind'], string> = {
  lobby: '#b7a88f', foyer: '#a99f92', lounge: '#8f86a3', study: '#8b9b86', studio: '#a8998c', lab: '#7f92a3', laundry: '#a9b6bb', meeting: '#94837a', vending: '#a69c8f',
  stair: '#8d877e', elevator: '#6d6862', courtyard: '#a59b8c', passage: '#9c9385', plaza: '#a3998a', parking: '#4b4946', drive: '#4b4946', bikes: '#7d776e', walkway: '#8c867b',
};

/* ---------- walls ---------- */

interface Edge { alongX: boolean; at: number; from: number; to: number; /** Which way the room lies. */ inward: 1 | -1 }
const edgesOf = (r: Rect): Edge[] => [
  { alongX: true, at: r.z0, from: r.x0, to: r.x1, inward: 1 }, { alongX: true, at: r.z1, from: r.x0, to: r.x1, inward: -1 },
  { alongX: false, at: r.x0, from: r.z0, to: r.z1, inward: 1 }, { alongX: false, at: r.x1, from: r.z0, to: r.z1, inward: -1 },
];
const across = (e: Edge, r: Rect): [number, number] => (e.alongX ? [r.z0, r.z1] : [r.x0, r.x1]);
const along = (e: Edge, r: Rect): [number, number] => (e.alongX ? [r.x0, r.x1] : [r.z0, r.z1]);
/** Does the rectangle pass through the wall line, by at least `by` on each side? */
const crosses = (e: Edge, r: Rect, by: number) => across(e, r)[0] < e.at - by && across(e, r)[1] > e.at + by;

/** What is left of a wall once the gaps are taken out, and the gaps themselves. */
export function splitWall(from: number, to: number, gaps: [number, number][]): { solid: [number, number][]; open: [number, number][] } {
  const solid: [number, number][] = [], open: [number, number][] = [];
  let at = from;
  for (const [a, b] of gaps.map(([a, b]): [number, number] => [Math.max(from, a), Math.min(to, b)]).filter(([a, b]) => b - a > 0.05).sort((p, q) => p[0] - q[0])) {
    if (a - at > 0.05) solid.push([at, a]);
    const last = open[open.length - 1];
    if (last && a <= last[1] + 0.01) last[1] = Math.max(last[1], b); else open.push([a, b]);
    at = Math.max(at, b);
  }
  if (to - at > 0.05) solid.push([at, to]);
  return { solid, open };
}

interface WallLists { paint: number[][]; glass: number[][]; frame: number[][]; trim: number[][] }
function wall(list: WallLists, e: Edge, [a, b]: [number, number], height: number, glass: boolean) {
  const thick = height > 2 ? 0.1 : 0.07;
  const put = (to: number[][], s: number, y: number, length: number, h: number, t: number, off = 0) => {
    const v = e.at - e.inward * (thick / 2 - off);
    to.push(e.alongX ? [s, y, v, length, h, t] : [v, y, s, t, h, length]);
  };
  const [mid, length] = [(a + b) / 2, b - a];
  if (!glass || height < 2) {
    put(list.paint, mid, height / 2, length, height, thick);
    if (height > 2) put(list.trim, mid, 0.06, length, 0.12, thick + 0.03);
    return;
  }
  put(list.glass, mid, height / 2, length, height, 0.02);
  put(list.frame, mid, 0.06, length, 0.12, thick);
  put(list.frame, mid, height - 0.05, length, 0.1, thick);
  put(list.frame, mid, 2.2, length, 0.05, thick * 0.8);
  const posts = Math.max(1, Math.round(length / 1.9));
  for (let i = 0; i <= posts; i++) put(list.frame, a + (length * i) / posts, height / 2, 0.06, height, thick);
}

const GLASS_FRONT = new Set<PlacedCommon['kind']>(['lobby', 'lounge', 'study', 'studio', 'lab', 'meeting']);

/** Room names on plates over the doors, readable from both sides. */
function makePlates(commons: PlacedCommon[]): THREE.Mesh | null {
  const plates = commons.filter((c) => !c.outdoor).flatMap((c) => c.doors.filter((d) => !d.out).slice(0, 2).map((d) => ({ d, title: c.title })));
  if (!plates.length) return null;
  const [cw, ch] = [512, 96];
  const texture = canvasTexture(cw, plates.length * ch, (ctx) => plates.forEach(({ title }, i) => {
    ctx.fillStyle = '#171411';
    ctx.fillRect(0, i * ch, cw, ch);
    ctx.fillStyle = '#f7f0e4';
    ctx.font = "500 50px -apple-system, 'Helvetica Neue', Arial, sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, cw / 2, i * ch + ch / 2 + 2, cw - 40);
  }));
  const position: number[] = [], uv: number[] = [];
  const [w, y0, y1] = [1.5 / 2, 2.27, 2.55];
  plates.forEach(({ d }, i) => {
    const [v1, v0] = [1 - i / plates.length, 1 - (i + 1) / plates.length];
    for (const face of [1, -1]) {
      const out = face * 0.13;
      // Left to right as seen by somebody standing on that side.
      const [ax, az, bx, bz] = d.axis === 'z' ? [d.x - w * face, d.z + out, d.x + w * face, d.z + out] : [d.x + out, d.z + w * face, d.x + out, d.z - w * face];
      position.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
      uv.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture }));
}

/* ---------- outside ---------- */

/** Streets past the sidewalk, only on the sides that face one. */
function streets(layout: BuildingLayout): Part[] {
  const b = boundsOf(layout.floors[0].outline);
  const edge = RING_GAP + RING;
  const [x0, z0, x1, z1] = [b.x0 - edge, b.z0 - edge, b.x1 + edge, b.z1 + edge];
  const [wide, run] = [8.4, 26];
  const list: Part[] = [];
  const road = (r: Rect, alongX: boolean) => {
    list.push(slab(r, -0.16, 0.24, '#3c3b3b'));
    const [from, to] = alongX ? [r.x0, r.x1] : [r.z0, r.z1];
    for (let s = from + 1; s < to - 2; s += 4.6) {
      const m = alongX ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2;
      list.push(slab(alongX ? { x0: s, x1: s + 2.2, z0: m - 0.07, z1: m + 0.07 } : { z0: s, z1: s + 2.2, x0: m - 0.07, x1: m + 0.07 }, -0.145, 0.02, '#d8c37a'));
    }
  };
  const sides = { surf: 'nsw', sail: 'nse', sand: 'n' }[layout.building];
  if (sides.includes('n')) road({ x0: x0 - run, x1: x1 + run, z0: z0 - wide - 0.1, z1: z0 - 0.1 }, true);
  if (sides.includes('s')) road({ x0: x0 - run, x1: x1 + run, z0: z1 + 0.1, z1: z1 + wide + 0.1 }, true);
  if (sides.includes('w')) road({ x0: x0 - wide - 0.1, x1: x0 - 0.1, z0: z0 - 0.1, z1: z1 + 0.1 }, false);
  if (sides.includes('e')) road({ x0: x1 + 0.1, x1: x1 + wide + 0.1, z0: z0 - 0.1, z1: z1 + 0.1 }, false);
  return list;
}

function ground(c: PlacedCommon, level: number): Part[] {
  // The upper decks are drawn with the building; only level 1 needs its floor here.
  if (level > 1) return [];
  const list = c.rects.map((r, i) => slab(r, 0.004 + (c.kind === 'walkway' ? 0 : 0.006) + i * 0.002, 0.42, FLOOR[c.kind]));
  if (c.kind === 'courtyard') {
    // Lawns between crossing paths.
    const r = c.rects[0];
    const [mx, mz, path] = [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 1.1];
    const far = [mx - (r.x1 - r.x0) * 0.25, mx, mx + (r.x1 - r.x0) * 0.25];
    const xs = [r.x0 + 2.4, ...far.flatMap((x) => [x - path, x + path]), r.x1 - 2.4];
    for (let i = 0; i < xs.length; i += 2) for (const [z0, z1] of [[r.z0 + 2.7, mz - 1.4], [mz + 1.4, r.z1 - 2.7]]) if (xs[i + 1] - xs[i] > 0.6 && z1 - z0 > 0.6) list.push(slab({ x0: xs[i], x1: xs[i + 1], z0, z1 }, 0.035, 0.03, '#5d7f4c'));
  }
  if (c.kind === 'walkway') {
    const r = c.rects[0];
    const alongX = r.x1 - r.x0 > r.z1 - r.z0;
    const [from, to] = alongX ? [r.x0, r.x1] : [r.z0, r.z1];
    for (let s = Math.ceil(from / 2.4) * 2.4; s < to; s += 2.4) list.push(slab(alongX ? { x0: s - 0.012, x1: s + 0.012, z0: r.z0, z1: r.z1 } : { z0: s - 0.012, z1: s + 0.012, x0: r.x0, x1: r.x1 }, 0.008, 0.01, '#736d63'));
  }
  return list;
}

/* ---------- one floor ---------- */

export function makeCommons(layout: BuildingLayout, floor: FloorLayout, detail: 'open' | 'full'): THREE.Group {
  const group = new THREE.Group();
  const full = detail === 'full';
  const height = full ? CEILING : LOW;
  const half = layout.hallWidth / 2;
  const halls = floor.halls.map(([a, b]): Rect => ({ x0: Math.min(a[0], b[0]) - half, x1: Math.max(a[0], b[0]) + half, z0: Math.min(a[1], b[1]) - half, z1: Math.max(a[1], b[1]) + half }));
  const homes = floor.rooms.map((r): Rect => ({ x0: r.x - r.width / 2, x1: r.x + r.width / 2, z0: r.z - r.depth / 2, z1: r.z + r.depth / 2 }));
  const lists: WallLists = { paint: [], glass: [], frame: [], trim: [] };
  const lids: number[][] = [];
  const parts: Part[] = [];
  const skin = boundsOf(floor.outline);
  const outer = (e: Edge) => (e.alongX ? Math.min(Math.abs(e.at - skin.z0), Math.abs(e.at - skin.z1)) : Math.min(Math.abs(e.at - skin.x0), Math.abs(e.at - skin.x1))) < 1.6;
  const lamps = (r: Rect) => {
    const [w, d] = [r.x1 - r.x0, r.z1 - r.z0];
    const [nx, nz] = [Math.max(1, Math.round(w / 3.6)), Math.max(1, Math.round(d / 3.2))];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) parts.push({ shape: 0, x: r.x0 + (w * (i + 0.5)) / nx, y: CEILING - 0.012, z: r.z0 + (d * (j + 0.5)) / nz, w: Math.min(1.3, w * 0.5), h: 0.03, d: 0.26, yaw: 0, color: '#fff0d2', glow: true });
  };
  const lid = (r: Rect) => lids.push([(r.x0 + r.x1) / 2, CEILING + 0.03, (r.z0 + r.z1) / 2, r.x1 - r.x0, 0.05, r.z1 - r.z0]);
  /** Walls around one rectangle, open wherever a way leads through. */
  const enclose = (r: Rect, ways: Rect[], glassy: boolean, holes: number) => {
    for (const e of edgesOf(r)) {
      const gaps = ways.filter((w) => crosses(e, w, holes)).map((w) => along(e, w));
      const street = outer(e);
      const { solid, open } = splitWall(e.from, e.to, gaps);
      const glass = glassy && (street || open.length > 0);
      for (const s of solid) {
        // Glass faces the street and the halls, never the apartment next door.
        const parted = glass ? splitWall(s[0], s[1], homes.filter((h) => crosses(e, h, -0.6)).map((h) => along(e, h))) : { solid: [], open: [s] };
        for (const p of parted.solid) wall(lists, e, p, height, true);
        for (const p of parted.open) wall(lists, e, p, height, false);
      }
      if (!full) continue;
      for (const [a, b] of open) {
        if (b - a > 4.2) continue;
        const put = (list: number[][], s: number, y: number, length: number, h: number, t: number) => list.push(e.alongX ? [s, y, e.at - e.inward * 0.05, length, h, t] : [e.at - e.inward * 0.05, y, s, t, h, length]);
        put(glass ? lists.frame : lists.paint, (a + b) / 2, (2.2 + CEILING) / 2, b - a, CEILING - 2.2, 0.09);
        for (const s of [a, b]) put(lists.frame, s, 1.1, 0.07, 2.2, 0.15);
        put(lists.frame, (a + b) / 2, 2.2, b - a, 0.07, 0.15);
      }
    }
  };

  for (const c of floor.commons) {
    const others = c.rects.length > 1 ? c.rects : [];
    if (c.outdoor) {
      parts.push(...ground(c, floor.level));
      if (c.kind === 'passage') for (const r of c.rects) {
        enclose(r, [...floor.openings, ...floor.paths], false, 0.2);
        if (full) { lid(r); lamps(r); }
      }
      continue;
    }
    if (c.kind === 'elevator') { parts.push(...c.rects.map((r) => slab(inset(r, 0.02), height, height, '#8b8379'))); continue; }
    for (const r of c.rects) {
      parts.push(slab(r, 0.03, 0.03, FLOOR[c.kind]));
      const deep = halls.filter((h) => edgesOf(r).some((e) => crosses(e, h, 0.3)));
      enclose(r, [...floor.openings, ...floor.links, ...deep, ...others.filter((o) => o !== r)], GLASS_FRONT.has(c.kind), 0.1);
      if (full) { lid(r); lamps(r); }
    }
    if (full && c.kind === 'stair') for (const d of c.doors) {
      parts.push({ shape: 0, x: d.x, y: 1.05, z: d.z, w: d.axis === 'x' ? 0.3 : 0.95, h: 2.1, d: d.axis === 'x' ? 0.95 : 0.3, yaw: 0, color: '#5f6a72' }, { shape: 0, x: d.x, y: 2.34, z: d.z, w: d.axis === 'x' ? 0.34 : 0.4, h: 0.16, d: d.axis === 'x' ? 0.4 : 0.34, yaw: 0, color: '#ff5a48', glow: true });
    }
  }
  for (const r of floor.links) {
    parts.push(slab(r, 0.024, 0.02, '#7a7168'));
    enclose(r, [...floor.openings, ...halls, ...floor.links.filter((l) => l !== r), ...floor.commons.filter((c) => !c.outdoor).flatMap((c) => c.rects)], false, -0.04);
    if (full) { lid(r); lamps(r); }
  }
  if (floor.level === 1) for (const r of floor.paths) parts.push(slab(r, 0.002, 0.42, '#8c867b'));
  for (const r of floor.closed) parts.push(slab(inset(r, 0.04), full ? CEILING : LOW * 0.8, full ? CEILING : LOW * 0.8, full ? '#b9b1a4' : '#5c5650'));
  if (floor.level === 1) parts.push(...streets(layout));
  if (full) for (const h of floor.halls) {
    // A window at the end of a hall that stops at the outside wall.
    const alongX = Math.abs(h[1][0] - h[0][0]) > Math.abs(h[1][1] - h[0][1]);
    const r: Rect = { x0: Math.min(h[0][0], h[1][0]) - half, x1: Math.max(h[0][0], h[1][0]) + half, z0: Math.min(h[0][1], h[1][1]) - half, z1: Math.max(h[0][1], h[1][1]) + half };
    const ways = [...floor.openings, ...floor.links, ...halls.filter((o) => o.x0 !== r.x0 || o.x1 !== r.x1 || o.z0 !== r.z0 || o.z1 !== r.z1)];
    for (const e of edgesOf(r)) if (e.alongX !== alongX) for (const s of splitWall(e.from, e.to, ways.filter((w) => crosses(e, w, -0.05)).map((w) => along(e, w))).solid) wall(lists, e, s, 2.62, true);
  }

  group.add(makeParts([...parts, ...floor.commons.flatMap((c) => c.pieces.flatMap(partsOf))]));
  const add = (list: number[][], material: THREE.Material, order = 0) => { if (!list.length) { material.dispose(); return; } const mesh = bars(list, material); mesh.renderOrder = order; group.add(mesh); };
  add(lists.paint, new THREE.MeshStandardMaterial({ color: full ? '#d8d0c2' : '#b3a893', roughness: 0.92, emissive: '#cfc6b6', emissiveIntensity: full ? 0.12 : 0.04 }));
  add(lists.frame, new THREE.MeshStandardMaterial({ color: '#2b2521', roughness: 0.45, metalness: 0.55 }));
  add(lists.trim, new THREE.MeshStandardMaterial({ color: '#8f877b', roughness: 0.8 }));
  add(lids, new THREE.MeshStandardMaterial({ color: '#cfc7ba', roughness: 0.95, emissive: '#cfc7ba', emissiveIntensity: 0.14 }));
  add(lists.glass, makeGlass(), 4);
  if (full) { const plates = makePlates(floor.commons); if (plates) group.add(plates); }
  return group;
}

/** The outside of a floor at its real height: piers and a band under the windows, left open beside lobbies and gates. */
export function facadeBars(floor: FloorLayout, step: number): { piers: number[][]; bands: number[][] } {
  const piers: number[][] = [], bands: number[][] = [];
  const open = floor.level === 1 ? [...floor.commons.filter((c) => !['walkway', 'courtyard', 'plaza', 'stair', 'elevator'].includes(c.kind)).flatMap((c) => c.rects), ...floor.paths, ...floor.openings] : [];
  for (const ring of [floor.outline, ...floor.holes]) ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length];
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.6) return;
    const yaw = Math.atan2(-(bz - az), bx - ax);
    const n = Math.max(1, Math.round(length / 3.4));
    for (let k = 0; k < n; k++) {
      const [px, pz] = [ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n];
      const [mx, mz] = [ax + ((bx - ax) * (k + 0.5)) / n, az + ((bz - az) * (k + 0.5)) / n];
      const clear = (x: number, z: number) => open.some((r) => x > r.x0 - 1.3 && x < r.x1 + 1.3 && z > r.z0 - 1.3 && z < r.z1 + 1.3);
      if (!clear(px, pz)) piers.push([px, step / 2 - 0.42, pz, 0.46, step, 0.34, yaw]);
      if (!clear(mx, mz)) bands.push([mx, 0.08, mz, length / n, 1, 0.24, yaw]);
      // The band over a shopfront or a gate.
      else bands.push([mx, 2.92, mz, length / n, 0.36, 0.24, yaw]);
    }
  });
  return { piers, bands };
}

/** Every apartment as a closed block with its blinds down, some lit from behind. Cameras never draw what is inside. */
export function makeBlinds(floor: FloorLayout): THREE.Group {
  const group = new THREE.Group();
  const lit: number[][] = [], dark: number[][] = [];
  for (const r of floor.rooms) (Number(r.number) * 7 % 5 < 2 ? lit : dark).push([r.x, 1.4, r.z, r.width - 0.2, 2.8, r.depth - 0.2]);
  if (lit.length) group.add(bars(lit, new THREE.MeshStandardMaterial({ color: '#e3cfa8', roughness: 1, emissive: '#e0a860', emissiveIntensity: 0.55 })));
  if (dark.length) group.add(bars(dark, new THREE.MeshStandardMaterial({ color: '#a8a095', roughness: 1 })));
  return group;
}

/** People for the camera demo: plain figures, never anybody real. */
export const makePerson = (color: string) => makePieces([piece('person', 0, 0, 0, 0.4, 0.3, false, color)]);
export type { FloorCommons };
