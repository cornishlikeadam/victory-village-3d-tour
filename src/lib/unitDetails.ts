// Unit details for the tour info cards: src/data/unitDetails.json, keyed by
// scene id ("sail-2106") and then by hotspot id from tour.json ("hs-2106-living").
// Every value cites a source key from the file's "sources" map. Anything without
// a source is unknown: null sizes, value "unknown". Unplaced items (counter, wall
// art) are listed but never carry a position.
// Pure module (no React, no JSON import) so node tests can import it directly.
import { ROOM_KEY } from './splatRegistry.ts';

export type DetailStatus = 'verified' | 'provisional' | 'unknown';
export const DETAIL_STATUSES: DetailStatus[] = ['verified', 'provisional', 'unknown'];

/** [width, depth, height]; null where the source gives nothing. */
export type Dims = [number | null, number | null, number | null];

export interface DetailSize { in: Dims; m: Dims; status: DetailStatus; source?: string; note?: string }
export interface DetailText { value: string; status: DetailStatus; source?: string; note?: string }

export interface DetailItem {
  id: string;
  name: string;
  qty: number;
  /** Same as size.status: how sure the measurements are. Finish carries its own status. */
  status: DetailStatus;
  size: DetailSize;
  finish: DetailText;
  source: string;
  note?: string;
}

export interface StopDetails {
  room: string;
  planRoomId?: string;
  roomSize?: { m: [number, number]; status: DetailStatus; source?: string; note?: string };
  flooring: DetailText;
  items: DetailItem[];
}

export interface UnplacedItem { id: string; name: string; status: DetailStatus; source: string; note?: string }

export interface UnitDetails {
  unit: string;
  building: string;
  floor?: number;
  drawingTag?: string;
  drawingType?: string;
  sheets?: Record<string, string>;
  beds?: number;
  source: string;
  note?: string;
  stops: Record<string, StopDetails>;
  unplaced: UnplacedItem[];
}

export interface UnitDetailsFile { sources: Record<string, string>; units: Record<string, UnitDetails> }

const IN_TO_M = 0.0254;
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStatus = (v: unknown): v is DetailStatus => (DETAIL_STATUSES as unknown[]).includes(v);
const isDims = (v: unknown): v is Dims =>
  Array.isArray(v) && v.length === 3 && v.every((x) => x === null || (typeof x === 'number' && Number.isFinite(x) && x > 0));
const HOTSPOT_KEY = /^hs-[0-9a-z][0-9a-z-]{0,63}$/;
const POSITION_FIELDS = ['position', 'x', 'y', 'cameraPose'];

/**
 * Checks the file. Bad items are dropped (the page never crashes) and each problem
 * comes back as one sentence naming the scene, stop and field. Pass `hotspotScenes`
 * (hotspot id -> scene id, from tour.json) to also check every stop key exists in the tour.
 */
