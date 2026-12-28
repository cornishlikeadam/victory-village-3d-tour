// Works out whether a piece fits, from the room model's triangles alone. No names
// of furniture are needed, so merged models work as well as itemised ones.
//
// The room becomes a stack of 5 cm boxes. Each box remembers what touched it (wall,
// door, anything else). A piece is a turned rectangle with a height, checked against
// the boxes it would fill. A second, flat map says where a person can stand.
//
// Pure module: no three.js, no DOM. Metres, y up.

export interface RoomMesh {
  /** Node and material name. Only "wall", "window", "door", "ceiling" and the backdrop are looked for. */
  name: string;
  /** World positions, x y z. */
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
}
export interface Spot { x: number; z: number }
export interface Piece extends Spot { w: number; d: number; h: number; /** Radians about y. */ yaw: number }
export type Reason = 'outside' | 'wall' | 'door' | 'thing' | 'tall' | 'entry' | 'walk';
export interface Verdict {
  fits: boolean;
  reason?: Reason;
  /** tall: free height at this spot. walk: floor area cut off, square metres. */
  amount?: number;
}
export interface RoomGrid {
  cell: number;
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  ny: number;
  floorY: number;
  /** Height of a modelled ceiling, if there is one. The room files are cut open, so usually null. */
  ceiling: number | null;
  /** What is in each box, column by column from the floor up. */
  boxes: Uint8Array;
  floor: Uint8Array;
  /** Where the middle of a person can be, and which of those can be walked to from the front door. */
  stand: Uint8Array;
  reach: Uint8Array;
  /** Where the walk starts, just inside the front door. Null when no door could be found. */
  entry: Spot | null;
}

export const WALL = 1, THING = 2, DOOR = 4, INSIDE = 8;
const CELL = 0.05;
/** Rugs, thresholds and floor finishes are thinner than this. */
const RUG = 0.04;
/** A person is about 0.55 m wide; the boxes already round obstacles outward by about half a box. */
const PERSON = 0.25;
const STEP_OVER = 0.1, HEAD = 1.7;
/** Lower than this, whatever is in the way is simply in the way: nobody means to slide a piece under it. */
const UNDER = 0.5;
/** Floor cut off that is worth failing a piece for, square metres. */
const CUT_OFF = 0.5;

type Point = [number, number, number];

/** Keep the part of a polygon on one side of a plane across an axis. */
function clip(poly: Point[], axis: number, at: number, keepAbove: boolean): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = keepAbove ? a[axis] - at : at - a[axis], db = keepAbove ? b[axis] - at : at - b[axis];
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return out;
}

/** Call back once per grid column a triangle passes over, with its lowest and highest point there. */
function eachColumn(tri: Point[], x0: number, z0: number, nx: number, nz: number, cell: number, visit: (column: number, low: number, high: number) => void) {
  const span = (axis: number, from: number, count: number) => {
    const low = (Math.min(tri[0][axis], tri[1][axis], tri[2][axis]) - from) / cell;
    const high = (Math.max(tri[0][axis], tri[1][axis], tri[2][axis]) - from) / cell;
    const first = Math.floor(low + 1e-4);
    // A face lying exactly on a line between two cells belongs to one of them, not both.
    return [Math.max(0, first), Math.min(count - 1, Math.max(first, Math.ceil(high - 1e-4) - 1))];
  };
  const [i0, i1] = span(0, x0, nx), [j0, j1] = span(2, z0, nz);
  for (let i = i0; i <= i1; i++) {
    const strip = i0 === i1 ? tri : clip(clip(tri, 0, x0 + i * cell - 1e-6, true), 0, x0 + (i + 1) * cell + 1e-6, false);
    if (!strip.length) continue;
    for (let j = j0; j <= j1; j++) {
      const part = j0 === j1 ? strip : clip(clip(strip, 2, z0 + j * cell - 1e-6, true), 2, z0 + (j + 1) * cell + 1e-6, false);
      if (!part.length) continue;
      let low = Infinity, high = -Infinity;
      for (const p of part) { if (p[1] < low) low = p[1]; if (p[1] > high) high = p[1]; }
      visit(j * nx + i, low, high);
    }
  }
}

