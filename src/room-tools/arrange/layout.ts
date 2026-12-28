// The rules for moving furniture: where a piece may stand, what it bumps into, and how
// a layout travels in a link.
//
// Pure module: no three.js, no DOM. Metres on the floor, x and z as in the room model.
// Angles are radians about y, the same way round as three.js rotation.y.

export interface Move { dx: number; dz: number; /** About the piece's own centre. */ turn: number }
/** Only pieces that were moved are listed. An empty layout is the room as modelled. */
export type Layout = Record<string, Move>;
export interface Footprint {
  id: string;
  x: number;
  z: number;
  /** Half sizes along the piece's own sides. */
  hx: number;
  hz: number;
  angle: number;
  /** Height range. Without both, the piece counts as floor to ceiling. */
  low?: number;
  high?: number;
}
export interface Bounds { minX: number; maxX: number; minZ: number; maxZ: number }
/** The room as modelled, before anything is moved. */
export interface Plan {
  pieces: Footprint[];
  /** Walls, kitchens, bathroom fixtures: anything that stays put. */
  fixed: Footprint[];
  bounds: Bounds;
  /** For rooms that are not a plain rectangle. */
  onFloor?: (x: number, z: number) => boolean;
}
export type ProblemKind = 'piece' | 'fixed' | 'outside';
export interface Problem { id: string; kind: ProblemKind; /** The other piece or fixed thing. */ other?: string }

/** Overlap this small is only touching. */
export const TOUCH = 0.02;
/** Pieces modelled further into each other than this belong together, like a chair under a table. */
const NESTED = 0.08;
/** How far a piece modelled slightly into one wall may also sit into the next. */
const WALL_SLACK = 0.1;
const SNAP = 0.08;
const SNAP_TURN = (7 * Math.PI) / 180;
const QUARTER = Math.PI / 2;
const HOME: Move = { dx: 0, dz: 0, turn: 0 };

/** The same direction, between -180 and 180 degrees. */
export function tidyTurn(turn: number): number {
  const full = Math.PI * 2;
  return turn - full * Math.round(turn / full);
}

/** Whole centimetres and degrees, which is what is saved and shared. */
export function tidyMove({ dx, dz, turn }: Move): Move {
  const cm = (n: number) => (Math.round(n * 100) || 0) / 100;
  return { dx: cm(dx), dz: cm(dz), turn: ((Math.round((tidyTurn(turn) * 180) / Math.PI) || 0) * Math.PI) / 180 };
}

const isHome = ({ dx, dz, turn }: Move) => dx === 0 && dz === 0 && turn === 0;

export const moveOf = (layout: Layout, id: string): Move => (Object.prototype.hasOwnProperty.call(layout, id) ? layout[id] : HOME);

/** A copy of the layout with one piece moved. Back where it started means it is no longer listed. */
export function withMove(layout: Layout, id: string, move: Move): Layout {
  const next = { ...layout };
  if (isHome(move)) delete next[id];
  else next[id] = move;
  return next;
}

export function sameLayout(a: Layout, b: Layout): boolean {
  const ids = Object.keys(a);
  return ids.length === Object.keys(b).length && ids.every((id) => {
    const p = moveOf(a, id), q = moveOf(b, id);
    return p.dx === q.dx && p.dz === q.dz && p.turn === q.turn;
  });
}

export function placeFootprint(piece: Footprint, move: Move): Footprint {
  return { ...piece, x: piece.x + move.dx, z: piece.z + move.dz, angle: piece.angle + move.turn };
}

/** Half the width and depth of the upright rectangle around a turned piece. */
function reach({ hx, hz, angle }: Footprint) {
  const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
  return { x: hx * cos + hz * sin, z: hx * sin + hz * cos };
}

export function footprintCorners({ x, z, hx, hz, angle }: Footprint): { x: number; z: number }[] {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([a, b]) => ({ x: x + a * cos + b * sin, z: z - a * sin + b * cos }));
}

