// Counting furniture. Pure: the page, the pad panel, the sync script and the tests all use this one copy.
// The data file stores counts per drawn model and which model each room uses; every total is added up here,
// so a building can never disagree with its floors or a floor with its rooms.
import type { JourneyBuilding } from '../lib/journey.ts';

export const KINDS = [
  { id: 'bed', one: 'bed', many: 'beds' },
  { id: 'desk', one: 'desk', many: 'desks' },
  { id: 'chair', one: 'chair', many: 'chairs' },
  { id: 'storage', one: 'wardrobe or dresser', many: 'wardrobes and dressers' },
  { id: 'sofa', one: 'sofa', many: 'sofas' },
  { id: 'loveseat', one: 'loveseat', many: 'loveseats' },
  { id: 'armchair', one: 'armchair', many: 'armchairs' },
  { id: 'stool', one: 'bar stool', many: 'bar stools' },
  { id: 'table', one: 'dining table', many: 'dining tables' },
  { id: 'small', one: 'coffee or side table', many: 'coffee and side tables' },
  { id: 'media', one: 'media stand', many: 'media stands' },
  { id: 'nightstand', one: 'nightstand', many: 'nightstands' },
] as const;
export type KindId = (typeof KINDS)[number]['id'];
export type Counts = Partial<Record<KindId, number>>;

/** model: this room's own file. match: another room's file with the same layout. plan: drawn from the architect plan. */
export type Source = 'model' | 'match' | 'plan';
export const SOURCE_LABEL: Record<Source, string> = {
  model: 'counted in the model',
  match: 'from a matching room',
  plan: 'from the plan, not checked',
};
/** `otherLayout`: the room the count came from is listed under another layout name in the directory. */
export interface RoomSource { model: string; source: Source; from?: string; otherLayout?: boolean }
export interface FurnitureFile {
  models: Record<string, Counts>;
  rooms: Record<string, RoomSource>;
}
export interface CountRoom {
  id: string;
  number: string;
  building: JourneyBuilding;
  floor: number;
  /** What the directory says, to check the count against. */
  directoryBeds: number;
  counts: Counts;
  source: Source;
  from?: string;
  otherLayout?: boolean;
}

const PIECES: Array<[RegExp, KindId]> = [
  [/^Bed$/, 'bed'], [/^Desk$/, 'desk'], [/^(?:Chair|DiningChair)$/, 'chair'], [/^(?:Wardrobe|Dresser)$/, 'storage'], [/^Sofa$/, 'sofa'],
  [/^Loveseat$/, 'loveseat'], [/^Armchair$/, 'armchair'], [/^BarStool$/, 'stool'], [/^(?:Table|DiningTable|BistroTable|Bistro)$/, 'table'],
  [/^(?:CoffeeTable|Coffee|Side)$/, 'small'], [/^(?:Media|MediaStand)$/, 'media'], [/^Nightstand$/, 'nightstand'],
];
/** The piece a model part belongs to: "SailBed_1_Foot" is part of the bed "SailBed_1". */
export const kindOf = (name: string) => PIECES.find(([test]) => test.test(name.replace(/^Sail(?=[A-Z])/, '').split('_')[0]))?.[1];

/**
 * One piece of furniture is many named parts (frame, mattress, legs). A part's name
 * is always the piece's own name with more on the end, so only the shortest names count.
 */
export function countNames(names: string[]): Counts {
  const known = [...new Set(names)].filter((n) => kindOf(n) && n.includes('_')).sort((a, b) => a.length - b.length);
  const pieces: string[] = [];
  for (const name of known) if (!pieces.some((p) => name.startsWith(`${p}_`))) pieces.push(name);
  const counts: Counts = {};
  for (const name of pieces) { const kind = kindOf(name) as KindId; counts[kind] = (counts[kind] ?? 0) + 1; }
  return inOrder(counts);
}
const inOrder = (counts: Counts): Counts => Object.fromEntries(KINDS.flatMap(({ id }) => (counts[id] ? [[id, counts[id]]] : [])));