function eachTriangle(mesh: RoomMesh, visit: (tri: Point[]) => void) {
  const { positions: p, indices } = mesh;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    visit([0, 1, 2].map((k) => { const v = indices[i + k] * 3; return [p[v], p[v + 1], p[v + 2]] as Point; }));
  }
}
/** Area seen from above, and whether the triangle lies flat. */
function flat([a, b, c]: Point[]) {
  const area = Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2;
  return { area, level: Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1]) < 0.01 };
}

function disc(radius: number, cell: number): Point[] {
  const n = Math.ceil(radius / cell), out: Point[] = [];
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (Math.hypot(i, j) * cell <= radius + 1e-9) out.push([i, 0, j]);
  return out;
}

/** Cells joined edge to edge from the starting cells, through cells `open` allows. */
function flood(nx: number, nz: number, from: number[], open: (c: number) => boolean): Uint8Array {
  const seen = new Uint8Array(nx * nz);
  const stack = from.filter(open);
  for (const c of stack) seen[c] = 1;
  while (stack.length) {
    const c = stack.pop()!;
    const i = c % nx;
    const go = (n: number) => { if (!seen[n] && open(n)) { seen[n] = 1; stack.push(n); } };
    if (i > 0) go(c - 1);
    if (i < nx - 1) go(c + 1);
    if (c >= nx) go(c - nx);
    if (c < nx * (nz - 1)) go(c + nx);
  }
  return seen;
}

/** Groups of joined cells. */
function groups(nx: number, nz: number, on: (c: number) => boolean): number[][] {
  const seen = new Uint8Array(nx * nz), out: number[][] = [];
  for (let c = 0; c < seen.length; c++) {
    if (seen[c] || !on(c)) continue;
    const part = flood(nx, nz, [c], on), cells: number[] = [];
    for (let k = c; k < part.length; k++) if (part[k]) { seen[k] = 1; cells.push(k); }
    out.push(cells);
  }
  return out;
}

const nearest = (grid: Pick<RoomGrid, 'nx' | 'nz' | 'x0' | 'z0' | 'cell'>, on: ArrayLike<number>, to: Spot, within: number) => {
  let best = -1, distance = within;
  const reach = Math.ceil(within / grid.cell), i0 = Math.floor((to.x - grid.x0) / grid.cell), j0 = Math.floor((to.z - grid.z0) / grid.cell);
  for (let j = Math.max(0, j0 - reach); j <= Math.min(grid.nz - 1, j0 + reach); j++) {
    for (let i = Math.max(0, i0 - reach); i <= Math.min(grid.nx - 1, i0 + reach); i++) {
      const c = j * grid.nx + i;
      if (!on[c]) continue;
      const d = Math.hypot(grid.x0 + (i + 0.5) * grid.cell - to.x, grid.z0 + (j + 0.5) * grid.cell - to.z);
      if (d < distance) { distance = d; best = c; }
    }
  }
  return { cell: best, distance };
};

const middle = (grid: Pick<RoomGrid, 'nx' | 'x0' | 'z0' | 'cell'>, c: number): Spot => ({ x: grid.x0 + ((c % grid.nx) + 0.5) * grid.cell, z: grid.z0 + (Math.floor(c / grid.nx) + 0.5) * grid.cell });