/** Hold a piece inside the room. One modelled slightly past the edge may stay that far past it. */
export function keepInside(piece: Footprint, move: Move, bounds: Bounds): Move {
  const was = reach(piece), now = reach(placeFootprint(piece, move));
  const hold = (at: number, home: number, half: number, homeHalf: number, min: number, max: number) => {
    const low = Math.min(min, home - homeHalf) + half, high = Math.max(max, home + homeHalf) - half;
    return low > high ? (low + high) / 2 : Math.max(low, Math.min(high, at));
  };
  return {
    dx: hold(piece.x + move.dx, piece.x, now.x, was.x, bounds.minX, bounds.maxX) - piece.x,
    dz: hold(piece.z + move.dz, piece.z, now.z, was.z, bounds.minZ, bounds.maxZ) - piece.z,
    turn: move.turn,
  };
}

/** How far a button may carry a piece past where it was sent, to get to the other side of a wall. */
const HOP = 0.6;

/**
 * Whether the middle of a piece would be on open floor. A piece may overlap a wall, and is marked
 * for it, but it may not vanish inside one. Judged in whole centimetres, as it will be saved.
 */
export function canStand({ fixed = [], onFloor }: Partial<Plan>, home: Footprint, move: Move): boolean {
  const clear = (at: Footprint) => !fixed.some((thing) => overlapDepth({ ...at, hx: 0, hz: 0 }, thing) > 0);
  const now = placeFootprint(home, tidyMove(move));
  return (clear(now) || !clear(home)) && (!onFloor || onFloor(now.x, now.z) || !onFloor(home.x, home.z));
}

/** Where a dragged piece goes next: to the pointer, or along whatever is in the way. Undefined when it has to wait. */
export function slideMove(plan: Plan, home: Footprint, from: Move, to: Move): Move | undefined {
  return [to, { ...to, dz: from.dz }, { ...to, dx: from.dx }].find((move) => canStand(plan, home, move));
}

/** Where a button or key takes a piece. A wall in the way is stepped over; anything thicker stops it. */
export function stepMove(plan: Plan, home: Footprint, from: Move, to: Move): Move {
  const first = keepInside(home, to, plan.bounds);
  if (canStand(plan, home, first)) return first;
  const far = Math.hypot(to.dx - from.dx, to.dz - from.dz);
  for (let by = 0.01; far > 0 && by <= HOP; by += 0.01) {
    const wish = { dx: to.dx + ((to.dx - from.dx) / far) * by, dz: to.dz + ((to.dz - from.dz) / far) * by, turn: to.turn };
    const next = keepInside(home, wish, plan.bounds);
    // The edge of the room stopped it before the wall ended.
    if (Math.hypot(next.dx - wish.dx, next.dz - wish.dz) > 1e-6) break;
    if (canStand(plan, home, next)) return next;
  }
  return from;
}

const meetInHeight = (a: Footprint, b: Footprint) =>
  (a.high ?? Infinity) > (b.low ?? -Infinity) && (b.high ?? Infinity) > (a.low ?? -Infinity);

/** How far two turned rectangles are into each other, seen from above. 0 when they are apart. */
export function overlapDepth(a: Footprint, b: Footprint): number {
  if (!meetInHeight(a, b)) return 0;
  let least = Infinity;
  for (const turn of [a.angle, a.angle + QUARTER, b.angle, b.angle + QUARTER]) {
    const ux = Math.cos(turn), uz = -Math.sin(turn);
    const half = (f: Footprint) => f.hx * Math.abs(Math.cos(f.angle - turn)) + f.hz * Math.abs(Math.sin(f.angle - turn));
    const depth = half(a) + half(b) - Math.abs((a.x - b.x) * ux + (a.z - b.z) * uz);
    if (depth <= 0) return 0;
    least = Math.min(least, depth);
  }
  return least;
}

const nested = (a: Footprint, b: Footprint) => overlapDepth(a, b) >= NESTED;

function offFloor(piece: Footprint, onFloor: (x: number, z: number) => boolean): number {
  const inner = { ...piece, hx: Math.max(0, piece.hx - TOUCH), hz: Math.max(0, piece.hz - TOUCH) };
  return [{ x: piece.x, z: piece.z }, ...footprintCorners(inner)].filter((p) => !onFloor(p.x, p.z)).length;
}

/**
 * Everything a layout puts in the way of something else. Overlaps already in the model never
 * count, so an untouched room has no problems. With `only`, just the problems of that piece.
 */
