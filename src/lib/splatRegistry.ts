// The splat registry: src/data/splats.json, keyed by room id ("sail-2107").
// One entry per room that has a Gaussian splat. Adding an entry is enough for
// that room to open the splat viewer; nothing in code needs to change.
// Pure module (no React, no JSON import) so node tests can import it directly.
import { ACCEPTED_SPLAT_FORMATS, getSplatExtension, resolveSplatUrl, type SplatFormat } from './splatUrl.ts';

export type Vec3 = [number, number, number];

export interface SplatEntry {
  /** Absolute https URL, or a path on the asset host (prefixed with ASSET_BASE). */
  url: string;
  format: SplatFormat;
  /** Shown on the viewer. Demo entries must say they are not captures of the room. */
  label?: string;
  kind: 'capture' | 'demo';
  sizeMB: number;
  capturedOn?: string;
  splatCount?: number;
  lastVerified?: string;
  /** Dollhouse JPG used as loader backdrop and fallback. */
  poster?: string;
  /** Optional textured scan mesh (.glb, https) used for the room's Walk-inside / 3D-model view instead of the dollhouse GLB. */
  scanGlb?: string;
  /** Optional smoothed re-encode of the same point cloud (.spz, https) offered as the Raw/Smoothed A/B source. */
  smoothedUrl?: string;
  smoothedSizeMB?: number;
  smoothedSplatCount?: number;
  /** 'pointcloud' = converted LiDAR points (never labeled PHOTOREAL); 'trained' = a trained Gaussian splat. */
  splatKind?: 'pointcloud' | 'trained';
  /** How the smoothed file was produced (provenance for the data page). */
  smoothing?: { outliersRemoved: number; cropped: number; voxelCm: number; scaleRule: string };
  /** Degrees, applied X then Y then Z. */
  rotation: Vec3;
  startCamera: { position: Vec3; target: Vec3; fov: number };
}

export type SplatRegistry = Record<string, SplatEntry>;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isVec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(isNum);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
export const ROOM_KEY = /^(sail|surf|sand)-[0-9a-z][0-9a-z-]{0,31}$/;

/**
 * Checks every entry. Bad entries are dropped (the page never crashes) and each
 * problem comes back as one sentence naming the entry and the field.
 */
export function validateSplats(raw: unknown, baseOrigin = 'https://victory-village-suite.vercel.app'): { splats: SplatRegistry; errors: string[] } {
  const errors: string[] = [];
  const splats: SplatRegistry = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { splats, errors: ['splats.json must be an object keyed by room id, e.g. { "sail-2107": { … } }.'] };
  }
  for (const [key, e] of Object.entries(raw as Record<string, unknown>)) {
    if (key.startsWith('$')) continue; // "$comment" and other notes
    const bad = (msg: string) => errors.push(`splats.json "${key}": ${msg}`);
    if (!ROOM_KEY.test(key)) { bad('key must be a room id like "sail-2107".'); continue; }
    if (!e || typeof e !== 'object') { bad('is not an object.'); continue; }
    const s = e as Partial<SplatEntry>;
    if (!isStr(s.url)) { bad('"url" is missing.'); continue; }
    try { resolveSplatUrl(s.url, baseOrigin); } catch (err) { bad(`"url" rejected: ${(err as Error).message}`); continue; }
    if (!(ACCEPTED_SPLAT_FORMATS as readonly string[]).includes(String(s.format))) { bad(`"format" must be one of ${ACCEPTED_SPLAT_FORMATS.join(', ')}.`); continue; }
    if (getSplatExtension(s.url) !== s.format) { bad(`"format" is "${s.format}" but the url ends in .${getSplatExtension(s.url)}.`); continue; }
    if (s.kind !== 'capture' && s.kind !== 'demo') { bad('"kind" must be "capture" or "demo".'); continue; }
    if (s.kind === 'demo' && !(isStr(s.label) && /not a capture/i.test(s.label))) { bad('a demo entry needs "label" saying it is not a capture of this room.'); continue; }
    if (!isNum(s.sizeMB) || s.sizeMB <= 0) { bad('"sizeMB" must be a positive number.'); continue; }
    if (s.poster !== undefined && s.poster !== null && !(isStr(s.poster) && (/^https:\/\//i.test(s.poster) || s.poster.startsWith('/')))) { bad('"poster" must be https or a /path.'); continue; }
    if (s.scanGlb !== undefined && s.scanGlb !== null && !(isStr(s.scanGlb) && /^https:\/\//i.test(s.scanGlb) && s.scanGlb.split(/[?#]/)[0].toLowerCase().endsWith('.glb'))) { bad('"scanGlb" must be an https .glb URL.'); continue; }
    if (s.smoothedUrl !== undefined && s.smoothedUrl !== null && !(isStr(s.smoothedUrl) && /^https:\/\//i.test(s.smoothedUrl) && s.smoothedUrl.split(/[?#]/)[0].toLowerCase().endsWith('.spz'))) { bad('"smoothedUrl" must be an https .spz URL.'); continue; }
    if (s.smoothedSizeMB !== undefined && !(isNum(s.smoothedSizeMB) && s.smoothedSizeMB > 0)) { bad('"smoothedSizeMB" must be a positive number.'); continue; }
    if (s.splatKind !== undefined && s.splatKind !== 'pointcloud' && s.splatKind !== 'trained') { bad('"splatKind" must be "pointcloud" or "trained".'); continue; }
    if (s.smoothing !== undefined && !(s.smoothing && isNum(s.smoothing.outliersRemoved) && isNum(s.smoothing.cropped) && isNum(s.smoothing.voxelCm) && isStr(s.smoothing.scaleRule))) { bad('"smoothing" needs numeric outliersRemoved/cropped/voxelCm and a scaleRule string.'); continue; }
    if (!isVec3(s.rotation)) { bad('"rotation" must be [x, y, z] degrees.'); continue; }
    const sc = s.startCamera;
    if (!sc || !isVec3(sc.position) || !isVec3(sc.target) || !isNum(sc.fov) || sc.fov < 20 || sc.fov > 120) {
      bad('"startCamera" needs position [x,y,z], target [x,y,z] and fov between 20 and 120.'); continue;
    }
    splats[key] = { ...(s as SplatEntry), poster: s.poster ?? undefined };
  }
  return { splats, errors };
}
