// Furniture and street pieces for the shared areas, described as plain boxes,
// cylinders and balls. No three.js here: commonScenery.ts draws them, commons.ts
// uses their footprints so a visitor cannot walk through a sofa.

/** 0 = box, 1 = upright cylinder, 2 = ball. `glow` parts give off light. */
export type Shape = 0 | 1 | 2;
export interface Part { shape: Shape; x: number; y: number; z: number; w: number; h: number; d: number; yaw: number; color: string; glow?: boolean }
export interface Piece {
  kind: string;
  x: number;
  z: number;
  /** Radians, 0 faces +z. */
  yaw: number;
  /** Across and front to back, metres. */
  w: number;
  d: number;
  /** Stops a walker. */
  solid: boolean;
  color?: string;
}

type Local = [Shape, number, number, number, number, number, number, string, boolean?];
const WOOD = '#b98a5c', DARK = '#2c2a2b', STEEL = '#9aa0a6', PALE = '#ece7de', LEAF = '#4f7f4a', LEAF2 = '#649457', FABRIC = '#6f86a8', POT = '#d8d2c6';
const legs = (w: number, d: number, h: number, c = DARK): Local[] => [-1, 1].flatMap((x) => [-1, 1].map((z): Local => [0, (x * (w - 0.1)) / 2, h / 2, (z * (d - 0.1)) / 2, 0.05, h, 0.05, c]));