export function findProblems(plan: Plan, layout: Layout, only?: string): Problem[] {
  const out: Problem[] = [];
  const placed = plan.pieces.map((piece) => placeFootprint(piece, moveOf(layout, piece.id)));
  plan.pieces.forEach((home, i) => {
    const now = placed[i];
    for (let j = i + 1; j < placed.length; j++) {
      if (only !== undefined && only !== home.id && only !== placed[j].id) continue;
      const depth = overlapDepth(now, placed[j]);
      if (depth <= TOUCH) continue;
      const before = overlapDepth(home, plan.pieces[j]);
      if (before >= NESTED || depth <= before + TOUCH) continue;
      out.push(only === placed[j].id ? { id: only, kind: 'piece', other: home.id } : { id: home.id, kind: 'piece', other: placed[j].id });
    }
    if ((only !== undefined && only !== home.id) || isHome(moveOf(layout, home.id))) return;
    const before = plan.fixed.map((thing) => overlapDepth(home, thing));
    const slack = Math.min(WALL_SLACK, Math.max(0, ...before));
    plan.fixed.forEach((thing, k) => {
      if (overlapDepth(now, thing) > Math.max(before[k], slack) + TOUCH) out.push({ id: home.id, kind: 'fixed', other: thing.id });
    });
    if (plan.onFloor && offFloor(now, plan.onFloor) > offFloor(home, plan.onFloor)) out.push({ id: home.id, kind: 'outside' });
  });
  return out;
}

const isSquare = (angle: number) => Math.abs(angle - Math.round(angle / QUARTER) * QUARTER) < 1e-3;

/**
 * Tidy a move: nearly square turns become square, and sides that nearly meet a wall or
 * another piece meet it. Close to where the piece started, it goes back exactly.
 */
export function snapMove(plan: Plan, layout: Layout, id: string, move: Move, within = SNAP): Move {
  const home = plan.pieces.find((piece) => piece.id === id);
  if (!home) return move;
  let turn = tidyTurn(move.turn);
  if (Math.abs(turn) < SNAP_TURN) turn = 0;
  else {
    const square = Math.round((home.angle + turn) / QUARTER) * QUARTER;
    if (Math.abs(home.angle + turn - square) < SNAP_TURN) turn = tidyTurn(square - home.angle);
  }
  if (turn === 0 && Math.hypot(move.dx, move.dz) < within / 2) return HOME;

  const now = placeFootprint(home, { ...move, turn });
  if (isSquare(now.angle)) {
    const half = reach(now);
    const others = plan.pieces
      .filter((piece) => piece.id !== id && !nested(home, piece))
      .map((piece) => placeFootprint(piece, moveOf(layout, piece.id)))
      .concat(plan.fixed)
      .filter((other) => isSquare(other.angle) && meetInHeight(now, other))
      .map((other) => ({ at: other, half: reach(other) }));
    for (const [axis, cross, min, max] of [['x', 'z', plan.bounds.minX, plan.bounds.maxX], ['z', 'x', plan.bounds.minZ, plan.bounds.maxZ]] as const) {
      const spots = [min + half[axis], max - half[axis]];
      for (const other of others) {
        if (Math.abs(other.at[cross] - now[cross]) >= other.half[cross] + half[cross]) continue;
        const gap = other.half[axis] + half[axis];
        spots.push(other.at[axis] - gap, other.at[axis] + gap);
      }
      let best = within, to = now[axis];
      for (const spot of spots) {
        const distance = Math.abs(spot - now[axis]);
        if (distance < best) { best = distance; to = spot; }
      }
      now[axis] = to;
    }
  }
  return keepInside(home, { dx: now.x - home.x, dz: now.z - home.z, turn }, plan.bounds);
}

/** Cover the marked cells of a floor grid with as few upright rectangles as is easy. For walls merged into one mesh. */
export function boxesFromCells({ nx, nz, x0, z0, cell }: { nx: number; nz: number; x0: number; z0: number; cell: number }, on: (cell: number) => boolean, name = 'fixed'): Footprint[] {
  const used = new Uint8Array(nx * nz), out: Footprint[] = [];
  const free = (c: number) => !used[c] && on(c);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (!free(j * nx + i)) continue;
    let w = 1, d = 1;
    while (i + w < nx && free(j * nx + i + w)) w++;
    const rowFree = (row: number) => { for (let a = i; a < i + w; a++) if (!free(row * nx + a)) return false; return true; };
    while (j + d < nz && rowFree(j + d)) d++;
    for (let b = j; b < j + d; b++) used.fill(1, b * nx + i, b * nx + i + w);
    out.push({ id: `${name}-${out.length + 1}`, x: x0 + (i + w / 2) * cell, z: z0 + (j + d / 2) * cell, hx: (w * cell) / 2, hz: (d * cell) / 2, angle: 0 });
  }
  return out;
}

