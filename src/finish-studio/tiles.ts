// Procedural tile maps: colour, normal and roughness, drawn from maths alone.
// No image files are loaded, so there is nothing to license.
//
// Everything is in metres. A pattern defines a periodic distance field ("how
// far am I from the edge of my tile?"); grout depth, the rounded tile edge and
// the anti-aliased colour all come from that one field, which is why the grout
// line catches light instead of reading as a painted stripe.
import * as THREE from 'three';
import type { TilePattern } from './state.ts';

export const INCH = 0.0254;

export interface TilePatternSpec {
  id: TilePattern;
  label: string;
  /** Nominal preview size of one tile, [width, height] in inches, before `scale`. Not a site measurement. */
  sizeIn: [number, number];
}

export const TILE_PATTERNS: TilePatternSpec[] = [
  { id: 'square', label: 'Square', sizeIn: [4, 4] },
  { id: 'subway', label: 'Subway', sizeIn: [6, 3] },
  { id: 'vertical', label: 'Vertical', sizeIn: [3, 6] },
  { id: 'hex', label: 'Hex', sizeIn: [3, 2 * Math.sqrt(3)] },
  { id: 'herringbone', label: 'Herringbone', sizeIn: [6, 3] },
];

export const tilePattern = (id: TilePattern): TilePatternSpec => TILE_PATTERNS.find((p) => p.id === id) ?? TILE_PATTERNS[1];

/** 1/8 in joint, with a small rounded tile edge and the grout sitting below the face. */
export const GROUT_WIDTH = 0.125 * INCH;
export const TILE_EDGE = 0.0022;
export const GROUT_DEPTH = 0.0016;
export const GROUT_ROUGHNESS = 0.92;

const mod = (n: number, m: number) => ((n % m) + m) % m;
const SQRT2 = Math.SQRT2;

/** One seamless period of the pattern in metres, [width, height]. */
export function patternCell(id: TilePattern, scale = 1): [number, number] {
  const [w, h] = tilePattern(id).sizeIn.map((v) => v * INCH * scale) as [number, number];
  // Small tiles get several per texture so tone variation does not visibly repeat.
  const n = (count: number) => Math.max(1, Math.floor(count / scale));
  switch (id) {
    case 'square': return [w * n(4), h * n(4)];
    case 'subway': return [w * n(2), h * 2 * n(2)];
    case 'vertical': return [w * n(4), h * n(2)];
    // Pointy-top hexagons: `w` is the flat-to-flat width, rows repeat every 1.5 heights.
    case 'hex': return [w * n(4), h * 1.5 * n(2)];
    // 2:1 herringbone turned 45°. Its period is 2√2·short side across and √2·short side up.
    case 'herringbone': return [2 * SQRT2 * h * n(2), SQRT2 * h * 2 * n(2)];
  }
}

export interface TileSample {
  /** Distance in metres from this point to the edge of its tile (0 on the joint centre line). */
  edge: number;
  /** Tile centre in metres; the same tile always reports the same centre. */
  cx: number;
  cy: number;
}

const rect = (x: number, y: number, x0: number, y0: number, w: number, h: number): TileSample => ({
  edge: Math.min(x - x0, x0 + w - x, y - y0, y0 + h - y),
  cx: x0 + w / 2,
  cy: y0 + h / 2,
});

/** Which tile covers (x, y) metres, and how far that point is from the tile's edge. */
export function sampleTile(id: TilePattern, x: number, y: number, scale = 1): TileSample {
  const [w, h] = tilePattern(id).sizeIn.map((v) => v * INCH * scale) as [number, number];
  if (id === 'hex') {
    const rowPair = 1.5 * h;
    const near = (ox: number, oy: number) => {
      const cx = Math.round((x - ox) / w) * w + ox;
      const cy = Math.round((y - oy) / rowPair) * rowPair + oy;
      return { cx, cy, d2: (x - cx) ** 2 + (y - cy) ** 2 };
    };
    const a = near(0, 0);
    const b = near(w / 2, rowPair / 2);
    const { cx, cy } = a.d2 <= b.d2 ? a : b;
    const dx = Math.abs(x - cx);
    const dy = Math.abs(y - cy);
    return { edge: w / 2 - Math.max(dx, dx * 0.5 + (dy * Math.sqrt(3)) / 2), cx, cy };
  }
  if (id === 'herringbone') {
    const s = h; // short side; the long side is exactly twice it
    const u = (x + y) / SQRT2;
    const v = (y - x) / SQRT2;
    const i = Math.floor(u / s);
    const j = Math.floor(v / s);
    const k = mod(i - j, 4);
    const t = k === 0 ? rect(u, v, i * s, j * s, 2 * s, s)
      : k === 1 ? rect(u, v, (i - 1) * s, j * s, 2 * s, s)
        : k === 3 ? rect(u, v, i * s, j * s, s, 2 * s)
          : rect(u, v, i * s, (j - 1) * s, s, 2 * s);
    return { edge: t.edge, cx: (t.cx - t.cy) / SQRT2, cy: (t.cx + t.cy) / SQRT2 };
  }
  const row = Math.floor(y / h);
  const offset = id === 'subway' && mod(row, 2) === 1 ? w / 2 : 0;
  const col = Math.floor((x - offset) / w);
  return rect(x, y, col * w + offset, row * h, w, h);
}