export function buildGrid(all: RoomMesh[], door: Spot | null = null, cell = CELL): RoomGrid | null {
  const meshes = all.filter((m) => !/backdrop|ground_plane/i.test(m.name));

  // The floor is the lowest of the widest level surfaces; a ceiling is another one well above it.
  const levels = new Map<number, { area: number; sum: number }>();
  for (const mesh of meshes) eachTriangle(mesh, (tri) => {
    const { area, level } = flat(tri);
    if (!level || !area) return;
    const key = Math.round(tri[0][1] * 50), at = levels.get(key) ?? { area: 0, sum: 0 };
    at.area += area; at.sum += area * tri[0][1];
    levels.set(key, at);
  });
  const most = Math.max(0, ...[...levels.values()].map((l) => l.area));
  if (!most) return null;
  const wide = [...levels.values()].filter((l) => l.area > most * 0.5).map((l) => l.sum / l.area).sort((a, b) => a - b);
  const floorY = wide.filter((y) => y < wide[0] + 0.15).pop()!;
  const above = wide.filter((y) => y > floorY + 2);
  const ceiling = above.length ? above[0] - floorY : null;

  // The grid covers the floor and its walls. Anything astray outside that is not part of the room.
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, top = 0;
  for (const mesh of meshes) eachTriangle(mesh, (tri) => {
    if (!flat(tri).level || Math.abs(tri[0][1] - floorY) > 0.06) return;
    for (const p of tri) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2]); }
  });
  const edge = 0.35;
  const x0 = minX - edge, z0 = minZ - edge;
  const nx = Math.ceil((maxX - minX + edge * 2) / cell), nz = Math.ceil((maxZ - minZ + edge * 2) / cell);
  for (const mesh of meshes) for (let i = 1; i < mesh.positions.length; i += 3) top = Math.max(top, mesh.positions[i] - floorY);
  top = Math.min(top, 3);
  const ny = Math.ceil(top / cell) + 1;
  if (!Number.isFinite(nx * nz * ny) || nx <= 0 || nz <= 0 || nx * nz * ny > 3_000_000) return null;
  const boxes = new Uint8Array(nx * nz * ny), floor = new Uint8Array(nx * nz);

  for (const mesh of meshes) {
    if (/ceiling|roof/i.test(mesh.name)) continue;
    const kind = /door/i.test(mesh.name) && !/wardrobe|cabinet|seam/i.test(mesh.name) ? DOOR : /wall|window/i.test(mesh.name) && !/microwave/i.test(mesh.name) ? WALL : THING;
    eachTriangle(mesh, (tri) => {
      const level = flat(tri).level, y = tri[0][1] - floorY;
      if (level && Math.abs(y) < 0.06) eachColumn(tri, x0, z0, nx, nz, cell, (c) => { floor[c] = 1; });
      if (level && ceiling !== null && y > ceiling - 0.05) return;
      if (Math.max(tri[0][1], tri[1][1], tri[2][1]) - floorY <= RUG) return;
      eachColumn(tri, x0, z0, nx, nz, cell, (c, low, high) => {
        if (high - floorY <= RUG) return;
        const from = Math.max(0, Math.floor((low - floorY) / cell + 1e-3));
        const to = Math.min(ny - 1, Math.max(from, Math.ceil((high - floorY) / cell - 1e-3) - 1));
        for (let k = from; k <= to; k++) boxes[c * ny + k] |= kind;
      });
    });
  }
  fillSolids(boxes, nx, nz, ny);

  const grid: RoomGrid = { cell, x0, z0, nx, nz, ny, floorY, ceiling, boxes, floor, stand: new Uint8Array(nx * nz), reach: new Uint8Array(nx * nz), entry: null };
  const blocked = walkBlocks(grid);
  grid.stand = standing(grid, blocked);
  const way = door ?? opening(grid);
  const start = way ? nearest(grid, grid.stand, way, 1.5) : null;
  if (start && start.cell >= 0) {
    grid.entry = middle(grid, start.cell);
    grid.reach = flood(nx, nz, [start.cell], (c) => grid.stand[c] === 1);
  }
  return grid;
}