/** [shape, x, middle height, z, width, height, depth, colour, glows] around the piece's own middle. */
const BUILD: Record<string, (p: Piece) => Local[]> = {
  sofa: ({ w, d, color = FABRIC }) => [[0, 0, 0.24, 0, w, 0.3, d, color], [0, 0, 0.6, -d / 2 + 0.1, w, 0.45, 0.2, color], [0, -w / 2 + 0.09, 0.44, 0, 0.18, 0.4, d, color], [0, w / 2 - 0.09, 0.44, 0, 0.18, 0.4, d, color], [0, 0, 0.43, 0.06, w - 0.4, 0.1, d - 0.3, '#8ea3c2']],
  armchair: ({ w, d, color = '#c98d5e' }) => [[0, 0, 0.24, 0, w, 0.3, d, color], [0, 0, 0.58, -d / 2 + 0.08, w, 0.42, 0.16, color], [0, -w / 2 + 0.06, 0.44, 0.04, 0.12, 0.24, d - 0.1, color], [0, w / 2 - 0.06, 0.44, 0.04, 0.12, 0.24, d - 0.1, color]],
  chair: ({ color = '#d9a441' }) => [[0, 0, 0.44, 0, 0.42, 0.05, 0.42, color], [0, 0, 0.7, -0.2, 0.42, 0.42, 0.04, color], ...legs(0.44, 0.44, 0.42)],
  stool: ({ color = WOOD }) => [[1, 0, 0.62, 0, 0.36, 0.05, 0.36, color], [1, 0, 0.3, 0, 0.06, 0.6, 0.06, DARK], [1, 0, 0.02, 0, 0.36, 0.03, 0.36, DARK]],
  low: ({ w, d }) => [[0, 0, 0.36, 0, w, 0.05, d, WOOD], ...legs(w, d, 0.34)],
  round: ({ w }) => [[1, 0, 0.72, 0, w, 0.04, w, PALE], [1, 0, 0.36, 0, 0.08, 0.7, 0.08, DARK], [1, 0, 0.02, 0, w * 0.6, 0.03, w * 0.6, DARK]],
  table: ({ w, d }) => [[0, 0, 0.73, 0, w, 0.05, d, WOOD], ...legs(w, d, 0.71)],
  oval: ({ w, d }) => [[1, 0, 0.74, 0, w, 0.05, d, '#8a6242'], [0, -w * 0.25, 0.36, 0, 0.12, 0.72, d * 0.4, DARK], [0, w * 0.25, 0.36, 0, 0.12, 0.72, d * 0.4, DARK]],
  counter: ({ w, d }) => [[0, 0, 0.74, 0, w, 0.05, d, WOOD], [0, -w / 2 + 0.03, 0.36, 0, 0.05, 0.72, d, PALE], [0, w / 2 - 0.03, 0.36, 0, 0.05, 0.72, d, PALE]],
  monitor: () => [[0, 0, 1.02, 0, 0.56, 0.34, 0.03, DARK], [0, 0, 1.02, 0.018, 0.52, 0.3, 0.005, '#8fc4ff', true], [0, 0, 0.8, 0, 0.05, 0.12, 0.05, DARK]],
  bench: ({ w, d }) => [[0, 0, 0.44, 0, w, 0.07, d, WOOD], [0, -w / 2 + 0.2, 0.2, 0, 0.08, 0.4, d - 0.06, DARK], [0, w / 2 - 0.2, 0.2, 0, 0.08, 0.4, d - 0.06, DARK]],
  reception: ({ w, d }) => [[0, 0, 0.52, 0, w, 1.04, d, PALE], [0, 0, 1.07, 0, w + 0.1, 0.05, d + 0.1, WOOD], [0, 0, 0.06, d / 2 + 0.005, w, 0.05, 0.01, '#ffd9a0', true]],
  washer: () => [[0, 0, 0.46, 0, 0.66, 0.92, 0.7, '#eef0f1'], [0, 0, 1.4, 0, 0.66, 0.92, 0.7, '#dfe3e6'], [2, 0, 0.5, 0.33, 0.4, 0.4, 0.08, '#4d5a66'], [2, 0, 1.42, 0.33, 0.4, 0.4, 0.08, '#4d5a66'], [0, 0, 0.86, 0.355, 0.5, 0.06, 0.01, '#7fd3ff', true]],
  folding: ({ w, d }) => [[0, 0, 0.88, 0, w, 0.05, d, PALE], ...legs(w, d, 0.86, STEEL)],
  vend: ({ color = '#c8453b' }) => [[0, 0, 0.93, 0, 0.92, 1.86, 0.8, color], [0, -0.1, 1.08, 0.405, 0.6, 1.2, 0.01, '#e8f4ff', true], [0, 0.34, 1.15, 0.405, 0.14, 0.4, 0.01, DARK], [0, -0.1, 0.24, 0.405, 0.6, 0.2, 0.01, DARK]],
  screen: ({ w }) => [[0, 0, 1.55, 0, w, w * 0.57, 0.05, DARK], [0, 0, 1.55, 0.03, w - 0.08, w * 0.57 - 0.08, 0.005, '#86b8f2', true]],
  easel: () => [[0, -0.28, 0.8, 0, 0.04, 1.6, 0.04, WOOD], [0, 0.28, 0.8, 0, 0.04, 1.6, 0.04, WOOD], [0, 0, 1.12, 0.04, 0.72, 0.9, 0.03, '#f8f5ee'], [0, 0, 1.12, 0.06, 0.4, 0.4, 0.01, '#d58ab8'], [0, 0, 0.8, -0.25, 0.04, 1.6, 0.04, WOOD]],
  plant: () => [[1, 0, 0.2, 0, 0.4, 0.4, 0.4, POT], [2, 0, 0.85, 0, 0.62, 0.9, 0.62, LEAF], [2, 0.12, 1.15, 0.05, 0.4, 0.55, 0.4, LEAF2]],
  mat: ({ w, d }) => [[0, 0, 0.03, 0, w, 0.016, d, '#3b3a3c']],
  rug: ({ w, d, color = '#c9bfd6' }) => [[0, 0, 0.03, 0, w, 0.014, d, color]],
  elevator: () => [[0, 0, 1.1, 0, 1.5, 2.2, 0.08, STEEL], [0, 0, 1.06, 0.045, 0.02, 2.1, 0.01, DARK], [0, 0, 2.32, 0.03, 0.34, 0.14, 0.04, '#ffb35c', true], [0, 0.95, 1.1, 0.03, 0.1, 0.2, 0.04, '#ffe2b3', true]],
  // Outside
  tree: ({ w }) => [[1, 0, 1.3, 0, 0.2, 2.6, 0.2, '#6b5440'], [2, 0, 3.7, 0, w, 2.7, w, LEAF], [2, w * 0.24, 4.5, w * 0.1, w * 0.62, 1.9, w * 0.62, LEAF2], [2, -w * 0.26, 4.2, -w * 0.12, w * 0.56, 1.8, w * 0.56, '#5b8a50']],
  lamp: () => [[1, 0, 1.9, 0, 0.1, 3.8, 0.1, DARK], [1, 0, 3.86, 0, 0.42, 0.12, 0.42, DARK], [1, 0, 3.77, 0, 0.34, 0.06, 0.34, '#ffdca6', true]],
  bollard: () => [[1, 0, 0.45, 0, 0.14, 0.9, 0.14, DARK], [1, 0, 0.84, 0, 0.15, 0.08, 0.15, '#ffdca6', true]],
  callbox: () => [[1, 0, 1.4, 0, 0.26, 2.8, 0.26, '#2f62b8'], [1, 0, 2.86, 0, 0.3, 0.16, 0.3, '#6fb1ff', true]],
  planter: ({ w, d }) => [[0, 0, 0.26, 0, w, 0.52, d, POT], [0, 0, 0.66, 0, w - 0.16, 0.36, d - 0.14, LEAF]],
  rack: () => [[0, -0.28, 0.42, 0, 0.05, 0.84, 0.05, STEEL], [0, 0.28, 0.42, 0, 0.05, 0.84, 0.05, STEEL], [0, 0, 0.84, 0, 0.6, 0.05, 0.05, STEEL]],
  bike: ({ color = '#d1495b' }) => [[2, -0.5, 0.33, 0, 0.64, 0.64, 0.04, DARK], [2, 0.5, 0.33, 0, 0.64, 0.64, 0.04, DARK], [0, 0, 0.6, 0, 0.9, 0.05, 0.05, color], [0, -0.3, 0.66, 0, 0.05, 0.5, 0.05, color], [0, 0.4, 0.7, 0, 0.05, 0.6, 0.05, color], [0, -0.3, 0.93, 0, 0.26, 0.05, 0.12, DARK], [0, 0.4, 1, 0, 0.05, 0.05, 0.46, DARK]],
  car: ({ color = '#7b8794' }) => [
    [0, 0, 0.55, 0, 1.78, 0.55, 4.3, color], [0, 0, 1.08, -0.2, 1.56, 0.52, 2.2, '#20262c'], [0, 0, 1.36, -0.2, 1.5, 0.05, 1.9, color],
    ...[-1, 1].flatMap((x) => [-1.35, 1.35].map((z): Local => [2, x * 0.82, 0.32, z, 0.24, 0.64, 0.64, '#17181a'])),
    ...[-1, 1].flatMap((x): Local[] => [[0, x * 0.6, 0.6, 2.16, 0.3, 0.12, 0.02, '#fff3d6'], [0, x * 0.6, 0.62, -2.16, 0.3, 0.1, 0.02, '#b33']]),
  ],
  column: () => [[0, 0, 1.36, 0, 0.5, 2.72, 0.5, '#8d8880'], [0, 0, 0.5, 0, 0.52, 0.5, 0.52, '#d9b44a']],
  striplight: ({ w }) => [[0, 0, 2.68, 0, w, 0.05, 0.16, '#f4efe2', true]],
  person: ({ color = '#6b7f99' }) => [[1, 0, 0.42, 0, 0.3, 0.84, 0.24, '#33363d'], [1, 0, 1.12, 0, 0.42, 0.62, 0.28, color], [2, 0, 1.6, 0, 0.24, 0.29, 0.25, '#b88a6a']],
  fence: ({ w }) => { const n = Math.max(2, Math.round(w / 0.22)); return [[0, 0, 2.1, 0, w, 0.06, 0.05, DARK], [0, 0, 0.12, 0, w, 0.06, 0.05, DARK], ...Array.from({ length: n + 1 }, (_, i): Local => [0, -w / 2 + (w * i) / n, 1.1, 0, 0.025, 2.1, 0.025, DARK])]; },
  /** A string of lights hung across a yard. */
  festoon: ({ w }) => { const n = Math.round(w / 1.1); return Array.from({ length: n + 1 }, (_, i): Local => { const t = i / n; return [2, -w / 2 + w * t, 4.4 - 4.4 * t * (1 - t), 0, 0.13, 0.15, 0.13, '#ffe0a8', true]; }); },
  stairs: ({ w, d }) => { const n = 9; return [0, 1].flatMap((side) => Array.from({ length: n }, (_, i): Local => { const up = side ? n + i + 1 : i + 1; const turn = side ? 1 : -1; return [0, turn * w * 0.25, up * 0.155 - 0.08, -turn * (d * 0.31 - (i / (n - 1)) * d * 0.62), w * 0.46, 0.16, (d * 0.66) / n, '#a9a49b']; })); },
};
export const PIECE_KINDS = Object.keys(BUILD);

