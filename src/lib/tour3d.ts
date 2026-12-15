// 3D whole-building tour checklist: what each place on a floor needs, shared by the
// /api/tour3d function and the 3D Tour tab.
import { TOUR_FLOORS } from '../data/tour3dPlan.js';
import type { TourFloor, TourItem, TourItemKind } from '../data/tour3dPlan.js';

export type TourBuilding = TourFloor['building'];
export type CheckDef = { key: string; label: string };

/** Stored progress for one item (a place on a floor, or the floor itself). */
export interface TourItemProgress { checks: Record<string, boolean>; skip?: boolean; updatedAt: string }
export interface TourState { items: Record<string, TourItemProgress>; updatedAt: string }
export interface TourUpdate { itemId: string; checks?: Record<string, boolean>; skip?: boolean }

export const MAX_BODY_CHARS = 20_000;
export const ITEM_ID_PATTERN = /^[a-z0-9-]{1,40}$/;

/** The unit 'model' check is derived from the live room record (status rendered_uploaded); it is never stored. */
export const MODEL_CHECK: CheckDef = { key: 'model', label: 'Finished room model' };

const CHECKS: Record<TourItemKind | 'floor', CheckDef[]> = {
  unit: [{ key: 'door', label: 'Door photo from the hallway' }],
  scan: [
    { key: 'scan', label: 'Polycam scan (LiDAR room mode)' },
    { key: 'photos', label: 'Photos: each corner + the door' },
    { key: 'height', label: 'Ceiling height written down' },
  ],
  staff: [
    { key: 'permission', label: 'Permission from staff to enter' },
    { key: 'scan', label: 'Polycam scan' },
    { key: 'photos', label: 'Photos' },
  ],
  hallway: [
    { key: 'video', label: 'Walk video, eye level, end to end' },
    { key: 'photos', label: 'Photos at each end and every turn' },
  ],
  plan: [{ key: 'door', label: 'Door photo from the hallway' }],
  stair: [{ key: 'photos', label: 'Photo of the landing on this floor' }],
  elevator: [{ key: 'photos', label: 'Photo of the elevator lobby' }],
  floor: [
    { key: 'traced', label: 'Floor outline traced from the plans' },
    { key: 'walk', label: 'Full-floor hallway walk done' },
  ],
};
const ELEVATOR_CAB: CheckDef = { key: 'inside', label: 'Photo inside the cab' };
export const SKIP_LABEL = 'Skip (private / not needed)';

export const floorId = (f: Pick<TourFloor, 'building' | 'level'>) => `${f.building}-${f.level}`;

export type IndexedItem = { item: TourItem; floor: TourFloor };
const ITEM_INDEX = new Map<string, IndexedItem>();
const FLOOR_INDEX = new Map<string, TourFloor>();
for (const floor of TOUR_FLOORS) {
  FLOOR_INDEX.set(floorId(floor), floor);
  for (const item of [...floor.units, ...floor.spaces, ...floor.vertical]) ITEM_INDEX.set(item.id, { item, floor });
}
export const findItem = (id: string) => ITEM_INDEX.get(id);
export const findFloor = (id: string) => FLOOR_INDEX.get(id);
export const floorsOf = (b: TourBuilding) => TOUR_FLOORS.filter((f) => f.building === b).sort((a, z) => a.level - z.level);
export const itemsOf = (f: TourFloor) => [...f.units, ...f.spaces, ...f.vertical];

/** Stored checks for an item (excludes the derived unit 'model' check). */
export function checksFor(kind: TourItemKind | 'floor', level: number): CheckDef[] {
  const base = CHECKS[kind];
  return kind === 'elevator' && level === 1 ? [...base, ELEVATOR_CAB] : base;
}
/** Stored checks allowed for an item id, or null when the id is not a known item or floor. */
export function allowedChecks(itemId: string): CheckDef[] | null {
  const floor = findFloor(itemId);
  if (floor) return checksFor('floor', floor.level);
  const hit = findItem(itemId);
  return hit ? checksFor(hit.item.kind, hit.floor.level) : null;
}
export const canSkip = (itemId: string) => findItem(itemId)?.item.kind === 'staff';

export const emptyTourState = (): TourState => ({ items: {}, updatedAt: '' });

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;