// Undo.
export interface History { past: Layout[]; present: Layout }
const STEPS = 50;

export function recordStep(history: History, next: Layout): History {
  if (sameLayout(history.present, next)) return history;
  return { past: [...history.past, history.present].slice(-STEPS), present: next };
}
export function undoStep(history: History): History {
  if (!history.past.length) return history;
  return { past: history.past.slice(0, -1), present: history.past[history.past.length - 1] };
}

// Links. The finish studio owns the part after "?" and reads every key there as a surface, so a
// layout is written without "." and can never look like a colour or a finish:
//   arrange=Piece_Bed_1~120~-35~90!Piece_Desk_1~0~40~0      id ~ cm ~ cm ~ degrees
export const LAYOUT_KEY = 'arrange';
const MAX_TEXT = 8000, MAX_PIECES = 100, MAX_ID = 80, MAX_SHIFT = 20;

const writeId = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, (c) => `$${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
function readId(text: string): string | undefined {
  if (!/^(?:[A-Za-z0-9_-]|\$[0-9a-f]{4})+$/.test(text)) return undefined;
  const id = text.replace(/\$([0-9a-f]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return id.length <= MAX_ID && id !== '__proto__' ? id : undefined;
}

export function encodeLayout(layout: Layout): string {
  return Object.keys(layout).sort().flatMap((id) => {
    const { dx, dz, turn } = tidyMove(layout[id]);
    return isHome({ dx, dz, turn }) ? [] : [[writeId(id), Math.round(dx * 100), Math.round(dz * 100), Math.round((turn * 180) / Math.PI)].join('~')];
  }).join('!');
}

/** Strict: anything malformed is left out, never thrown. Check ids against the room with `fitLayout`. */
export function decodeLayout(text: unknown): Layout {
  let layout: Layout = {};
  if (typeof text !== 'string' || text.length > MAX_TEXT) return layout;
  for (const part of text.split('!').slice(0, MAX_PIECES)) {
    const [name, ...numbers] = part.split('~');
    const id = readId(name);
    if (!id || numbers.length !== 3 || !numbers.every((n) => /^-?\d{1,4}$/.test(n))) continue;
    const [x, z, degrees] = numbers.map(Number);
    if (Math.abs(x) > MAX_SHIFT * 100 || Math.abs(z) > MAX_SHIFT * 100 || Math.abs(degrees) > 360) continue;
    layout = withMove(layout, id, tidyMove({ dx: x / 100, dz: z / 100, turn: (degrees * Math.PI) / 180 }));
  }
  return layout;
}

/** Drop pieces this room does not have or that would be buried in a wall, and bring the rest inside it. */
export function fitLayout(layout: Layout, plan: Pick<Plan, 'pieces' | 'bounds'> & Partial<Plan>): Layout {
  let next: Layout = {};
  for (const piece of plan.pieces) {
    const move = tidyMove(keepInside(piece, moveOf(layout, piece.id), plan.bounds));
    if (canStand(plan, piece, move)) next = withMove(next, piece.id, move);
  }
  return next;
}

/** The layout a link carries, or undefined if it carries none. */
export function layoutFromHash(hash: string): Layout | undefined {
  const at = hash.indexOf('?');
  const text = at < 0 ? null : new URLSearchParams(hash.slice(at + 1)).get(LAYOUT_KEY);
  const layout = decodeLayout(text);
  return Object.keys(layout).length ? layout : undefined;
}

/** The same link with this layout in it. Finishes and anything else after "?" are kept as they are. */
export function hashWithLayout(hash: string, layout: Layout): string {
  const at = hash.indexOf('?');
  const path = at < 0 ? hash : hash.slice(0, at);
  const parts = at < 0 ? [] : hash.slice(at + 1).split('&').filter((part) => part && part.split('=')[0] !== LAYOUT_KEY);
  const text = encodeLayout(layout);
  if (text) parts.push(`${LAYOUT_KEY}=${text}`);
  return parts.length ? `${path}?${parts.join('&')}` : path;
}
