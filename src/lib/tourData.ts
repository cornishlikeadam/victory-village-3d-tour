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
  /** Look and zoom limits. UI parameters, not facts about the unit (defaults in TOUR_VIEW_DEFAULTS). */
  view?: TourView;
}

export interface TourView { pitchMinDeg: number; pitchMaxDeg: number; fovMinDeg: number; fovMaxDeg: number }
export interface TourAutoplay { enabled: boolean; dwellMs: number }

/** Walk pitch ±80°, wheel/pinch fov 30–90°. */
export const TOUR_VIEW_DEFAULTS: TourView = { pitchMinDeg: -80, pitchMaxDeg: 80, fovMinDeg: 30, fovMaxDeg: 90 };
/** Off by default. A 5 s dwell plus a 2.1–2.6 s flight gives roughly the 7.5 s stop-to-stop rhythm in the spec. */
export const AUTOPLAY_DEFAULTS: TourAutoplay = { enabled: false, dwellMs: 5000 };

export interface TourHotspot {
  id: string;
  sceneId: string;
  title: string;
  description: string;
  thumbnail?: string;
  icon: HotspotIcon;
  position: Vec3;
  cameraPose: { position: Vec3; target: Vec3 };
  /** Fixed flight length into this stop, ms. Default: manualFlightMs(distance). */
  transitionMs?: number;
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
  autoplay: TourAutoplay;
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
    let view: TourView | undefined;
    if (s.view !== undefined) {
      const v = { ...TOUR_VIEW_DEFAULTS, ...(s.view as Partial<TourView>) };
      const ok = Object.values(v).every(isNum) && v.pitchMinDeg < v.pitchMaxDeg && v.pitchMinDeg >= -89 && v.pitchMaxDeg <= 89
        && v.fovMinDeg < v.fovMaxDeg && v.fovMinDeg >= 10 && v.fovMaxDeg <= 120;
      if (ok) view = v;
      else bad('view needs pitchMinDeg < pitchMaxDeg (within ±89) and fovMinDeg < fovMaxDeg (10–120); using defaults.');
    }
    seen.add(s.id);
    usedRooms.add(roomKey);
    scenes.push({
      ...asset, id: s.id, roomKey, title: s.title, cameraHeight: s.cameraHeight, bounds,
      startStopId: s.startStopId, orbitCenter: s.orbitCenter, orbitRadius: s.orbitRadius, navigation: s.navigation, view,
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
    let transitionMs = h.transitionMs;
    if (transitionMs !== undefined && !(isNum(transitionMs) && transitionMs >= 0 && transitionMs <= 10_000)) {
      bad('transitionMs must be a number of milliseconds from 0 to 10000; using the distance default.');
      transitionMs = undefined;
    }
    seenHs.add(h.id);
    hotspots.push({
      ...h,
      transitionMs,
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

  let autoplay = AUTOPLAY_DEFAULTS;
  if (src.autoplay !== undefined) {
    const a = src.autoplay as Partial<TourAutoplay>;
    const enabled = a?.enabled === undefined ? AUTOPLAY_DEFAULTS.enabled : a.enabled;
    const dwellMs = a?.dwellMs === undefined ? AUTOPLAY_DEFAULTS.dwellMs : a.dwellMs;
    if (typeof enabled === 'boolean' && isNum(dwellMs) && dwellMs >= 500 && dwellMs <= 60_000) autoplay = { enabled, dwellMs };
    else errors.push('tour.json autoplay needs enabled (true/false) and dwellMs (500–60000); using autoplay off, 5000 ms.');
  }

  return {
    tour: { version: isNum(src.version) ? src.version : 1, scenes, hotspots, guidedStops: Array.isArray(src.guidedStops) ? src.guidedStops : [], floorplan: { imageUrl, label: fp.label, building: fp.building, level: fp.level, alignments }, autoplay },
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

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Manual stop-to-stop flight: 700 ms + 120 ms per metre travelled, held to 900–1600 ms. */
export const manualFlightMs = (distance: number) => clamp(700 + 120 * Math.max(0, distance), 900, 1600);
/** Autoplay flight: slower, 2100 ms + 220 ms per metre, held to 2100–5400 ms. */
export const autoplayFlightMs = (distance: number) => clamp(2100 + 220 * Math.max(0, distance), 2100, 5400);
const easeInOutQuart = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2);
/** Autoplay easing: 65 % linear blended with 35 % quartic ease-in-out (even pace, soft ends). */
export const autoplayEase = (t: number) => 0.65 * t + 0.35 * easeInOutQuart(t);

/** Length of a polyline of floor points. */
export function pathLength(points: Array<[number, number]>): number {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return d;
}