export function validateUnitDetails(raw: unknown, hotspotScenes?: Map<string, string>): { details: UnitDetailsFile; errors: string[] } {
  const errors: string[] = [];
  const details: UnitDetailsFile = { sources: {}, units: {} };
  if (!isObj(raw)) return { details, errors: ['unitDetails.json must be an object keyed by scene id, e.g. { "sail-2106": { … } }.'] };

  if (isObj(raw.sources)) {
    for (const [k, v] of Object.entries(raw.sources)) if (isStr(v)) details.sources[k] = v;
  }
  if (Object.keys(details.sources).length === 0) errors.push('unitDetails.json "sources" must map source keys to file descriptions.');

  // "catalog:furn-desk" -> key "catalog" must be listed in "sources".
  const cites = (s: unknown) => isStr(s) && Object.prototype.hasOwnProperty.call(details.sources, s.split(':')[0]);
  const checkStatusSource = (label: string, o: { status?: unknown; source?: unknown }, bad: (m: string) => void) => {
    if (!isStatus(o.status)) { bad(`${label} "status" must be one of ${DETAIL_STATUSES.join(', ')}.`); return false; }
    if (o.status !== 'unknown' && !cites(o.source)) { bad(`${label} is ${o.status} but "source" does not cite a key from "sources".`); return false; }
    if (o.source !== undefined && !cites(o.source)) { bad(`${label} "source" does not cite a key from "sources".`); return false; }
    return true;
  };
  const checkText = (label: string, t: unknown, bad: (m: string) => void): t is DetailText => {
    if (!isObj(t) || !isStr(t.value)) { bad(`${label} needs a "value" (use "unknown" when no source states it).`); return false; }
    if (!checkStatusSource(label, t, bad)) return false;
    if ((t.status === 'unknown') !== (t.value === 'unknown')) { bad(`${label} value must be "unknown" exactly when status is unknown.`); return false; }
    return true;
  };

  for (const [sceneId, u] of Object.entries(raw)) {
    if (sceneId.startsWith('$') || sceneId === 'sources' || sceneId === 'version') continue;
    const where = `unitDetails.json "${sceneId}"`;
    if (!ROOM_KEY.test(sceneId)) { errors.push(`${where}: key must be a scene id like "sail-2106".`); continue; }
    if (!isObj(u) || !isStr(u.unit) || !isObj(u.stops)) { errors.push(`${where}: needs "unit" and "stops".`); continue; }
    if (!cites(u.source)) errors.push(`${where}: "source" does not cite a key from "sources".`);

    const stops: Record<string, StopDetails> = {};
    for (const [hsId, st] of Object.entries(u.stops)) {
      const at = `${where} stop "${hsId}"`;
      const bad = (m: string) => errors.push(`${at}: ${m}`);
      if (!HOTSPOT_KEY.test(hsId)) { bad('key must be a hotspot id like "hs-2106-living".'); continue; }
      if (hotspotScenes) {
        const owner = hotspotScenes.get(hsId);
        if (owner === undefined) { bad('no hotspot with this id in tour.json.'); continue; }
        if (owner !== sceneId) { bad(`hotspot belongs to scene "${owner}" in tour.json.`); continue; }
      }
      if (!isObj(st) || !isStr(st.room) || !Array.isArray(st.items)) { bad('needs "room" and "items".'); continue; }
      if (!checkText('"flooring"', st.flooring, bad)) continue;
      let roomSize: StopDetails['roomSize'];
      if (st.roomSize !== undefined) {
        const rs = st.roomSize as Record<string, unknown>;
        const ok = isObj(rs) && Array.isArray(rs.m) && rs.m.length === 2 && rs.m.every((x) => typeof x === 'number' && x > 0)
          && checkStatusSource('"roomSize"', rs, bad);
        if (ok) roomSize = rs as unknown as StopDetails['roomSize'];
        else bad('"roomSize" needs m [width, depth] in metres, a status and a source; dropped.');
      }

      const items: DetailItem[] = [];
      const seen = new Set<string>();
      for (const [i, raw] of (st.items as unknown[]).entries()) {
        const it = raw as Record<string, unknown>;
        const name = isObj(it) && isStr(it.id) ? it.id : `#${i}`;
        const ib = (m: string) => bad(`item "${name}": ${m}`);
        if (!isObj(it) || !isStr(it.id) || !isStr(it.name)) { ib('needs "id" and "name".'); continue; }
        if (seen.has(it.id)) { ib('duplicate id.'); continue; }
        if (!Number.isInteger(it.qty) || (it.qty as number) < 1) { ib('"qty" must be a whole number of at least 1.'); continue; }
        if (!cites(it.source)) { ib('"source" does not cite a key from "sources".'); continue; }
        const sz = it.size as Record<string, unknown>;
        if (!isObj(sz) || !isDims(sz.in) || !isDims(sz.m)) { ib('"size" needs in and m as [w, d, h] (positive numbers or null).'); continue; }
        if (!checkStatusSource('"size"', sz, ib)) continue;
        const known = sz.in.filter((x) => x !== null).length;
        if (sz.status === 'unknown' && known > 0) { ib('"size" is unknown but has numbers; give a source and status, or null them.'); continue; }
        if (sz.status !== 'unknown' && known === 0) { ib(`"size" is ${sz.status} but every dimension is null.`); continue; }
        let mismatch = false;
        for (let k = 0; k < 3; k++) {
          const a = (sz.in as Dims)[k], b = (sz.m as Dims)[k];
          if ((a === null) !== (b === null) || (a !== null && b !== null && Math.abs(a * IN_TO_M - b) > 0.003)) mismatch = true;
        }
        if (mismatch) { ib('"size" inches and metres disagree (or one is null and the other is not).'); continue; }
        if (!checkText('"finish"', it.finish, ib)) continue;
        if (it.status !== sz.status) { ib(`"status" must equal size.status ("${sz.status}").`); continue; }
        seen.add(it.id);
        items.push(it as unknown as DetailItem);
      }
      stops[hsId] = { ...(st as unknown as StopDetails), roomSize, items };
    }

    const unplaced: UnplacedItem[] = [];
    for (const [i, raw] of (Array.isArray(u.unplaced) ? u.unplaced : []).entries()) {
      const p = raw as Record<string, unknown>;
      const ub = (m: string) => errors.push(`${where} unplaced #${i}: ${m}`);
      if (!isObj(p) || !isStr(p.id) || !isStr(p.name)) { ub('needs "id" and "name".'); continue; }
      if (POSITION_FIELDS.some((f) => f in p)) { ub(`"${p.name}" is unplaced and must not carry a position.`); continue; }
      if (!isStatus(p.status) || !cites(p.source)) { ub('needs a status and a "source" citing a key from "sources".'); continue; }
      unplaced.push(p as unknown as UnplacedItem);
    }
    details.units[sceneId] = { ...(u as unknown as UnitDetails), stops, unplaced };
  }
  return { details, errors };
}

/** The card for one hotspot, or undefined when the file has nothing for it. */
export function getStopDetails(details: UnitDetailsFile, sceneId: string, hotspotId: string): StopDetails | undefined {
  return details.units[sceneId]?.stops[hotspotId];
}

const fmt = (d: Dims, unit: string) => d.every((x) => x === null) ? 'unknown' : `${d.map((x) => (x === null ? '?' : String(x))).join(' × ')} ${unit}`;

/** "38.5 × 84.5 × 46.5 in (0.978 × 2.146 × 1.181 m)", with "?" for dimensions no source gives. W × D × H. */
export function formatDims(size: DetailSize): string {
  if (size.status === 'unknown') return 'unknown';
  return `${fmt(size.in, 'in')} (${fmt(size.m, 'm')})`;
}