export function partsOf(piece: Piece): Part[] {
  const [cos, sin] = [Math.cos(piece.yaw), Math.sin(piece.yaw)];
  return (BUILD[piece.kind]?.(piece) ?? []).map(([shape, x, y, z, w, h, d, color, glow]) => ({
    shape, x: piece.x + x * cos + z * sin, y, z: piece.z - x * sin + z * cos, w, h, d, yaw: piece.yaw, color, ...(glow ? { glow } : {}),
  }));
}

export const piece = (kind: string, x: number, z: number, yaw = 0, w = 0.5, d = 0.5, solid = true, color?: string): Piece => ({ kind, x, z, yaw, w, d, solid, ...(color ? { color } : {}) });
/** An offset turned with its group. */
const near = (ox: number, oz: number, yaw: number, dx: number, dz: number): [number, number] => [ox + dx * Math.cos(yaw) + dz * Math.sin(yaw), oz - dx * Math.sin(yaw) + dz * Math.cos(yaw)];
const CHAIRS = ['#d9a441', '#6fa8a3', '#c97a6d', '#7c8fc4'];

/** A named group from the plan table, as pieces. Position in metres, `yaw` in radians. */
export function expandSet(group: string, x: number, z: number, yaw = 0, count = 1): Piece[] {
  const row = (n: number, gap: number, make: (px: number, pz: number, i: number) => Piece[]) => Array.from({ length: n }, (_, i) => make(...near(x, z, yaw, (i - (n - 1) / 2) * gap, 0), i)).flat();
  switch (group) {
    case 'round':
      return [piece('round', x, z, 0, 0.8, 0.8), ...Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2 + Math.PI / 4;
        return piece('armchair', x + Math.sin(a) * 1.02, z + Math.cos(a) * 1.02, a + Math.PI, 0.66, 0.64, true, CHAIRS[i & 3]);
      })];
    case 'sofaset':
      return [
        piece('rug', x, z, yaw, 2.6, 2.4, false), piece('sofa', ...near(x, z, yaw, 0, -1.05), yaw, 1.9, 0.82), piece('low', x, z, yaw, 0.9, 0.55),
        ...(count > 0 ? [piece('armchair', ...near(x, z, yaw, -0.6, 1.05), yaw + Math.PI - 0.2, 0.7, 0.68)] : []),
        ...(count > 1 ? [piece('armchair', ...near(x, z, yaw, 0.6, 1.05), yaw + Math.PI + 0.2, 0.7, 0.68)] : []),
      ];
    case 'table': {
      const side = Math.ceil(count / 2);
      return [piece('table', x, z, yaw, Math.max(1.2, side * 0.66), 0.95), ...[-1, 1].flatMap((s) => Array.from({ length: s < 0 ? side : count - side }, (_, i) => piece('chair', ...near(x, z, yaw, (i - (side - 1) / 2) * 0.66, s * 0.72), yaw + (s > 0 ? Math.PI : 0), 0.44, 0.44, true, CHAIRS[i & 3])))];
    }
    case 'oval': {
      const [length, across] = [Math.max(2.6, count * 0.34), 1.35];
      return [piece('oval', x, z, yaw, length, across), ...Array.from({ length: count }, (_, i) => {
        const a = ((i + 0.5) / count) * Math.PI * 2;
        const [dx, dz] = [Math.sin(a) * (length / 2 + 0.32), Math.cos(a) * (across / 2 + 0.34)];
        return piece('chair', ...near(x, z, yaw, dx, dz), yaw + Math.atan2(-dx * 0.4, -dz), 0.44, 0.44, true, '#4b5563');
      })];
    }
    case 'desks':
      return [piece('counter', x, z, yaw, count * 0.85, 0.6), ...row(count, 0.85, (px, pz) => [piece('monitor', ...near(px, pz, yaw, 0, 0.12), yaw + Math.PI, 0.5, 0.2, false), piece('chair', ...near(px, pz, yaw, 0, -0.55), yaw, 0.44, 0.44, true, '#4b5563')])];
    case 'work':
      return [piece('table', x, z, yaw, 1.9, 1), ...[-1, 1].flatMap((s) => [-0.5, 0.5].map((dx) => piece('stool', ...near(x, z, yaw, dx, s * 0.72), yaw, 0.38, 0.38)))];
    case 'washer': return row(count, 0.7, (px, pz) => [piece('washer', px, pz, yaw, 0.68, 0.72)]);
    case 'vend': return row(count, 1.02, (px, pz, i) => [piece('vend', px, pz, yaw, 0.94, 0.82, true, ['#c8453b', '#2e6db4', '#3c8a5b'][i % 3])]);
    case 'sofa': return [piece('sofa', x, z, yaw, 1.7, 0.8)];
    case 'reception': return [piece('reception', x, z, yaw, 2.4, 0.7)];
    case 'folding': return [piece('folding', x, z, yaw, 1.3, 0.55)];
    case 'screen': return [piece('screen', x, z, yaw, 1.7, 0.1, false)];
    case 'plant': return [piece('plant', x, z)];
    case 'easel': return [piece('easel', x, z, yaw, 0.7, 0.5)];
    case 'bench': return [piece('bench', x, z, yaw, 1.6, 0.45)];
    case 'planter': return [piece('planter', x, z, yaw, 0.7, 2.2)];
    case 'elevator': return [piece('elevator', x, z, yaw, 1.5, 0.2, false)];
    case 'mat': return [piece('mat', x, z, yaw, 1.8, 1.1, false)];
    // A fence across the way with an open gate in the middle.
    case 'gate': return [-1, 1].map((s) => piece('fence', ...near(x, z, yaw, s * 3.4, 0), yaw, 4.2, 0.1));
    default: return [];
  }
}

/** Upright rectangle a piece covers on the floor. */
export function footprint({ x, z, yaw, w, d }: Piece) {
  const [c, s] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))];
  const [hx, hz] = [(w * c + d * s) / 2, (w * s + d * c) / 2];
  return { x0: x - hx, z0: z - hz, x1: x + hx, z1: z + hz };
}