/** The files only hold surfaces. Air let in from above cannot get inside a closed cupboard, so whatever stays dry is solid. */
function fillSolids(boxes: Uint8Array, nx: number, nz: number, ny: number) {
  const air = new Uint8Array(boxes.length), stack: number[] = [];
  const row = nx * ny;
  const push = (b: number) => { if (!air[b] && !boxes[b]) { air[b] = 1; stack.push(b); } };
  for (let c = 0; c < nx * nz; c++) {
    push(c * ny + ny - 1);
    const i = c % nx;
    if (i === 0 || i === nx - 1 || c < nx || c >= nx * (nz - 1)) for (let k = 0; k < ny; k++) push(c * ny + k);
  }
  while (stack.length) {
    const b = stack.pop()!, k = b % ny, c = (b - k) / ny, i = c % nx;
    if (k > 0) push(b - 1);
    if (k < ny - 1) push(b + 1);
    if (i > 0) push(b - ny);
    if (i < nx - 1) push(b + ny);
    if (c >= nx) push(b - row);
    if (c < nx * (nz - 1)) push(b + row);
  }
  for (let b = 0; b < boxes.length; b++) if (!boxes[b] && !air[b]) boxes[b] = INSIDE;
}

/** Columns a person cannot walk through. Door leaves swing, so whichever way they were modelled they do not count. */
function walkBlocks({ boxes, floor, nx, nz, ny, cell }: RoomGrid): Uint8Array {
  const out = new Uint8Array(nx * nz), doors = new Uint8Array(nx * nz), walls = new Uint8Array(nx * nz);
  const from = Math.round(STEP_OVER / cell), to = Math.min(ny - 1, Math.round(HEAD / cell) - 1);
  for (let c = 0; c < out.length; c++) {
    for (let k = from; k <= to; k++) {
      const what = boxes[c * ny + k];
      if (what & (WALL | THING)) out[c] = 1;
      if (what & WALL) walls[c] = 1;
      if (what & DOOR) doors[c] = 1;
      // The core of a door leaf is still door; the core of anything else is solid.
      if (what === INSIDE && !doors[c]) out[c] = 1;
    }
  }
  const beside = (c: number, on: Uint8Array) => {
    const i = c % nx, j = Math.floor(c / nx);
    for (let b = Math.max(0, j - 2); b <= Math.min(nz - 1, j + 2); b++) for (let a = Math.max(0, i - 2); a <= Math.min(nx - 1, i + 2); a++) if (on[b * nx + a]) return true;
    return false;
  };
  // A door handle can be a separate speck in a merged model. It moves with its door.
  for (const part of groups(nx, nz, (c) => out[c] === 1)) {
    if (part.length * cell * cell < 0.05 && part.some((c) => beside(c, doors)) && !part.some((c) => walls[c])) for (const c of part) out[c] = 0;
  }
  // Floor pieces can stop a little short of each other in a doorway.
  for (let c = 0; c < out.length; c++) if (!floor[c] && !beside(c, floor)) out[c] = 1;
  return out;
}

function standing({ nx, nz, cell }: RoomGrid, blocked: Uint8Array): Uint8Array {
  const out = new Uint8Array(nx * nz).fill(1), round = disc(PERSON, cell);
  for (let c = 0; c < blocked.length; c++) {
    if (!blocked[c]) continue;
    const i = c % nx, j = Math.floor(c / nx);
    const inner = i > 0 && i < nx - 1 && j > 0 && j < nz - 1 && blocked[c - 1] && blocked[c + 1] && blocked[c - nx] && blocked[c + nx];
    if (inner) { out[c] = 0; continue; }
    for (const [a, , b] of round) if (i + a >= 0 && i + a < nx && j + b >= 0 && j + b < nz) out[(j + b) * nx + i + a] = 0;
  }
  return out;
}