const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Stable 0..1 value per tile, equal on both sides of the texture seam. */
function tileTone(cx: number, cy: number, cell: [number, number]): number {
  // Quantise the position within one period, so a tile cut by the seam hashes the same on both edges.
  const q = (v: number, size: number) => Math.round(mod(v / size, 1) * 4096) % 4096;
  let h = Math.imul(q(cx, cell[0]) + 1, 374761393) ^ Math.imul(q(cy, cell[1]) + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export interface TileField {
  size: number;
  cell: [number, number];
  /** 0 = grout, 255 = tile face, anti-aliased at the joint. */
  cover: Uint8Array;
  /** Per-tile tone, 0..255. */
  tone: Uint8Array;
  /** Tangent-space normal map, RGBA. */
  normal: Uint8Array;
}

const fields = new Map<string, TileField>();

/** The colour-independent part of a pattern. Cached on the CPU: at most one entry per pattern and scale. */
export function tileField(id: TilePattern, scale = 1, size = 512): TileField {
  const key = `${id}@${scale}/${size}`;
  const hit = fields.get(key);
  if (hit) return hit;

  const cell = patternCell(id, scale);
  const px: [number, number] = [cell[0] / size, cell[1] / size];
  const count = size * size;
  const height = new Float32Array(count);
  const cover = new Uint8Array(count);
  const tone = new Uint8Array(count);
  const joint = GROUT_WIDTH / 2;
  const aa = Math.max(px[0], px[1]) * 0.75;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const i = row * size + col;
      const s = sampleTile(id, (col + 0.5) * px[0], (row + 0.5) * px[1], scale);
      height[i] = GROUT_DEPTH * smoothstep(joint, joint + TILE_EDGE, s.edge);
      cover[i] = Math.round(255 * smoothstep(joint - aa, joint + aa, s.edge));
      tone[i] = Math.round(255 * tileTone(s.cx, s.cy, cell));
    }
  }
  const normal = new Uint8Array(count * 4);
  for (let row = 0; row < size; row++) {
    const up = ((row + 1) % size) * size;
    const down = ((row + size - 1) % size) * size;
    for (let col = 0; col < size; col++) {
      const right = (col + 1) % size;
      const left = (col + size - 1) % size;
      const here = row * size;
      const nx = -(height[here + right] - height[here + left]) / (2 * px[0]);
      const ny = -(height[up + col] - height[down + col]) / (2 * px[1]);
      const inv = 1 / Math.hypot(nx, ny, 1);
      const o = (here + col) * 4;
      normal[o] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      normal[o + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      normal[o + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      normal[o + 3] = 255;
    }
  }
  const field: TileField = { size, cell, cover, tone, normal };
  fields.set(key, field);
  return field;
}

/** #rrggbb -> 0..255 channels, untouched by colour management. */
export function hexChannels(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** sRGB colour pixels: tile colour with ±3% tone per tile, grout in the joints. */
export function tileColorPixels(field: TileField, tileHex: string, groutHex: string): Uint8Array {
  const tile = hexChannels(tileHex);
  const grout = hexChannels(groutHex);
  const out = new Uint8Array(field.cover.length * 4);
  for (let i = 0; i < field.cover.length; i++) {
    const c = field.cover[i] / 255;
    const shade = 0.97 + (field.tone[i] / 255) * 0.06;
    for (let ch = 0; ch < 3; ch++) out[i * 4 + ch] = Math.min(255, Math.round(grout[ch] * (1 - c) + tile[ch] * shade * c));
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** Roughness lives in the green channel: the chosen finish on the tile face, dry grout between. */
export function tileRoughnessPixels(field: TileField, roughness: number): Uint8Array {
  const out = new Uint8Array(field.cover.length * 4);
  for (let i = 0; i < field.cover.length; i++) {
    const c = field.cover[i] / 255;
    const v = Math.round(255 * (GROUT_ROUGHNESS * (1 - c) + roughness * c));
    out[i * 4] = 255;
    out[i * 4 + 1] = v;
    out[i * 4 + 2] = 0;
    out[i * 4 + 3] = 255;
  }
  return out;
}

export interface TileMaps {
  key: string;
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  dispose(): void;
}

export interface TileMapRequest { pattern: TilePattern; scale?: number; tileHex: string; groutHex: string; roughness: number; size?: number }

export const tileMapKey = (r: TileMapRequest) =>
  [r.pattern, r.scale ?? 1, r.tileHex, r.groutHex, r.roughness, r.size ?? 512].join('|');

/**
 * Build the three GPU maps for one tile surface. UVs are expected in metres, so
 * the repeat is simply 1 / period and a 6 in tile is 6 in wide on every wall.
 */
export function makeTileMaps(request: TileMapRequest): TileMaps {
  const field = tileField(request.pattern, request.scale ?? 1, request.size ?? 512);
  const texture = (data: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, field.size, field.size, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.repeat.set(1 / field.cell[0], 1 / field.cell[1]);
    t.needsUpdate = true;
    return t;
  };
  const map = texture(tileColorPixels(field, request.tileHex, request.groutHex), true);
  const normalMap = texture(field.normal, false);
  const roughnessMap = texture(tileRoughnessPixels(field, request.roughness), false);
  return {
    key: tileMapKey(request),
    map,
    normalMap,
    roughnessMap,
    dispose() { map.dispose(); normalMap.dispose(); roughnessMap.dispose(); },
  };
}

/** How many tiles fit a real width and height, in inches. Same arithmetic the UVs use. */
export function tilesAcross(id: TilePattern, widthIn: number, heightIn: number, scale = 1): [number, number] {
  const [w, h] = tilePattern(id).sizeIn;
  // Hexagon rows interlock, so they advance by three quarters of a tile height.
  const pitch = id === 'hex' ? h * 0.75 : h;
  return [widthIn / (w * scale), heightIn / (pitch * scale)];
}