/** Validate a POST body. Throws an Error with a plain-English message when it is not acceptable. */
export function validateTourUpdate(body: unknown): TourUpdate {
  if (!isPlainObject(body)) throw new Error('Send one item update.');
  for (const field of Object.keys(body)) {
    if (!['itemId', 'checks', 'skip'].includes(field)) throw new Error('The update has an unknown field.');
  }
  const { itemId, checks, skip } = body;
  if (typeof itemId !== 'string' || !ITEM_ID_PATTERN.test(itemId)) throw new Error('Choose a valid item.');
  const allowed = allowedChecks(itemId);
  if (!allowed) throw new Error('That item is not on the floor plans.');
  const update: TourUpdate = { itemId };
  if (checks !== undefined) {
    if (!isPlainObject(checks)) throw new Error('Checks must be a list of yes/no values.');
    const keys = new Set(allowed.map((c) => c.key));
    const clean: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(checks)) {
      if (!keys.has(key)) throw new Error('That check does not apply to this item.');
      if (typeof value !== 'boolean') throw new Error('Checks must be yes or no.');
      clean[key] = value;
    }
    update.checks = clean;
  }
  if (skip !== undefined) {
    if (typeof skip !== 'boolean') throw new Error('Skip must be yes or no.');
    if (!canSkip(itemId)) throw new Error('Only staff rooms can be skipped.');
    update.skip = skip;
  }
  if (Object.keys(update.checks ?? {}).length === 0 && update.skip === undefined) throw new Error('Nothing to change.');
  return update;
}

/** Merge one item update into the state. Other items are never touched. */
export function mergeTourUpdate(state: TourState, update: TourUpdate, now = new Date().toISOString()): TourState {
  const prev = state.items[update.itemId];
  const next: TourItemProgress = { checks: { ...(prev?.checks || {}), ...(update.checks || {}) }, updatedAt: now };
  const skip = update.skip ?? prev?.skip;
  if (skip) next.skip = true;
  return { items: { ...state.items, [update.itemId]: next }, updatedAt: now };
}

/** Read a stored state defensively: drop anything that no longer matches the plans. */
export function normalizeTourState(value: unknown): TourState {
  const out = emptyTourState();
  if (!isPlainObject(value)) return out;
  if (typeof value.updatedAt === 'string') out.updatedAt = value.updatedAt;
  if (!isPlainObject(value.items)) return out;
  for (const [id, raw] of Object.entries(value.items)) {
    const allowed = allowedChecks(id);
    if (!allowed || !isPlainObject(raw)) continue;
    const checks: Record<string, boolean> = {};
    const rawChecks = isPlainObject(raw.checks) ? raw.checks : {};
    for (const c of allowed) if (typeof rawChecks[c.key] === 'boolean') checks[c.key] = rawChecks[c.key] as boolean;
    const item: TourItemProgress = { checks, updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '' };
    if (raw.skip === true && canSkip(id)) item.skip = true;
    out.items[id] = item;
  }
  return out;
}

/** True when every stored check is ticked (or a staff room is skipped). Units also need their model (pass modelDone). */
export function itemComplete(item: TourItem, level: number, progress: TourItemProgress | undefined, modelDone = false): boolean {
  if (item.kind === 'staff' && progress?.skip) return true;
  if (item.kind === 'unit' && !modelDone) return false;
  return checksFor(item.kind, level).every((c) => progress?.checks[c.key] === true);
}
export function floorComplete(floor: TourFloor, progress: TourItemProgress | undefined) {
  return checksFor('floor', floor.level).every((c) => progress?.checks[c.key] === true);
}

/** Plain words for a plan type like '2 BED PENT ADA-T'. */
export function describePlanType(planType?: string): string {
  if (!planType) return 'Apartment';
  const t = planType.toUpperCase();
  const size = t.startsWith('STUDIO') ? 'Studio' : t.startsWith('4 BED') ? '4-bed' : t.startsWith('2 BED') ? '2-bed' : planType;
  const kind = t.includes('PENT') ? ' penthouse' : t.startsWith('STUDIO') ? '' : ' apartment';
  const ada = t.match(/ADA-?([A-Z])?/);
  return `${size}${kind}${ada ? `, accessible (plans mark it ${ada[0]})` : ''}, per plans`;
}
export type PlanSize = '4-bed' | '2-bed' | 'studio' | 'other';
export const planSize = (planType?: string): PlanSize => {
  const t = (planType || '').toUpperCase();
  return t.startsWith('4 BED') ? '4-bed' : t.startsWith('2 BED') ? '2-bed' : t.startsWith('STUDIO') ? 'studio' : 'other';
};

export const KIND_WORDS: Record<TourItemKind, string> = {
  unit: 'Apartment',
  scan: 'Common room',
  staff: 'Staff room (ask first)',
  hallway: 'Hallway',
  plan: 'Utility room (comes from the plans)',
  stair: 'Stairs',
  elevator: 'Elevator',
};