/** Some files have no named front door. It is then the widest gap in the outside wall. */
function opening(grid: RoomGrid): Spot | null {
  const { nx, nz, ny, cell, boxes, floor } = grid;
  const wall = new Uint8Array(nx * nz);
  for (let c = 0; c < wall.length; c++) for (let k = Math.round(STEP_OVER / cell); k < ny; k++) if (boxes[c * ny + k] & WALL) { wall[c] = 1; break; }
  const edge: number[] = [];
  for (let c = 0; c < wall.length; c++) { const i = c % nx; if (i === 0 || i === nx - 1 || c < nx || c >= nx * (nz - 1)) edge.push(c); }
  const outside = flood(nx, nz, edge, (c) => !wall[c] && !floor[c]);
  const touching = (c: number) => floor[c] === 1 && !wall[c] && (outside[c - 1] || outside[c + 1] || outside[c - nx] || outside[c + nx]) === 1;
  const gaps = groups(nx, nz, touching).filter((g) => g.length * cell > 0.5).sort((a, b) => b.length - a.length);
  return gaps.length ? middle(grid, gaps[0][Math.floor(gaps[0].length / 2)]) : null;
}

/** Distance from a point to the piece's outline, seen from above; 0 or less is inside it. */
function reachOf(piece: Piece) {
  const cos = Math.cos(piece.yaw), sin = Math.sin(piece.yaw);
  return (x: number, z: number) => {
    const dx = x - piece.x, dz = z - piece.z;
    const a = Math.abs(dx * cos - dz * sin) - piece.w / 2, b = Math.abs(dx * sin + dz * cos) - piece.d / 2;
    return Math.max(a, b) <= 0 ? Math.max(a, b) : Math.hypot(Math.max(a, 0), Math.max(b, 0));
  };
}
function under(grid: RoomGrid, piece: Piece, grow: number, visit: (c: number, distance: number) => void) {
  const { cell, nx, nz, x0, z0 } = grid, away = reachOf(piece), r = Math.hypot(piece.w, piece.d) / 2 + grow;
  const i0 = Math.max(0, Math.floor((piece.x - r - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((piece.x + r - x0) / cell));
  const j0 = Math.max(0, Math.floor((piece.z - r - z0) / cell)), j1 = Math.min(nz - 1, Math.floor((piece.z + r - z0) / cell));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const distance = away(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell);
    if (distance <= grow) visit(j * nx + i, distance);
  }
}

/** Boxes from the floor up that a piece of this height would fill. Touching is allowed, to within half a box. */
const filled = (grid: RoomGrid, h: number) => Math.min(grid.ny, Math.max(1, Math.ceil(h / grid.cell - 1 - 1e-6)));

/** Is anything in the way of the piece itself? */
function collide(grid: RoomGrid, piece: Piece): Verdict {
  const { boxes, floor, ny, cell } = grid;
  if (grid.ceiling !== null && piece.h > grid.ceiling) return { fits: false, reason: 'tall', amount: grid.ceiling };
  const levels = filled(grid, piece.h);
  let cells = 0, off = 0, what = 0, lowest = Infinity;
  under(grid, piece, -cell / 2 + 1e-6, (c) => {
    cells++;
    let hit = false;
    for (let k = 0; k < levels; k++) {
      const box = boxes[c * ny + k];
      if (!box) continue;
      hit = true; what |= box;
      if (k < lowest) lowest = k;
    }
    if (!hit && !floor[c]) off++;
  });
  if (!cells) {
    // Something thinner than a box, or dragged clear of the room.
    const i = Math.floor((piece.x - grid.x0) / cell), j = Math.floor((piece.z - grid.z0) / cell);
    if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz || !floor[j * grid.nx + i]) return { fits: false, reason: 'outside' };
    for (let k = 0; k < levels; k++) if (boxes[(j * grid.nx + i) * ny + k]) { what |= boxes[(j * grid.nx + i) * ny + k]; lowest = Math.min(lowest, k); }
  }
  if (what) {
    if (lowest * cell >= UNDER) return { fits: false, reason: 'tall', amount: lowest * cell };
    return { fits: false, reason: what & WALL ? 'wall' : what & (THING | INSIDE) && !(what & DOOR && !(what & THING)) ? 'thing' : 'door' };
  }
  return off > cells * 0.02 ? { fits: false, reason: 'outside' } : { fits: true };
}

