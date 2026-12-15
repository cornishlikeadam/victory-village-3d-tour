// X/Z occupancy sampled from the scan. Walls occlude labels. Wall and obstacle
// cells both block walking. Unobserved regions outside the scan are obstacles.
export type FloorPoint = [number, number];
export interface ScanNavigation {
  origin: FloorPoint;
  cellSize: number;
  rows: string[];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const distance = (a: FloorPoint, b: FloorPoint) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const cellAt = (grid: ScanNavigation, x: number, z: number): FloorPoint =>
  [Math.floor((x - grid.origin[0]) / grid.cellSize), Math.floor((z - grid.origin[1]) / grid.cellSize)];

export function scanCell(grid: ScanNavigation, x: number, z: number): string {
  const [i, j] = cellAt(grid, x, z);
  return grid.rows[j]?.[i] ?? '#';
}

function crosses(grid: ScanNavigation, from: FloorPoint, to: FloorPoint, blocked: (s: string) => boolean, trimEnd = 0): boolean {
  const length = distance(from, to);
  const steps = Math.max(1, Math.ceil(length / (grid.cellSize * 0.25)));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (length * (1 - t) < trimEnd) break;
    if (blocked(scanCell(grid, lerp(from[0], to[0], t), lerp(from[1], to[1], t)))) return true;
  }
  return false;
}

export const walkSegmentIsClear = (grid: ScanNavigation, from: FloorPoint, to: FloorPoint) =>
  !crosses(grid, from, to, (value) => value !== '.');
export const labelOccluded = (grid: ScanNavigation, from: FloorPoint, to: FloorPoint) =>
  crosses(grid, from, to, (value) => value !== '.', 0.32);

export function walkPath(grid: ScanNavigation, from: FloorPoint, to: FloorPoint): FloorPoint[] | null {
  if (walkSegmentIsClear(grid, from, to)) return [from, to];
  const width = grid.rows[0].length;
  const [sx, sz] = cellAt(grid, ...from);
  const [tx, tz] = cellAt(grid, ...to);
  if (scanCell(grid, ...from) !== '.' || scanCell(grid, ...to) !== '.') return null;

  const start = sz * width + sx;
  const goal = tz * width + tx;
  const parent = new Int16Array(width * grid.rows.length).fill(-1);
  parent[start] = start;
  const queue = [start];

  for (let head = 0; head < queue.length && parent[goal] === -1; head++) {
    const id = queue[head];
    const x = id % width;
    const z = Math.floor(id / width);
    for (const [i, j] of [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) {
      const next = j * width + i;
      if (grid.rows[j]?.[i] !== '.' || parent[next] !== -1) continue;
      parent[next] = id;
      queue.push(next);
    }
  }
  if (parent[goal] === -1) return null;

  const points: FloorPoint[] = [to];
  for (let cell = goal; cell !== start; cell = parent[cell]) {
    points.push([
      grid.origin[0] + (cell % width + 0.5) * grid.cellSize,
      grid.origin[1] + (Math.floor(cell / width) + 0.5) * grid.cellSize,
    ]);
  }
  points.push(from);
  points.reverse();

  // Remove grid stair-steps only where the straight segment stays in clear cells.
  const path = [from];
  for (let i = 0; i < points.length - 1;) {
    let next = points.length - 1;
    while (next > i + 1 && !walkSegmentIsClear(grid, points[i], points[next])) next--;
    if (!walkSegmentIsClear(grid, points[i], points[next])) return null;
    path.push(points[next]);
    i = next;
  }
  return path;
}

export function pathSampler(path: FloorPoint[]): (t: number) => FloorPoint {
  const lengths = path.slice(1).map((p, i) => distance(path[i], p));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  return (t) => {
    let remaining = total * t;
    for (const [i, length] of lengths.entries()) {
      if (remaining <= length && length > 0) {
        return [lerp(path[i][0], path[i + 1][0], remaining / length), lerp(path[i][1], path[i + 1][1], remaining / length)];
      }
      remaining -= length;
    }
    return path[path.length - 1];
  };
}
