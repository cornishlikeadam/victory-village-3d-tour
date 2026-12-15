// Types and validation for src/data/floorplans.studio.json (the Spatial Studio plans).
// A plan is drawn entirely from this data: walls, rooms, windows, fixtures and
// points of interest (POIs). Adding a POI or a room is a JSON edit only.
// Pure module (no React, no JSON import) so node tests can import it directly.
import { isVec3, type Vec3 } from './splatRegistry.ts';

export const POI_TYPES = ['entrance', 'counter', 'art', 'window', 'bathroom', 'amenity', 'stair', 'elevator', 'other'] as const;
export type PoiType = (typeof POI_TYPES)[number];
export const POI_TYPE_LABEL: Record<PoiType, string> = {
  entrance: 'Entrance',
  counter: 'Counter',
  art: 'Wall art',
  window: 'Windows',
  bathroom: 'Bathroom',
  amenity: 'Amenity',
  stair: 'Stairs',
  elevator: 'Elevator',
  other: 'Point of interest',
};

export interface PlanPath { d: string }
export interface PlanRoom { id: string; label: string; d: string }
export interface PlanWindow { id: string; x1: number; y1: number; x2: number; y2: number }
export interface PoiView3d {
  /** Tour scene / room id ("sail-2107"). Splat if splats.json has it, else the GLB, else the dollhouse JPG. */
  sceneId: string;
  /** Optional tour.json hotspot; its camera pose is used when cameraPose is absent. */
  hotspotId: string | null;
  /** Optional start pose in the splat's own coordinates. */
  cameraPose?: { position: Vec3; target: Vec3 };
}
export interface PlanPoi {
  id: string;
  order: number;
  type: PoiType;
  label: string;
  x: number | null;
  y: number | null;
  description: string;
  thumbnail: string | null;
  /** Room tinted when this POI is selected. If absent, the room under (x, y) is used. */
  roomId?: string;
  /** False when x/y are null: the stop is listed (strip/panel/stepper) but has no plan position yet. */
  placed?: boolean;
  view3d?: PoiView3d;
}
export interface FloorPlan {
  id: string;
  title: string;
  subtitle?: string;
  building: string;
  level: number;
  viewBox: string;
  unit: 'ft' | 'm';
  /** Real-world units per viewBox unit. */
  scale: number;
  note: string;
  walls: PlanPath[];
  rooms: PlanRoom[];
  windows: PlanWindow[];
  /** Optional light outlines: counters, beds, sofas, showers. */
  fixtures: PlanPath[];
  /** Sorted by "order". */
  pois: PlanPoi[];
}
export interface FloorPlanData { plans: FloorPlan[] }

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
// Absolute or relative SVG path commands and numbers only (no url(), no script).
const PATH_D = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s-]+$/;

export function parseViewBox(vb: string): [number, number, number, number] | null {
  const n = vb.trim().split(/[\s,]+/).map(Number);
  return n.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0 ? (n as [number, number, number, number]) : null;
}

/**
 * Checks every plan, room, window and POI. Bad entries are dropped (the page
 * never crashes) and each problem comes back as one sentence naming the entry.
 */