/** Can a person still get everywhere they could before? */
function walk(grid: RoomGrid, piece: Piece): Verdict {
  if (!grid.entry || piece.h <= STEP_OVER) return { fits: true };
  const { nx, nz, cell } = grid;
  const open = grid.reach.slice();
  under(grid, piece, PERSON, (c) => { open[c] = 0; });
  const start = nearest(grid, open, grid.entry, 0.45);
  if (start.cell < 0) return { fits: false, reason: 'entry' };
  const still = flood(nx, nz, [start.cell], (c) => open[c] === 1);
  let lost = 0;
  const round = disc(PERSON + cell / 2, cell);
  for (const part of groups(nx, nz, (c) => open[c] === 1 && !still[c])) {
    const swept = new Set<number>();
    for (const c of part) for (const [a, , b] of round) swept.add(c + a + b * nx);
    const area = swept.size * cell * cell;
    if (area >= CUT_OFF) lost += area;
  }
  return lost ? { fits: false, reason: 'walk', amount: lost } : { fits: true };
}

export function checkPiece(grid: RoomGrid, piece: Piece): Verdict {
  const hit = collide(grid, piece);
  return hit.fits ? walk(grid, piece) : hit;
}

/** The clear spot nearest `near` where the piece passes every check, square to the walls. */
export function findSpot(grid: RoomGrid, size: Pick<Piece, 'w' | 'd' | 'h'>, near: Spot): Piece | null {
  const step = grid.cell * 3, found: { piece: Piece; distance: number }[] = [];
  for (const yaw of [0, Math.PI / 2]) {
    for (let z = grid.z0 + step; z < grid.z0 + grid.nz * grid.cell; z += step) for (let x = grid.x0 + step; x < grid.x0 + grid.nx * grid.cell; x += step) {
      const c = Math.floor((z - grid.z0) / grid.cell) * grid.nx + Math.floor((x - grid.x0) / grid.cell);
      if (!grid.floor[c] || grid.boxes[c * grid.ny]) continue;
      // Out of reach is no use to anyone: a sealed shower or the space behind a cupboard.
      if (grid.entry && nearest(grid, grid.reach, { x, z }, Math.max(size.w, size.d) / 2 + 0.4).cell < 0) continue;
      found.push({ piece: { ...size, x, z, yaw }, distance: Math.hypot(x - near.x, z - near.z) + (yaw ? 0.05 : 0) });
    }
  }
  found.sort((a, b) => a.distance - b.distance);
  for (const { piece } of found) if (collide(grid, piece).fits && walk(grid, piece).fits) return piece;
  return null;
}

/** The middle of the floor people can walk on: a sensible place to put something down. */
export function openMiddle(grid: RoomGrid): Spot {
  const on = grid.entry ? grid.reach : grid.floor;
  let x = 0, z = 0, n = 0;
  for (let c = 0; c < on.length; c++) if (on[c]) { const m = middle(grid, c); x += m.x; z += m.z; n++; }
  return n ? { x: x / n, z: z / n } : { x: grid.x0 + (grid.nx * grid.cell) / 2, z: grid.z0 + (grid.nz * grid.cell) / 2 };
}

/** Floor a person can cover on foot from the front door, square metres. */
export function walkableArea(grid: RoomGrid): number {
  const swept = new Set<number>(), round = disc(PERSON + grid.cell / 2, grid.cell);
  for (let c = 0; c < grid.reach.length; c++) if (grid.reach[c]) for (const [a, , b] of round) swept.add(c + a + b * grid.nx);
  return swept.size * grid.cell * grid.cell;
}
