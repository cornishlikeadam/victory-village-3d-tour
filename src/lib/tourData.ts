// Types, validation and math for the immersive tour data in src/data/tour.json.
// The splat asset of each scene (url, format, label, kind, sizeMB, poster,
// rotation, startCamera) lives in src/data/splats.json, keyed by room id.
// Pure module (no React, no JSON import) so node tests can import it directly.
import type { SplatEntry, SplatRegistry } from './splatRegistry.ts';
import type { ScanNavigation } from './scanNavigation.ts';

export type Vec3 = [number, number, number];
export type HotspotIcon = 'door' | 'bed' | 'sofa' | 'bath' | 'kitchen' | 'stairs' | 'info';
export const HOTSPOT_ICONS: HotspotIcon[] = ['door', 'bed', 'sofa', 'bath', 'kitchen', 'stairs', 'info'];

export interface TourScene extends SplatEntry {
  id: string;
  /** Room key in the checklist, so a room can open its scene. */
  roomKey?: string;
  title: string;
  startStopId?: string;
  orbitCenter?: Vec3;
  orbitRadius?: number;
  navigation?: ScanNavigation;
  /** Eye height in scene units; walk mode keeps the camera at this height. */
  cameraHeight: number;
  /** Optional walk box; the camera is clamped inside it. */
  bounds?: { min: Vec3; max: Vec3 };
}

export interface TourHotspot {
  id: string;
  sceneId: string;
  title: string;
  description: string;
  thumbnail?: string;
  icon: HotspotIcon;
  position: Vec3;
  cameraPose: { position: Vec3; target: Vec3 };
}

export interface PlanAlignment {
  /** Plan units (0–1 of the plan's width) per scene unit. */
  scale: number;
  scaleY?: number;
  planId?: string;
  /** Where the scene origin sits on the plan, 0–1. */
  offsetX: number;
  offsetZ: number;
  /** Degrees, clockwise on the plan. */
  rotation: number;
}

export interface TourFloorplan {
  imageUrl: string | null;
  label?: string;
  building?: string;
  level?: number;
  alignments: Record<string, PlanAlignment>;
}