export function validateFloorPlans(raw: unknown): { data: FloorPlanData; errors: string[] } {
  const errors: string[] = [];
  const plans: FloorPlan[] = [];
  const src = (raw ?? {}) as { plans?: unknown };
  if (!Array.isArray(src.plans)) return { data: { plans }, errors: ['floorplans.studio.json needs a "plans" array.'] };
  const planIds = new Set<string>();

  for (const [i, p0] of src.plans.entries()) {
    const p = (p0 ?? {}) as Partial<FloorPlan> & Record<string, unknown>;
    const where = `floorplans.studio.json plans[${i}]${isStr(p.id) ? ` "${p.id}"` : ''}`;
    const bad = (msg: string) => errors.push(`${where}: ${msg}`);
    if (!p0 || typeof p0 !== 'object') { bad('is not an object.'); continue; }
    if (!isStr(p.id) || !ID.test(p.id)) { bad('"id" must be lowercase letters, digits and dashes.'); continue; }
    if (planIds.has(p.id)) { bad('"id" is used twice.'); continue; }
    if (!isStr(p.title)) { bad('"title" is missing.'); continue; }
    const vb = isStr(p.viewBox) ? parseViewBox(p.viewBox) : null;
    if (!vb) { bad('"viewBox" must be four numbers, "minX minY width height".'); continue; }
    if (p.unit !== 'ft' && p.unit !== 'm') { bad('"unit" must be "ft" or "m".'); continue; }
    if (!isNum(p.scale) || p.scale <= 0) { bad('"scale" must be a positive number (real units per plan unit).'); continue; }
    if (!isStr(p.note)) { bad('"note" is missing; say where the plan came from (e.g. "Schematic from plans, not surveyed").'); continue; }

    const paths = (list: unknown, name: string): PlanPath[] =>
      (Array.isArray(list) ? list : []).flatMap((w, k) => {
        if (w && isStr((w as PlanPath).d) && PATH_D.test((w as PlanPath).d)) return [{ d: (w as PlanPath).d }];
        bad(`${name}[${k}] "d" must be an SVG path (commands and numbers only).`);
        return [];
      });
    const walls = paths(p.walls, 'walls');
    if (!walls.length) { bad('needs at least one wall path.'); continue; }
    const fixtures = paths(p.fixtures, 'fixtures');

    const rooms: PlanRoom[] = [];
    const roomIds = new Set<string>();
    for (const [k, r0] of (Array.isArray(p.rooms) ? p.rooms : []).entries()) {
      const r = (r0 ?? {}) as Partial<PlanRoom>;
      const rw = `rooms[${k}]${isStr(r.id) ? ` "${r.id}"` : ''}`;
      if (!isStr(r.id) || !ID.test(r.id) || roomIds.has(r.id)) { bad(`${rw} needs a unique lowercase "id".`); continue; }
      if (!isStr(r.label)) { bad(`${rw} "label" is missing.`); continue; }
      if (!isStr(r.d) || !PATH_D.test(r.d)) { bad(`${rw} "d" must be an SVG path.`); continue; }
      roomIds.add(r.id);
      rooms.push({ id: r.id, label: r.label, d: r.d });
    }

    const windows: PlanWindow[] = [];
    for (const [k, w0] of (Array.isArray(p.windows) ? p.windows : []).entries()) {
      const w = (w0 ?? {}) as Partial<PlanWindow>;
      if (!isStr(w.id) || ![w.x1, w.y1, w.x2, w.y2].every(isNum)) { bad(`windows[${k}] needs "id" and numbers x1, y1, x2, y2.`); continue; }
      windows.push({ id: w.id, x1: w.x1!, y1: w.y1!, x2: w.x2!, y2: w.y2! });
    }

    const pois: PlanPoi[] = [];
    const poiIds = new Set<string>();
    const [minX, minY, w, h] = vb;
    for (const [k, q0] of (Array.isArray(p.pois) ? p.pois : []).entries()) {
      const q = (q0 ?? {}) as Partial<PlanPoi> & Record<string, unknown>;
      const pw = `pois[${k}]${isStr(q.id) ? ` "${q.id}"` : ''}`;
      if (!q0 || typeof q0 !== 'object') { bad(`${pw} is not an object.`); continue; }
      if (!isStr(q.id) || !ID.test(q.id)) { bad(`${pw} "id" must be lowercase letters, digits and dashes.`); continue; }
      if (poiIds.has(q.id)) { bad(`${pw} "id" is used twice.`); continue; }
      if (!isStr(q.label)) { bad(`${pw} "label" is missing.`); continue; }
      if (!isNum(q.order)) { bad(`${pw} "order" must be a number.`); continue; }
      const unplaced = q.x === null && q.y === null;
      if (!unplaced && (!isNum(q.x) || !isNum(q.y) || q.x < minX || q.y < minY || q.x > minX + w || q.y > minY + h)) { bad(`${pw} "x"/"y" must be numbers inside the viewBox (or both null for a stop with no plan position yet).`); continue; }
      let type = q.type as PoiType;
      if (!(POI_TYPES as readonly string[]).includes(String(q.type))) { bad(`${pw} "type" "${String(q.type)}" is not one of ${POI_TYPES.join(', ')}; showing it as "other".`); type = 'other'; }
      let roomId = isStr(q.roomId) ? q.roomId : undefined;
      if (roomId && !roomIds.has(roomId)) { bad(`${pw} "roomId" "${roomId}" is not a room in this plan; ignoring it.`); roomId = undefined; }
      let thumbnail: string | null = null;
      if (isStr(q.thumbnail)) {
        if (/^https:\/\//i.test(q.thumbnail) || q.thumbnail.startsWith('/')) thumbnail = q.thumbnail;
        else bad(`${pw} "thumbnail" must be https or a /path; ignoring it.`);
      }
      let view3d: PoiView3d | undefined;
      if (q.view3d !== undefined && q.view3d !== null) {
        const v = q.view3d as Partial<PoiView3d>;
        const pose = v.cameraPose;
        if (!isStr(v.sceneId)) bad(`${pw} "view3d.sceneId" is missing; no 3D view for this stop.`);
        else if (pose !== undefined && pose !== null && !(isVec3(pose.position) && isVec3(pose.target))) bad(`${pw} "view3d.cameraPose" needs position and target [x,y,z]; no 3D view for this stop.`);
        else view3d = { sceneId: v.sceneId, hotspotId: isStr(v.hotspotId) ? v.hotspotId : null, ...(pose ? { cameraPose: { position: pose.position, target: pose.target } } : {}) };
      }
      poiIds.add(q.id);
      pois.push({
        id: q.id, order: q.order, type, label: q.label, x: unplaced ? null : (q.x ?? null), y: unplaced ? null : (q.y ?? null), placed: !unplaced,
        description: typeof q.description === 'string' ? q.description : '',
        thumbnail, ...(roomId ? { roomId } : {}), ...(view3d ? { view3d } : {}),
      });
    }
    pois.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    if (!pois.length) { bad('has no valid POIs; skipping the plan.'); continue; }

    planIds.add(p.id);
    plans.push({
      id: p.id, title: p.title, subtitle: isStr(p.subtitle) ? p.subtitle : undefined,
      building: isStr(p.building) ? p.building : '', level: isNum(p.level) ? p.level : 0,
      viewBox: vb.join(' '), unit: p.unit, scale: p.scale, note: p.note,
      walls, rooms, windows, fixtures, pois,
    });
  }
  return { data: { plans }, errors };
}