const MASTER: Record<string, KindId> = { bed: 'bed', desk: 'desk', chair: 'chair', wardrobe: 'storage', sofa: 'sofa', loveseat: 'loveseat', armchair: 'armchair', coffee: 'small', side: 'small', media: 'media', nightstand: 'nightstand' };
/** Counts from the piece list of a Surf master layout. A word nobody has placed yet stops the script. */
export function countMaster(kinds: string[]): Counts {
  const counts: Counts = {};
  for (const word of kinds) {
    const kind = MASTER[word];
    if (!kind) throw new Error(`Unknown piece in the Surf layouts: ${word}`);
    counts[kind] = (counts[kind] ?? 0) + 1;
  }
  return inOrder(counts);
}

export function joinRooms(file: FurnitureFile, units: Array<{ id: string; number: string; building: JourneyBuilding; floor: number; beds: number }>): CountRoom[] {
  return units.map((u) => {
    const at = file.rooms[u.id];
    const counts = at && file.models[at.model];
    if (!counts) throw new Error(`No furniture count for ${u.id}. Run scripts/sync-furniture.mjs.`);
    return { id: u.id, number: u.number, building: u.building, floor: u.floor, directoryBeds: u.beds, counts, source: at.source, ...(at.from ? { from: at.from } : {}), ...(at.otherLayout ? { otherLayout: true } : {}) };
  });
}
export function addUp(rooms: CountRoom[]): Record<KindId, number> {
  const total = Object.fromEntries(KINDS.map((k) => [k.id, 0])) as Record<KindId, number>;
  for (const room of rooms) for (const { id } of KINDS) total[id] += room.counts[id] ?? 0;
  return total;
}
export const floorsOf = (rooms: CountRoom[]) => {
  const floors = new Map<string, { building: JourneyBuilding; floor: number; rooms: CountRoom[] }>();
  for (const room of rooms) {
    const key = `${room.building}-${room.floor}`;
    if (!floors.has(key)) floors.set(key, { building: room.building, floor: room.floor, rooms: [] });
    floors.get(key)?.rooms.push(room);
  }
  return [...floors.values()];
};
export const bySource = (rooms: CountRoom[]) => (['model', 'match', 'plan'] as Source[]).map((source) => ({ source, rooms: rooms.filter((r) => r.source === source).length })).filter((s) => s.rooms);
export const bedMismatches = (rooms: CountRoom[]) => rooms.filter((r) => (r.counts.bed ?? 0) !== r.directoryBeds);

/** `matched` rooms were confirmed on site through Room Check, so "not checked" would be wrong for them. */
export const sourceText = (room: CountRoom, matched = false) => (room.source === 'match' ? `from a matching room, ${room.from}${room.otherLayout ? ' (the directory names its layout differently)' : ''}` : room.source === 'plan' && matched ? 'from the plan, matched on site' : SOURCE_LABEL[room.source]);

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const NAMES: Record<JourneyBuilding, string> = { sand: 'Sand', sail: 'Sail', surf: 'Surf' };
const lines = (total: Record<KindId, number>) => KINDS.filter((k) => total[k.id]).map((k) => `${cap(k.many)}: ${total[k.id].toLocaleString('en-US')}`);

export function asText(rooms: CountRoom[], title: string): string {
  const floors = floorsOf(rooms);
  const out = [`Furniture, ${title}`, `${rooms.length} rooms`, ...lines(addUp(rooms)), ''];
  for (const { building, floor, rooms: on } of floors) {
    const t = addUp(on);
    out.push(`${NAMES[building]} floor ${floor}: ${on.length} rooms, ${KINDS.filter((k) => t[k.id]).map((k) => `${t[k.id]} ${t[k.id] === 1 ? k.one : k.many}`).join(', ')}`);
  }
  out.push('', 'Where the counts come from:', ...bySource(rooms).map((s) => `${s.rooms} rooms ${SOURCE_LABEL[s.source]}`));
  const wrong = bedMismatches(rooms);
  if (wrong.length) out.push('', 'Beds that do not match the directory:', ...wrong.map((r) => `${NAMES[r.building]} ${r.number}: ${r.counts.bed ?? 0} drawn, ${r.directoryBeds} in the directory`));
  return out.join('\n');
}
export function asCsv(rooms: CountRoom[], matched: Set<string> = new Set()): string {
  const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const rows = rooms.map((r) => [NAMES[r.building], r.floor, r.number, ...KINDS.map((k) => r.counts[k.id] ?? 0), r.directoryBeds, sourceText(r, matched.has(r.number))]);
  return `${[['Building', 'Floor', 'Room', ...KINDS.map((k) => cap(k.many)), 'Beds in the directory', 'Where the count comes from'], ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