export interface TourData {
  version: number;
  scenes: TourScene[];
  hotspots: TourHotspot[];
  guidedStops: string[];
  floorplan: TourFloorplan;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isVec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(isNum);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * Checks every scene and hotspot. Bad entries are dropped (never crash the
 * page) and each problem is returned as a plain sentence naming the entry.
 */
export function validateTour(raw: unknown, splats: SplatRegistry = {}): { tour: TourData; errors: string[] } {
  const errors: string[] = [];
  const src = (raw ?? {}) as Partial<TourData>;
  const scenes: TourScene[] = [];
  const seen = new Set<string>();
  const usedRooms = new Set<string>();

  for (const [i, s] of (Array.isArray(src.scenes) ? src.scenes : []).entries()) {
    const where = `tour.json scenes[${i}]${s && isStr((s as TourScene).id) ? ` "${(s as TourScene).id}"` : ''}`;
    const bad = (msg: string) => errors.push(`${where}: ${msg}`);
    if (!s || typeof s !== 'object') { bad('is not an object.'); continue; }
    if (!isStr(s.id) || !ID.test(s.id)) { bad('id must be lowercase letters, digits and dashes.'); continue; }
    if (seen.has(s.id)) { bad('id is used twice.'); continue; }
    if (!isStr(s.title)) { bad('title is missing.'); continue; }
    const roomKey = isStr(s.roomKey) ? s.roomKey : s.id;
    const asset = splats[roomKey];
    if (!asset) { bad(`no splats.json entry for room "${roomKey}" (or that entry was rejected above).`); continue; }
    if (!isNum(s.cameraHeight)) { bad('cameraHeight must be a number.'); continue; }
    let bounds = s.bounds;
    if (bounds !== undefined && !(isVec3(bounds?.min) && isVec3(bounds?.max) && bounds.min.every((v, k) => v < bounds!.max[k]))) {
      bad('bounds needs min and max [x,y,z] with min below max; ignoring bounds.');
      bounds = undefined;
    }
    seen.add(s.id);
    usedRooms.add(roomKey);
    scenes.push({
      ...asset, id: s.id, roomKey, title: s.title, cameraHeight: s.cameraHeight, bounds,
      startStopId: s.startStopId, orbitCenter: s.orbitCenter, orbitRadius: s.orbitRadius, navigation: s.navigation,
    });
  }

  // A splats.json entry with no tour.json scene still opens the viewer: it gets a
  // default scene (start camera from the entry, no walk bounds, no hotspots).
  for (const [roomKey, asset] of Object.entries(splats)) {
    if (usedRooms.has(roomKey) || seen.has(roomKey)) continue;
    const number = roomKey.split('-').slice(1).join('-');
    seen.add(roomKey);
    scenes.push({ ...asset, id: roomKey, roomKey, title: `Room ${number}`, cameraHeight: asset.startCamera.position[1] });
  }

  const hotspots: TourHotspot[] = [];
  const seenHs = new Set<string>();
  for (const [i, h] of (Array.isArray(src.hotspots) ? src.hotspots : []).entries()) {
    const where = `tour.json hotspots[${i}]${h && isStr((h as TourHotspot).id) ? ` "${(h as TourHotspot).id}"` : ''}`;
    const bad = (msg: string) => errors.push(`${where}: ${msg}`);
    if (!h || typeof h !== 'object') { bad('is not an object.'); continue; }
    if (!isStr(h.id) || !ID.test(h.id)) { bad('id must be lowercase letters, digits and dashes.'); continue; }
    if (seenHs.has(h.id)) { bad('id is used twice.'); continue; }
    if (!seen.has(h.sceneId)) { bad(`sceneId "${String(h.sceneId)}" is not a scene in tour.json.`); continue; }
    if (!isStr(h.title)) { bad('title is missing.'); continue; }
    if (!isVec3(h.position)) { bad('position must be [x, y, z].'); continue; }
    if (!h.cameraPose || !isVec3(h.cameraPose.position) || !isVec3(h.cameraPose.target)) { bad('cameraPose needs position and target [x,y,z].'); continue; }
    seenHs.add(h.id);
    hotspots.push({
      ...h,
      description: typeof h.description === 'string' ? h.description : '',
      icon: HOTSPOT_ICONS.includes(h.icon) ? h.icon : 'info',
    });
  }

  const fp = (src.floorplan ?? {}) as Partial<TourFloorplan>;
  const alignments: Record<string, PlanAlignment> = {};
  for (const [id, a] of Object.entries(fp.alignments ?? {})) {
    if (!seen.has(id)) { errors.push(`tour.json floorplan.alignments "${id}": not a scene in tour.json.`); continue; }
    if (!a || !isNum(a.scale) || !isNum(a.offsetX) || !isNum(a.offsetZ) || !isNum(a.rotation)) {
      errors.push(`tour.json floorplan.alignments "${id}": needs numbers scale, offsetX, offsetZ, rotation.`); continue;
    }
    alignments[id] = a;
  }
  let imageUrl: string | null = null;
  if (isStr(fp.imageUrl)) {
    if (/^https:\/\//i.test(fp.imageUrl) || fp.imageUrl.startsWith('/')) imageUrl = fp.imageUrl;
    else errors.push('tour.json floorplan.imageUrl must be https or a /path; using the placeholder plan.');
  }

  return {
    tour: { version: isNum(src.version) ? src.version : 1, scenes, hotspots, guidedStops: Array.isArray(src.guidedStops) ? src.guidedStops : [], floorplan: { imageUrl, label: fp.label, building: fp.building, level: fp.level, alignments } },
    errors,
  };
}

/** Scene-space (x, z) to plan 0–1 coordinates through the scene's alignment. */
export function worldToPlan(a: PlanAlignment, x: number, z: number): { x: number; y: number } {
  const r = (a.rotation * Math.PI) / 180;
  return {
    x: a.offsetX + a.scale * (x * Math.cos(r) - z * Math.sin(r)),
    y: a.offsetZ + (a.scaleY ?? a.scale) * (x * Math.sin(r) + z * Math.cos(r)),
  };
}

/** Plan-space heading (radians, 0 = +x on the plan) for a scene-space look direction. */
export function headingOnPlan(a: PlanAlignment, dirX: number, dirZ: number): number {
  const p0 = worldToPlan(a, 0, 0);
  const p1 = worldToPlan(a, dirX, dirZ);
  return Math.atan2(p1.y - p0.y, p1.x - p0.x);
}

export function clampToBounds(p: { x: number; y: number; z: number }, bounds?: TourScene['bounds']): void {
  if (!bounds) return;
  p.x = Math.min(bounds.max[0], Math.max(bounds.min[0], p.x));
  p.y = Math.min(bounds.max[1], Math.max(bounds.min[1], p.y));
  p.z = Math.min(bounds.max[2], Math.max(bounds.min[2], p.z));
}

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
