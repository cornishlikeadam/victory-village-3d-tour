// Looks things up in the records this site holds and says where each answer comes from.
// Pure: every record comes in as an argument, so the answers can be tested.
import { evalCell } from '../ops/formula.ts';
import { estimateCompletion, STATUS_LABEL, type MaintenanceTask } from '../lib/maintenance.ts';
import { BUILDING_NAMES, towerHash, type JourneyBuilding } from '../lib/journey.ts';
import type { ResidentRecord } from '../lib/residents.ts';
import type { ContactRecord, OpsState } from '../ops/types.ts';
import { feet, plural, type Directory, type Unit } from '../pad/directory.ts';
import { addUp, KINDS, SOURCE_LABEL, type CountRoom } from '../furniture/counts.ts';
import { ask } from '../progress/ask.ts';
import { dayWords, STATE_WORDS, STATES, tally, type RoomLight } from '../progress/progress.ts';
import { isNowhere, readQuestion, TOPICS, type Part, type Place, type Question, type TopicId } from './parse.ts';

/** Where an answer comes from. Said on every answer, so a made-up name is never taken for a real one. */
export type Origin = 'record' | 'device' | 'sample' | 'simulated' | 'none';
export const ORIGIN_WORDS: Record<Origin, string> = { record: 'Site record', device: 'Saved on this device', sample: 'Sample data', simulated: 'Simulated', none: 'Not recorded' };
export interface Source { origin: Origin; label: string; href?: string }
export interface Row { cells: string[]; href?: string }
export interface Section {
  /** Rooms whose sample residents can be written to. Only when the wiki holds the sample roster. */
  outreachRooms?: string[];
  topic: TopicId;
  title: string;
  /** The answer in a sentence or two. */
  text: string;
  columns?: string[];
  rows?: Row[];
  /** How many rows there are when not all are shown. */
  total?: number;
  bars?: { label: string; value: number; words: string }[];
  note?: string;
  sources: Source[];
}
export interface CameraFact { id: string; name: string; building: JourneyBuilding; floor: number; /** On the visitor's wall, in this order. */ onWall: boolean; perHour: number }
export interface Facts {
  /** 2026-12-28 */
  today: string;
  dir: Directory;
  addresses: Record<JourneyBuilding, string>;
  lights: RoomLight[];
  furniture: CountRoom[];
  /** The 3D file each room uses, by room number. */
  files: Record<string, string>;
  repairs: MaintenanceTask[];
  /** Room number and the day it was marked as checked on this device. */
  marks: Record<string, string>;
  /** Room ids with a furniture layout saved on this device. */
  arranged: string[];
  walkthroughs: ReadonlySet<string>;
  ops: OpsState;
  pages: { title: string; hint: string; hash: string; words: string }[];
  cameras?: CameraFact[];
  residents?: ResidentRecord[];
}

const SHOWN = 12;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const spent = (minutes: number) => { const m = Math.round(minutes), h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
const lasted = (days: number) => (days < 1 / 24 ? 'under an hour' : days < 1 ? plural(Math.round(days * 24), 'hour') : plural(Math.round(days * 10) / 10, 'day'));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayText = (iso: string) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : 'No date'; };
const clock = (hour: number) => `${((hour + 11) % 12) + 1} ${hour % 24 < 12 ? 'AM' : 'PM'}`;
const full = (u: Unit) => `${BUILDING_NAMES[u.building]} ${u.number}`;
const roomHref = (u: Unit) => towerHash({ building: u.building, floor: u.floor, view: u.hasModel ? 'room' : 'hall', roomId: u.id });
const area = (u: Unit) => u.layout.spaces.reduce((sum, s) => sum + s.lengthIn * s.widthIn, 0) / 144;

const RECORD = { directory: { origin: 'record', label: 'Room directory', href: '#/map' }, models: { origin: 'record', label: '3D model list', href: '#/data' }, furniture: { origin: 'record', label: 'Furniture counts', href: '#/furniture' }, progress: { origin: 'record', label: 'Progress', href: '#/progress' } } satisfies Record<string, Source>;
const DEVICE: Source = { origin: 'device', label: 'Maintenance map', href: '#/maintenance' };
const opsSource = (f: Facts, label: string, tab: string): Source => ({ origin: f.ops.isSample ? 'sample' : 'device', label, href: tab ? `#/ops/${tab}` : '#/ops' });

/* ---------- places ---------- */

export function unitsIn(place: Place, dir: Directory): Unit[] {
  return dir.units.filter((u) => (place.rooms.length ? place.rooms.includes(u.number)
    : (!place.buildings.length || place.buildings.includes(u.building)) && (!place.floors.length || place.floors.includes(u.floor))));
}
export function placeWords(place: Place, dir: Directory): string {
  if (place.rooms.length) return list(place.rooms.map((n) => { const u = dir.byNumber.get(n); return u ? full(u) : n; }));
  const where = place.buildings.length ? list(place.buildings.map((b) => BUILDING_NAMES[b])) : '';
  const floors = place.floors.length ? `floor${place.floors.length > 1 ? 's' : ''} ${list(place.floors.map(String))}` : '';
  return [where, floors].filter(Boolean).join(' ') || 'Victory Village';
}
interface Spot { room?: string; building?: JourneyBuilding | 'all'; floor?: number }
function inside(place: Place, spot: Spot, dir: Directory): boolean {
  if (isNowhere(place)) return true;
  const unit = spot.room ? dir.byNumber.get(spot.room) : undefined;
  if (place.rooms.length) return Boolean(spot.room && place.rooms.includes(spot.room));
  const building = unit?.building ?? spot.building, floor = unit?.floor ?? spot.floor;
  return (!place.buildings.length || building === 'all' || (building !== undefined && place.buildings.includes(building))) && (!place.floors.length || (floor !== undefined && place.floors.includes(floor)));
}

/* ---------- everything that has happened, in one list ---------- */

type Kind = 'Repair' | 'Inspection' | 'Cost' | 'Part used' | 'Note' | 'Message' | 'Project task' | 'Hours' | 'Model' | 'Checked' | 'Layout';
export interface Happening extends Spot { day: string; kind: Kind; text: string; status?: string; /** Still to do. */ open?: boolean; trade?: string; source: Source }
const TRADES: [RegExp, string][] = [
  [/plumb|sink|leak|drip|trap|toilet|shower|drain|water|caulk/i, 'Plumbing'], [/hvac|airflow|cooling|\bac\b|filter|thermostat|\bvent\b|heat/i, 'HVAC'], [/electric|light|outlet|power|gfci|led\b/i, 'Electrical'],
  [/paint|scuff|wall|latch|door hardware/i, 'Paint & walls'], [/desk|chair|sofa|wardrobe|bed\b|furniture|drawer/i, 'Furniture'], [/clean|disinfect/i, 'Cleaning'], [/fridge|stove|microwave|appliance/i, 'Appliance'],
];
const tradeOf = (text: string) => TRADES.find(([sign]) => sign.test(text))?.[1];
const numbersIn = (text: string, dir: Directory) => [...new Set(text.match(/\b\d{4}\b/g) ?? [])].filter((n) => dir.byNumber.has(n));

export function happenings(f: Facts): Happening[] {
  const { ops, dir } = f;
  const out: Happening[] = [];
  const site = (id: string) => ops.properties.find((p) => p.id === id)?.building;
  for (const t of f.repairs) out.push({ day: t.createdAt.slice(0, 10), kind: 'Repair', room: t.roomId.replace(/^\D+/, ''), building: t.building, floor: t.floor, text: `${t.category}: ${t.note || 'no note'}`, status: STATUS_LABEL[t.status], open: t.status !== 'done', trade: t.category, source: DEVICE });
  for (const i of ops.inspections) out.push({ day: i.date, kind: 'Inspection', room: i.roomNumber, building: i.building, floor: i.floor, text: i.notes, status: { ready: 'Ready', touchup: 'Needs touch-up', hold: 'On hold' }[i.status], open: i.status !== 'ready', trade: i.status === 'ready' ? undefined : tradeOf(i.notes), source: opsSource(f, 'Inspections', '') });
  for (const l of ops.ledger) out.push({ day: l.date, kind: 'Cost', room: l.roomNumber, building: site(l.propertyId), text: `${l.description}, ${money(l.amount)}`, status: l.status === 'open' ? 'Not paid yet' : 'Paid', source: opsSource(f, 'Ledger', '') });
  for (const m of ops.movements) if (m.roomNumber) out.push({ day: m.at, kind: 'Part used', room: m.roomNumber, text: `${m.itemName}. ${m.note}`, source: opsSource(f, 'Stock moves', 'inventory') });
  for (const p of ops.projects) for (const t of p.tasks) out.push({ day: p.updatedAt, kind: 'Project task', room: t.roomNumber, building: p.building, text: t.title, status: { planned: 'Planned', doing: 'In progress', review: 'In review', done: 'Done' }[t.status], open: t.status !== 'done', trade: tradeOf(`${t.title} ${t.tags.join(' ')}`), source: opsSource(f, p.name, 'projects') });
  for (const page of ops.notePages) for (const c of page.cards) out.push({ day: c.updatedAt, kind: 'Note', room: c.roomRef, text: `${c.title}. ${c.body}`, status: c.done ? 'Done' : undefined, source: opsSource(f, 'Notes', 'notes') });
  for (const m of ops.messages) {
    const channel = ops.channels.find((c) => c.id === m.channelId);
    for (const room of m.roomRef ? [m.roomRef] : numbersIn(m.body, dir)) out.push({ day: m.createdAt.slice(0, 10), kind: 'Message', room, building: channel?.building, text: `${m.author}: ${m.body}`, source: opsSource(f, 'Teamchat', 'comms') });
  }
  for (const t of ops.timeEntries) for (const room of numbersIn(`${t.taskLabel} ${t.notes}`, dir)) out.push({ day: t.date, kind: 'Hours', room, text: `${t.personName}, ${t.taskLabel}, ${spent(t.minutes)} in all`, source: opsSource(f, 'Time tracking', 'time') });
  for (const r of f.lights) if (r.day) out.push({ day: String(r.day).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3'), kind: 'Model', room: r.number, text: r.estimate ? 'Current 3D file added, drawn from the floor plan' : 'Current 3D file added', source: RECORD.models });
  for (const [room, when] of Object.entries(f.marks)) if (dir.byNumber.has(room)) out.push({ day: when.slice(0, 10), kind: 'Checked', room, text: 'Marked as checked in person', source: { origin: 'device', label: 'Progress', href: '#/progress' } });
  for (const id of f.arranged) { const u = dir.byId.get(id); if (u) out.push({ day: '', kind: 'Layout', room: u.number, text: 'A furniture layout of your own is saved', source: { origin: 'device', label: 'Arrange', href: `${roomHref(u)}?tool=arrange` } }); }
  return out.sort((a, b) => b.day.localeCompare(a.day));
}
const sourcesOf = (events: { source: Source }[]): Source[] => events.map((e) => e.source).filter((s, i, all) => all.findIndex((o) => o.label === s.label && o.origin === s.origin) === i).slice(0, 5);
const eventRows = (events: Happening[], dir: Directory): Row[] => events.slice(0, SHOWN).map((e) => {
  const u = e.room ? dir.byNumber.get(e.room) : undefined;
  return { cells: [e.day ? dayText(e.day) : 'No date', u ? full(u) : e.room ?? (e.building && e.building !== 'all' ? BUILDING_NAMES[e.building] : 'All'), e.text, e.status ?? e.kind], href: e.source.href };
});
const EVENT_COLUMNS = ['When', 'Where', 'What', 'Status'];

/* ---------- the answers ---------- */

type Answerer = (f: Facts, part: Part, q: Question) => Omit<Section, 'topic'>;
const recent = <T extends { day: string }>(events: T[], q: Question) => (q.since ? events.filter((e) => e.day >= q.since!) : events);
const during = (q: Question) => (q.sinceWords ? ` in ${q.sinceWords}` : '');
const nothing = (title: string, text: string, sources: Source[]): Omit<Section, 'topic'> => ({ title, text, sources });
const bars = (pairs: [string, number][], words: (n: number) => string = String) => pairs.filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value, words: words(value) }));
const tallyBy = <T,>(items: T[], key: (item: T) => string | undefined): [string, number][] => { const m = new Map<string, number>(); for (const i of items) { const k = key(i); if (k) m.set(k, (m.get(k) ?? 0) + 1); } return [...m]; };

const furnitureWords = (rooms: CountRoom[]) => { const t = addUp(rooms); return list(KINDS.filter((k) => t[k.id]).map((k) => plural(t[k.id], k.one, k.many))); };
const lightOf = (f: Facts, u: Unit) => f.lights.find((r) => r.id === u.id);

const about: Answerer = (f, { place }) => {
  const units = unitsIn(place, f.dir), where = placeWords(place, f.dir);
  if (place.rooms.length === 1 && units[0]) {
    const u = units[0], state = lightOf(f, u)?.state ?? 'none';
    const count = f.furniture.find((r) => r.id === u.id);
    return {
      title: full(u),
      text: `${u.layoutName}, floor ${u.floor}, with ${plural(u.beds, 'bed')} and ${plural(u.baths, 'bathroom')}. ${STATE_WORDS[state].means}`,
      columns: ['Part of the room', 'Size'],
      rows: [...u.layout.spaces.map((s) => ({ cells: [s.label, `${feet(s.lengthIn)} by ${feet(s.widthIn)}`] })), ...(count ? [{ cells: ['Furniture', cap(furnitureWords([count]))], href: '#/furniture' }] : []), { cells: ['See it', 'Open the room'], href: roomHref(u) }],
      note: u.layout.measuredIn === u.number ? 'Sizes were measured in this room.' : 'Sizes are the record for this layout, not a measurement of this one room.',
      sources: [RECORD.directory, RECORD.furniture, RECORD.models],
    };
  }
  const beds = units.reduce((n, u) => n + u.beds, 0);
  return {
    title: where,
    text: `${plural(units.length, 'room')} and ${plural(beds, 'bed')}.${place.buildings.length === 1 && !place.floors.length ? ` The address is ${f.addresses[place.buildings[0]]}.` : ''}`,
    bars: bars(tallyBy(units, (u) => u.layoutName), (n) => plural(n, 'room')),
    sources: [RECORD.directory],
  };
};

const fileKind = (file = '') => file.replace(/[-_](?:left|right|clean|mirrored)(?=[-_.])/gi, '');
const similar: Answerer = (f, { place }) => {
  const me = f.dir.byNumber.get(place.rooms[0] ?? '');
  if (!me) return nothing('Similar rooms', 'Say which room, such as “rooms similar to 3307”, and I will list the closest ones.', [RECORD.directory]);
  const count = (u: Unit) => f.furniture.find((r) => r.id === u.id)?.counts ?? {};
  const mine = count(me), myFile = f.files[me.number];
  const pool = f.dir.units.filter((u) => u.id !== me.id && (!place.buildings.length || place.buildings.includes(u.building)) && (!place.floors.length || place.floors.includes(u.floor)));
  const ranked = pool.map((u) => {
    const theirs = count(u), file = f.files[u.number];
    const off = KINDS.reduce((n, k) => n + Math.abs((mine[k.id] ?? 0) - (theirs[k.id] ?? 0)), 0);
    const same = u.layoutKey === me.layoutKey, twin = Boolean(file && file === myFile), mirror = Boolean(!twin && file && myFile && fileKind(file) === fileKind(myFile));
    const stacked = u.building === me.building && u.number.slice(-2) === me.number.slice(-2);
    const score = (same ? 50 : 0) + (twin ? 24 : mirror ? 16 : 0) + (u.beds === me.beds ? 14 : -8 * Math.abs(u.beds - me.beds)) + (u.baths === me.baths ? 5 : 0)
      - off * 2 - Math.abs(area(u) - area(me)) / 40 + (u.building === me.building ? 6 : 0) + (stacked ? 5 : 0) - Math.abs(u.floor - me.floor) * 0.5;
    const why = [same ? 'same layout' : u.beds === me.beds ? `also ${plural(u.beds, 'bed')}` : `${plural(u.beds, 'bed')} instead of ${me.beds}`, twin ? 'same 3D model' : mirror ? 'mirror image' : '', off ? `${plural(off, 'piece')} of furniture different` : 'same furniture', stacked ? (Math.abs(u.floor - me.floor) === 1 ? `directly ${u.floor > me.floor ? 'above' : 'below'}` : 'same spot on another floor') : ''];
    return { u, score, why: cap(why.filter(Boolean).join(', ')) };
  }).sort((a, b) => b.score - a.score || Number(a.u.number) - Number(b.u.number));
  const twins = pool.filter((u) => u.layoutKey === me.layoutKey).length;
  return {
    title: `Rooms like ${full(me)}`,
    text: ranked.length ? `${full(ranked[0].u)} is the closest. ${twins ? `${plural(twins, 'other room')} ${twins === 1 ? 'has' : 'have'} the same layout, ${me.layoutName.toLowerCase()}.` : 'No other room here has exactly the same layout.'}` : 'No other room fits that.',
    columns: ['Room', 'Why it is close'], rows: ranked.slice(0, 8).map(({ u, why }) => ({ cells: [full(u), why], href: roomHref(u) })),
    note: 'Ranked by layout, 3D model, beds, furniture and size.', sources: [RECORD.directory, RECORD.furniture, RECORD.models],
  };
};

const compare: Answerer = (f, { place }) => {
  const units = place.rooms.map((n) => f.dir.byNumber.get(n)).filter((u): u is Unit => Boolean(u)).slice(0, 4);
  if (units.length < 2) {
    const names = place.buildings.length > 1 ? place.buildings : (['sand', 'sail', 'surf'] as JourneyBuilding[]);
    const of = (b: JourneyBuilding) => unitsIn({ ...place, rooms: [], buildings: [b] }, f.dir);
    const row = (label: string, get: (b: JourneyBuilding) => string): Row => ({ cells: [label, ...names.map(get)] });
    return {
      title: `${list(names.map((b) => BUILDING_NAMES[b]))} side by side`, text: units.length ? `Name a second room to compare with ${full(units[0])}. These are the buildings.` : 'Name two rooms to compare them. These are the buildings.',
      columns: ['', ...names.map((b) => BUILDING_NAMES[b])],
      rows: [row('Rooms', (b) => String(of(b).length)), row('Beds', (b) => String(of(b).reduce((n, u) => n + u.beds, 0))), row('Floors', (b) => String(new Set(of(b).map((u) => u.floor)).size)), row('Layouts', (b) => [...new Set(of(b).map((u) => u.layoutName))].join(', '))],
      sources: [RECORD.directory],
    };
  }
  const row = (label: string, get: (u: Unit) => string): Row => ({ cells: [label, ...units.map(get)] });
  const count = (u: Unit) => f.furniture.filter((r) => r.id === u.id);
  const rows = [
    row('Layout', (u) => u.layoutName), row('Beds', (u) => String(u.beds)), row('Bathrooms', (u) => String(u.baths)), row('Floor', (u) => String(u.floor)), row('Recorded floor space', (u) => `${Math.round(area(u))} sq ft`),
    row('Largest space', (u) => { const s = [...u.layout.spaces].sort((a, b) => b.lengthIn * b.widthIn - a.lengthIn * a.widthIn)[0]; return `${feet(s.lengthIn)} by ${feet(s.widthIn)}`; }),
    row('Furniture', (u) => cap(furnitureWords(count(u)))), row('3D model', (u) => STATE_WORDS[lightOf(f, u)?.state ?? 'none'].name),
  ];
  const same = rows.filter((r) => new Set(r.cells.slice(1)).size === 1).map((r) => r.cells[0].toLowerCase());
  return { title: list(units.map(full)), text: same.length ? `They share the same ${list(same)}.` : 'They differ in everything on file.', columns: ['', ...units.map(full)], rows, note: 'Floor space adds up the sizes on file for each layout.', sources: [RECORD.directory, RECORD.furniture, RECORD.progress] };
};

const count: Answerer = (f, { place, text }) => {
  const broken = new Set(f.repairs.filter((t) => t.status !== 'done').map((t) => t.roomId.replace(/^\D+/, '')));
  // The Progress page already reads beds, layouts, corners and check states, so the same reader is used here.
  const found = ask(text, f.lights, { repairs: broken, walkthroughs: f.walkthroughs });
  const here = new Set(unitsIn(place, f.dir).map((u) => u.id));
  const rooms = (found.understood.length ? found.rooms : f.lights).filter((r) => here.has(r.id));
  const beds = rooms.reduce((n, r) => n + r.beds, 0), baths = rooms.reduce((n, r) => n + r.baths, 0);
  const units = rooms.map((r) => f.dir.byId.get(r.id)!);
  const byFloor = place.buildings.length === 1 || place.floors.length > 0;
  return {
    title: found.understood.length ? found.understood.join(', ') : placeWords(place, f.dir),
    text: rooms.length ? `${plural(rooms.length, 'room')}, with ${plural(beds, 'bed')} and ${plural(baths, 'bathroom')}.` : 'No room fits all of that.',
    ...(rooms.length > 1 ? { bars: bars(tallyBy(units, (u) => (byFloor ? `${BUILDING_NAMES[u.building]} floor ${u.floor}` : BUILDING_NAMES[u.building])), (n) => plural(n, 'room')) } : {}),
    columns: ['Room', 'Layout', '3D model'], rows: rooms.slice(0, SHOWN).map((r, i) => ({ cells: [full(units[i]), r.layoutName, STATE_WORDS[r.state].name], href: roomHref(units[i]) })), total: rooms.length,
    sources: [RECORD.directory, RECORD.progress],
  };
};

const size: Answerer = (f, { place, text }) => {
  if (place.rooms.length === 1) { const a = about(f, { place, text }, {} as Question), u = f.dir.byNumber.get(place.rooms[0])!; return { ...a, title: `${full(u)} sizes`, text: `The spaces on file add up to about ${Math.round(area(u))} square feet.`, rows: a.rows?.slice(0, u.layout.spaces.length) }; }
  const units = unitsIn(place, f.dir), least = /\bsmall/.test(text);
  const kinds = [...new Map(units.map((u) => [u.layoutKey, u])).values()].sort((a, b) => (area(b) - area(a)) * (least ? -1 : 1));
  if (!kinds.length) return nothing('Room sizes', 'No room fits that.', [RECORD.directory]);
  return {
    title: `Room sizes, ${placeWords(place, f.dir)}`,
    text: `The ${least ? 'smallest' : 'largest'} on file is the ${kinds[0].layoutName.toLowerCase()} in ${BUILDING_NAMES[kinds[0].building]}, about ${Math.round(area(kinds[0]))} square feet.`,
    columns: ['Layout', 'Floor space', 'Rooms'], rows: kinds.map((u) => ({ cells: [`${BUILDING_NAMES[u.building]}, ${u.layoutName}`, `${Math.round(area(u))} sq ft`, String(units.filter((o) => o.layoutKey === u.layoutKey).length)] })),
    note: 'Sizes are kept for each layout. Floor space adds up its listed spaces, without halls and closets.', sources: [RECORD.directory],
  };
};

const PIECES: [RegExp, string][] = [[/\bbeds?\b|\bmattress/, 'bed'], [/\bdesks?\b/, 'desk'], [/\barmchairs?\b/, 'armchair'], [/\bchairs?\b/, 'chair'], [/\bwardrobes?\b|\bdressers?\b|\bclosets?\b/, 'storage'], [/\bsofas?\b|\bcouch/, 'sofa'], [/\bloveseats?\b/, 'loveseat'], [/\bstools?\b/, 'stool'], [/\bcoffee tables?\b|\bside tables?\b/, 'small'], [/\btables?\b/, 'table'], [/\bnightstands?\b/, 'nightstand']];
const furniture: Answerer = (f, { place, text }) => {
  const here = new Set(unitsIn(place, f.dir).map((u) => u.id)), rooms = f.furniture.filter((r) => here.has(r.id));
  const id = PIECES.find(([sign]) => sign.test(text))?.[1], kind = KINDS.find((k) => k.id === id), total = addUp(rooms), where = placeWords(place, f.dir);
  const guess = rooms.filter((r) => r.source === 'plan').length;
  return {
    title: `${kind ? cap(kind.many) : 'Furniture'}, ${where}`,
    text: kind ? `${plural(total[kind.id], kind.one, kind.many)} in ${plural(rooms.length, 'room')}.` : `${plural(KINDS.reduce((n, k) => n + total[k.id], 0), 'piece')} in ${plural(rooms.length, 'room')}.`,
    bars: kind && rooms.length > 1 ? bars([...rooms.reduce((m, r) => { const key = place.buildings.length === 1 ? `Floor ${r.floor}` : BUILDING_NAMES[r.building]; return m.set(key, (m.get(key) ?? 0) + (r.counts[kind.id] ?? 0)); }, new Map<string, number>())]) : bars(KINDS.map((k) => [cap(k.many), total[k.id]])),
    ...(guess ? { note: `${plural(guess, 'room')} ${guess === 1 ? 'is' : 'are'} counted ${SOURCE_LABEL.plan}.` } : {}), sources: [RECORD.furniture],
  };
};

const checks: Answerer = (f, { place }) => {
  const here = new Set(unitsIn(place, f.dir).map((u) => u.id)), rooms = f.lights.filter((r) => here.has(r.id)), t = tally(rooms);
  const left = rooms.filter((r) => r.state !== 'checked').sort((a, b) => STATES.indexOf(b.state) - STATES.indexOf(a.state));
  return {
    title: `Checked in person, ${placeWords(place, f.dir)}`, text: `${t.checked} of ${plural(t.rooms, 'room')} ${t.checked === 1 ? 'is' : 'are'} marked as checked on this device. ${plural(t.plan, 'room')} ${t.plan === 1 ? 'is' : 'are'} still drawn from the plan only.`,
    bars: STATES.filter((s) => t[s]).map((s) => ({ label: STATE_WORDS[s].name, value: t[s], words: plural(t[s], 'room') })),
    columns: ['Still to check', '3D model'], rows: left.slice(0, 8).map((r) => ({ cells: [`${BUILDING_NAMES[r.building]} ${r.number}`, STATE_WORDS[r.state].name], href: roomHref(f.dir.byId.get(r.id)!) })), total: left.length,
    sources: [RECORD.progress, { origin: 'device', label: 'Your check marks', href: '#/progress' }],
  };
};

const history: Answerer = (f, { place }, q) => {
  const all = recent(happenings(f).filter((e) => inside(place, e, f.dir)), q), where = placeWords(place, f.dir);
  // For a whole building, one line per finished model would bury everything else.
  const events = place.rooms.length ? all : all.filter((e) => e.kind !== 'Model');
  if (!events.length) return nothing(`History of ${where}`, `Nothing is on file for ${where}${during(q)}.`, [DEVICE, opsSource(f, 'Operations', '')]);
  const open = events.filter((e) => e.open).length;
  return { title: `History of ${where}`, text: `${plural(events.length, 'entry', 'entries')} on file${during(q)}${open ? `, ${open} still open` : ''}. The latest is from ${dayText(events[0].day)}.`, columns: EVENT_COLUMNS, rows: eventRows(events, f.dir), total: events.length, sources: sourcesOf(events) };
};

const upkeep = (f: Facts) => happenings(f).filter((e) => e.kind === 'Repair' || (e.trade && (e.kind === 'Inspection' || e.kind === 'Project task')));
const repairs: Answerer = (f, { place, text }, q) => {
  const trade = tradeOf(text), open = recent(upkeep(f).filter((e) => e.open && inside(place, e, f.dir) && (!trade || e.trade === trade)), q), where = placeWords(place, f.dir);
  if (!open.length) return nothing(`Repairs to do, ${where}`, `No open repair is on file for ${where}${during(q)}.`, [DEVICE, opsSource(f, 'Operations', '')]);
  return { ...(f.residents ? { outreachRooms: [...new Set(open.flatMap((e) => e.room ? [f.dir.byNumber.get(e.room)?.id].filter((id): id is string => Boolean(id)) : []))] } : {}), title: `Repairs to do, ${where}`, text: `${plural(open.length, 'thing')} still to do in ${plural(new Set(open.map((e) => e.room).filter(Boolean)).size, 'room')}.`, bars: bars(tallyBy(open, (e) => e.trade)), columns: EVENT_COLUMNS, rows: eventRows(open, f.dir), total: open.length, note: 'One repair can appear more than once when an inspection, a project and the maintenance map all mention it.', sources: sourcesOf(open) };
};
function commonest(kinds: { label: string; value: number }[]): string {
  const top = kinds.filter((k) => k.value === kinds[0].value), names = cap(list(top.map((k) => (k.label === 'HVAC' ? k.label : k.label.toLowerCase()))));
  return top.length > 1 ? `${names} come up most, ${plural(kinds[0].value, 'time')} each.` : `${names} comes up most, ${plural(kinds[0].value, 'time')}.`;
}
const problems: Answerer = (f, { place }, q) => {
  const all = recent(upkeep(f).filter((e) => inside(place, e, f.dir)), q), where = placeWords(place, f.dir);
  if (!all.length) return nothing(`Past problems, ${where}`, `No maintenance problem is on file for ${where}${during(q)}.`, [DEVICE, opsSource(f, 'Operations', '')]);
  const kinds = bars(tallyBy(all, (e) => e.trade)), rooms = tallyBy(all, (e) => e.room).sort((a, b) => b[1] - a[1]);
  const top = rooms[0] && f.dir.byNumber.get(rooms[0][0]);
  return { title: `Problems on file, ${where}`, text: `${plural(all.length, 'record')}.${kinds.length ? ` ${commonest(kinds)}` : ''}${!place.rooms.length && top ? ` ${full(top)} comes up most, ${plural(rooms[0][1], 'time')}.` : ''}`, bars: kinds, columns: EVENT_COLUMNS, rows: eventRows(all, f.dir), total: all.length, sources: sourcesOf(all) };
};
const inspections: Answerer = (f, { place }, q) => {
  const all = recent(happenings(f).filter((e) => e.kind === 'Inspection' && inside(place, e, f.dir)), q), source = opsSource(f, 'Inspections', '');
  if (!all.length) return nothing('Inspections', `No inspection is on file for ${placeWords(place, f.dir)}${during(q)}.`, [source]);
  return { title: `Inspections, ${placeWords(place, f.dir)}`, text: `${plural(all.length, 'inspection')}, ${all.filter((e) => e.open).length} with something left to fix.`, bars: bars(tallyBy(all, (e) => e.status)), columns: EVENT_COLUMNS, rows: eventRows(all, f.dir), total: all.length, sources: [source] };
};

const duration: Answerer = (f, { place }) => {
  const done = f.repairs.filter((t) => t.status === 'done' && inside(place, { room: t.roomId.replace(/^\D+/, ''), building: t.building, floor: t.floor }, f.dir)).map((t) => ({ t, days: (Date.parse(t.updatedAt) - Date.parse(t.createdAt)) / 86_400_000 })).filter(({ days }) => days >= 0);
  const mean = done.reduce((n, d) => n + d.days, 0) / done.length;
  const projects = f.ops.projects.filter((p) => isNowhere(place) || inside({ ...place, rooms: [], floors: [] }, { building: p.building }, f.dir));
  const time = (id: string) => f.ops.timeEntries.filter((t) => t.projectId === id).reduce((n, t) => n + t.minutes, 0);
  const tracked = projects.map((p) => time(p.id)).filter(Boolean), average = tracked.reduce((a, b) => a + b, 0) / tracked.length;
  const open = f.repairs.filter((t) => t.status !== 'done');
  return {
    title: 'How long work takes',
    text: `${done.length ? `A repair takes ${lasted(mean)} on average from logging it to marking it done, over ${plural(done.length, 'finished repair')} on this device.` : 'No repair has been finished on this device yet, so there is no average for repairs.'} ${projects.length ? 'Projects do not keep a finish date, so a true project average cannot be worked out yet.' : ''}${tracked.length ? ` The hours logged so far come to ${spent(average)} per project.` : ''}`,
    columns: ['Project', 'Tasks done', 'Hours logged', 'Next due'],
    rows: projects.map((p) => { const next = p.milestones.filter((m) => !m.done).sort((a, b) => a.due.localeCompare(b.due))[0]; return { cells: [p.name, `${p.tasks.filter((t) => t.status === 'done').length} of ${p.tasks.length}`, time(p.id) ? spent(time(p.id)) : 'None', next ? `${dayText(next.due)}, ${next.title}` : 'Nothing'], href: '#/ops/projects' }; }),
    ...(open.length ? { note: `Rough guess for the ${plural(open.length, 'open repair')} on this device: ${estimateCompletion(open, 0.8).label}.` } : {}),
    sources: [DEVICE, opsSource(f, 'Projects and hours', 'projects')],
  };
};

const cost: Answerer = (f, { place, text }, q) => {
  const site = (id: string) => f.ops.properties.find((p) => p.id === id)?.building;
  const all = f.ops.ledger.filter((l) => inside(place, { room: l.roomNumber, building: site(l.propertyId) }, f.dir) && (!q.since || l.date >= q.since));
  const open = all.filter((l) => l.status === 'open'), sum = (of: typeof all) => of.reduce((n, l) => n + (l.category === 'Refund' ? -l.amount : l.amount), 0), damage = all.filter((l) => l.category === 'Damage recovery');
  const who = /\bow|\bdebt|\bbalance|\bfine/.test(text) ? 'This site keeps no resident balances, so it cannot say who owes money. ' : '';
  return {
    title: `Costs, ${placeWords(place, f.dir)}`,
    text: `${who}${all.length ? `${money(sum(open))} in ${plural(open.length, 'bill')} is not paid yet, and ${money(sum(all) - sum(open))} is paid.` : `No cost is on file for ${placeWords(place, f.dir)}${during(q)}.`} ${damage.length ? `${plural(damage.length, 'damage charge')} to recover: ${money(sum(damage))}.` : 'No damage charge is on file.'}`,
    ...(all.length ? { bars: bars([...all.reduce((m, l) => m.set(l.category, (m.get(l.category) ?? 0) + l.amount), new Map<string, number>())], money), columns: ['When', 'Where', 'For', 'Amount', 'Status'], rows: [...open, ...all.filter((l) => l.status !== 'open')].slice(0, SHOWN).map((l) => ({ cells: [dayText(l.date), l.roomNumber ? (f.dir.byNumber.has(l.roomNumber) ? full(f.dir.byNumber.get(l.roomNumber)!) : l.roomNumber) : 'Building', l.description, money(l.amount), l.status === 'open' ? 'Not paid yet' : 'Paid'], href: '#/ops' })), total: all.length } : {}),
    sources: [opsSource(f, 'Ledger', '')],
  };
};

const residents: Answerer = (f, { place }) => {
  const units = unitsIn(place, f.dir), beds = units.reduce((n, u) => n + u.beds, 0), where = placeWords(place, f.dir);
  if (f.residents?.length) {
    const unitIds = new Set(units.map((u) => u.id));
    const here = f.residents.filter((r) => unitIds.has(r.roomId));
    if (here.length) {
      return {
        title: `Who stays in ${where}`,
        text: `${plural(here.length, 'hypothetical resident')} across ${plural(units.length, 'room')} (${plural(beds, 'bed')}). These are sample names, @scad-demo.edu emails and 912-555 numbers for outreach testing — no real student records are stored.`,
        columns: ['Name', 'Room & bed', 'Email', 'Phone'],
        rows: here.slice(0, SHOWN).map((r) => {
          const u = f.dir.byId.get(r.roomId);
          return {
            cells: [r.name, `${BUILDING_NAMES[r.building]} ${r.roomNumber} · ${r.bedLabel}`, r.email, r.phone],
            href: u ? roomHref(u) : '#/ops/contacts?residents=1',
          };
        }),
        total: here.length,
        note: 'Open any room or Operations → Contacts → Residents to tap-select names, a room, a whole floor or a whole building for mass email or mass text.',
        sources: [{ origin: 'sample', label: 'Hypothetical resident roster', href: '#/ops/contacts?residents=1' }, RECORD.directory],
      };
    }
  }
  return { title: `Who stays in ${where}`, text: `That is not on this site, on purpose. This page is public, so it holds no resident names, room assignments or contact details. ${where} has ${plural(beds, 'bed')}${units.length > 1 ? ` in ${plural(units.length, 'room')}` : ''}. The housing office has the assignments.`, sources: [{ origin: 'none', label: 'Room assignments' }, RECORD.directory] };
};

const cameraRows = (cams: CameraFact[]) => cams.map((c) => ({ cells: [c.name, `${BUILDING_NAMES[c.building]} floor ${c.floor}`, String(c.perHour)], href: `#/cameras/${c.id}` }));
const SIMULATED: Source = { origin: 'simulated', label: 'Camera wall', href: '#/cameras' };
const NOT_REAL = 'The cameras are a demo with drawn people walking set paths. No real camera is connected and nobody real is counted.';
const cameras: Answerer = (f, { place }, q) => {
  const all = f.cameras ?? [], wall = all.filter((c) => c.onWall), one = q.camera ? wall[q.camera - 1] : undefined;
  if (q.camera && !one) return { title: `Camera ${q.camera}`, text: `There ${wall.length === 1 ? 'is' : 'are'} ${plural(wall.length, 'camera')} on your wall, so there is no camera ${q.camera}.`, columns: ['Camera', 'Where', 'Passes an hour'], rows: cameraRows(wall), note: NOT_REAL, sources: [SIMULATED] };
  if (one) return { title: `Camera ${q.camera}, ${one.name}`, text: `In the demo, somebody passes it ${plural(one.perHour, 'time')} an hour. The real number is not recorded.`, columns: ['Camera', 'Where', 'Passes an hour'], rows: cameraRows([one]), note: NOT_REAL, sources: [SIMULATED, { origin: 'none', label: 'Real camera counts' }] };
  const spot = place.rooms.length ? { rooms: [], buildings: unitsIn(place, f.dir).map((u) => u.building), floors: unitsIn(place, f.dir).map((u) => u.floor) } : place;
  const here = (isNowhere(spot) ? wall : all.filter((c) => inside(spot, c, f.dir))).sort((a, b) => (isNowhere(spot) ? 0 : b.perHour - a.perHour));
  return { title: `Cameras, ${isNowhere(spot) ? 'on your wall' : placeWords(spot, f.dir)}`, text: here.length ? `${plural(here.length, 'demo camera')}, passed ${here.reduce((n, c) => n + c.perHour, 0).toLocaleString('en-US')} times an hour in all. Real counts are not recorded.` : 'No demo camera watches that place.', columns: ['Camera', 'Where', 'Passes an hour'], rows: cameraRows(here.slice(0, SHOWN)), total: here.length, note: NOT_REAL, sources: [SIMULATED, { origin: 'none', label: 'Real camera counts' }] };
};
const entries: Answerer = (f, { place }) => {
  const spot = { ...place, rooms: [], buildings: place.rooms.length ? unitsIn(place, f.dir).map((u) => u.building) : place.buildings, floors: [1] };
  const doors = (f.cameras ?? []).filter((c) => /lobby|foyer|entr/i.test(c.name) && inside(spot, c, f.dir));
  return { title: `People going into ${placeWords({ ...spot, floors: [] }, f.dir)}`, text: 'Not recorded. This site is not connected to the doors, the ID readers or the front desk log, so there is no count of people going in.', ...(doors.length ? { columns: ['Demo camera by an entrance', 'Where', 'Passes an hour'], rows: cameraRows(doors), note: NOT_REAL } : {}), sources: [{ origin: 'none', label: 'Building entries' }, ...(doors.length ? [SIMULATED] : [])] };
};

const shifts: Answerer = (f, { place, text }) => {
  const now = new Date(`${f.today}T12:00:00Z`).getUTCDay(), names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], named = names.findIndex((n) => text.includes(n));
  const off = /\btomorrow\b/.test(text) ? 1 : named >= 0 ? (named - now + 7) % 7 : /\bweek\b|\bschedul/.test(text) ? undefined : 0;
  const when = off === undefined ? 'this week' : off === 0 ? 'today' : off === 1 ? 'tomorrow' : `on ${cap(names[(now + off) % 7])}`;
  const all = f.ops.shifts.filter((s) => (off === undefined || s.dayOffset === off) && (!place.buildings.length || place.buildings.some((b) => s.location.startsWith(BUILDING_NAMES[b]) || /Desk/.test(s.location)))).sort((a, b) => a.dayOffset - b.dayOffset || a.startHour - b.startHour);
  const source = opsSource(f, 'Shifts', 'shifts');
  if (!all.length) return nothing('Who is working', `Nobody is on the schedule ${when}.`, [source]);
  return { title: `Who is working ${when}`, text: `${plural(new Set(all.map((s) => s.personId)).size, 'person', 'people')} on ${plural(all.length, 'shift')}.${f.ops.isSample ? ' These are made-up people for the demo.' : ''}`, columns: ['Who', 'Where', 'Hours', 'Status'], rows: all.map((s) => ({ cells: [`${s.personName}, ${s.role}`, s.location, `${off === undefined ? `${cap(names[(now + s.dayOffset) % 7])} ` : ''}${clock(s.startHour)} to ${clock(s.endHour)}`, cap(s.status)], href: '#/ops/shifts' })), sources: [source] };
};
const ROLES: [RegExp, RegExp][] = [[/plumb|leak|sink|toilet|drain|water/, /plumb/i], [/hvac|\bac\b|air|heat|cool/, /hvac/i], [/electric|light|power|outlet/, /electric/i], [/clean|housekeep/, /housekeep/i], [/secur|emergency|safe|lock/, /secur/i], [/director|in charge|manage|boss/, /director/i], [/mentor/, /mentor/i], [/\bra\b|resident assistant/, /resident assistant/i], [/repair|maint|fix|broken|damage/, /maintenance|vendor/i]];
const contacts: Answerer = (f, { place }, q) => {
  const role = ROLES.find(([sign]) => sign.test(q.text))?.[1];
  const fits = (c: ContactRecord) => inside({ ...place, rooms: [], floors: [], buildings: place.rooms.length ? unitsIn(place, f.dir).map((u) => u.building) : place.buildings }, { building: c.building }, f.dir);
  const here = f.ops.contacts.filter(fits), chosen = (role ? here.filter((c) => role.test(c.role)) : here).sort((a, b) => Number(b.onCall) - Number(a.onCall)), source = opsSource(f, 'Contacts', 'contacts');
  if (!chosen.length) return nothing('Who to call', 'No contact on file fits that.', [source]);
  return { title: `Who to call, ${placeWords(place, f.dir)}`, text: `${chosen[0].name}, ${chosen[0].role.replace(/^[A-Z](?=[a-z])/, (l) => l.toLowerCase())}${chosen[0].onCall ? ', is on call' : ''}.${f.ops.isSample ? ' These are made-up people and numbers for the demo, so do not call them.' : ''}`, columns: ['Name', 'Role', 'Phone', 'On call'], rows: chosen.slice(0, SHOWN).map((c) => ({ cells: [c.name, c.role, c.phone, c.onCall ? 'Yes' : 'No'], href: '#/ops/contacts' })), total: chosen.length, sources: [source] };
};
/** Somebody in the contact list who is named in the question. */
export const personIn = (f: Facts, text: string) => f.ops.contacts.find((c) => { const parts = c.name.toLowerCase().split(' '); return text.includes(c.name.toLowerCase()) || (!/vendor|housekeeping|security/i.test(c.role) && parts.some((p) => p.length > 3 && new RegExp(`\\b${p.replace(/[^a-z]/g, '')}(?:'s)?\\b`).test(text))); });
const person: Answerer = (f, _part, q) => {
  const who = personIn(f, q.text);
  if (!who) return nothing('People', 'Nobody by that name is in the contact list.', [opsSource(f, 'Contacts', 'contacts')]);
  const tasks = f.ops.projects.flatMap((p) => p.tasks.filter((t) => t.assigneeId === who.id)), hours = f.ops.timeEntries.filter((t) => t.personName === who.name).reduce((n, t) => n + t.minutes, 0);
  return { title: who.name, text: `${who.role}. ${who.notes}${f.ops.isSample ? ' A made-up person for the demo.' : ''}`, columns: ['What', 'Details'], rows: [{ cells: ['Phone', who.phone] }, { cells: ['Email', who.email] }, { cells: ['On call', who.onCall ? 'Yes' : 'No'] }, ...f.ops.shifts.filter((s) => s.personId === who.id && s.dayOffset === 0).map((s) => ({ cells: ['Shift today', `${s.location}, ${clock(s.startHour)} to ${clock(s.endHour)}`], href: '#/ops/shifts' })), ...tasks.map((t) => ({ cells: ['Task', `${t.title}${t.due ? `, due ${t.due.toLowerCase()}` : ''}`], href: '#/ops/projects' })), ...(hours ? [{ cells: ['Hours logged', spent(hours)], href: '#/ops/time' }] : [])], sources: [opsSource(f, 'Contacts', 'contacts'), opsSource(f, 'Projects', 'projects')] };
};

const projects: Answerer = (f, { place }) => {
  const all = f.ops.projects.filter((p) => isNowhere(place) || p.tasks.some((t) => inside(place, { room: t.roomNumber, building: p.building }, f.dir)) || (!place.rooms.length && inside({ ...place, floors: [] }, { building: p.building }, f.dir))), source = opsSource(f, 'Projects', 'projects');
  if (!all.length) return nothing('Projects', `No project is on file for ${placeWords(place, f.dir)}.`, [source]);
  const tasks = all.flatMap((p) => p.tasks.map((t) => ({ p, t }))).filter(({ p, t }) => !place.rooms.length || inside(place, { room: t.roomNumber, building: p.building }, f.dir)), left = tasks.filter(({ t }) => t.status !== 'done');
  return { title: `Projects, ${placeWords(place, f.dir)}`, text: `${plural(all.length, 'project')} with ${plural(left.length, 'task')} left of ${tasks.length}.`, columns: ['Task', 'Project', 'Due', 'Status'], rows: left.slice(0, SHOWN).map(({ p, t }) => ({ cells: [t.title, p.name, t.due ?? 'No date', { planned: 'Planned', doing: 'In progress', review: 'In review', done: 'Done' }[t.status]], href: '#/ops/projects' })), total: left.length, sources: [source] };
};
const stock: Answerer = (f, { place, text }) => {
  const all = f.ops.inventory.filter((i) => inside({ ...place, rooms: [], floors: [] }, { building: i.building }, f.dir)), source = opsSource(f, 'Inventory', 'inventory');
  const trade = ({ Plumbing: 'Plumbing', HVAC: 'HVAC', Electrical: 'Electrical', 'Paint & walls': 'Paint & Hardware', Cleaning: 'Housekeeping', Furniture: 'Furniture' } as Record<string, string>)[tradeOf(text) ?? ''];
  const chosen = (trade ? all.filter((i) => i.category === trade) : all).sort((a, b) => a.onHand / a.minStock - b.onHand / b.minStock), low = chosen.filter((i) => i.onHand <= i.minStock);
  if (!chosen.length) return nothing('Parts and stock', 'No part on file fits that.', [source]);
  return { title: `Parts and stock${trade ? `, ${trade.replace(/^[A-Z](?=[a-z])/, (l) => l.toLowerCase())}` : ''}`, text: low.length ? `${low.length} of ${plural(chosen.length, 'part')} ${low.length === 1 ? 'is' : 'are'} at or below the reorder level.` : 'Nothing is below its reorder level.', columns: ['Part', 'On hand', 'Reorder at', 'Where'], rows: chosen.slice(0, SHOWN).map((i) => ({ cells: [i.name, String(i.onHand), String(i.minStock), `${i.location}, bin ${i.bin}`], href: '#/ops/inventory' })), total: chosen.length, sources: [source] };
};
const time: Answerer = (f, { place }, q) => {
  const site = (id: string) => f.ops.properties.find((p) => p.id === id)?.building, who = personIn(f, q.text);
  const all = f.ops.timeEntries.filter((t) => (!who || t.personName === who.name) && (!q.since || t.date >= q.since) && (place.rooms.length ? numbersIn(`${t.taskLabel} ${t.notes}`, f.dir).some((n) => place.rooms.includes(n)) : inside({ ...place, floors: [] }, { building: site(t.propertyId) }, f.dir))), source = opsSource(f, 'Time tracking', 'time');
  if (!all.length) return nothing('Hours worked', `No hours are logged for ${placeWords(place, f.dir)}${during(q)}.`, [source]);
  return { title: `Hours worked, ${placeWords(place, f.dir)}`, text: `${spent(all.reduce((n, t) => n + t.minutes, 0))} over ${plural(all.length, 'entry', 'entries')}${during(q)}.`, bars: bars([...all.reduce((m, t) => m.set(t.personName, (m.get(t.personName) ?? 0) + t.minutes), new Map<string, number>())], spent), columns: ['When', 'Who', 'What', 'Time'], rows: all.slice(0, SHOWN).map((t) => ({ cells: [dayText(t.date), t.personName, t.taskLabel, spent(t.minutes)], href: '#/ops/time' })), total: all.length, sources: [source] };
};
const messages: Answerer = (f, { place }, q) => {
  const all = f.ops.messages.filter((m) => { const c = f.ops.channels.find((o) => o.id === m.channelId), rooms = [m.roomRef, ...numbersIn(m.body, f.dir)].filter((n): n is string => Boolean(n)); return (!q.since || m.createdAt >= q.since) && (isNowhere(place) || rooms.some((room) => inside(place, { room }, f.dir)) || (c?.building !== 'all' && inside(place, { building: c?.building, floor: c?.floor }, f.dir))); }).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), source = opsSource(f, 'Teamchat', 'comms');
  if (!all.length) return nothing('Team messages', `No message mentions ${placeWords(place, f.dir)}${during(q)}.`, [source]);
  return { title: `Team messages, ${placeWords(place, f.dir)}`, text: `${plural(all.length, 'message')}${during(q)}.`, columns: ['When', 'Who', 'Message'], rows: all.slice(0, SHOWN).map((m) => ({ cells: [dayText(m.createdAt), m.author, m.body], href: '#/ops/comms' })), total: all.length, sources: [source] };
};
const surveys: Answerer = (f, { place }) => {
  const source = opsSource(f, 'Surveys', 'surveys'), at = (label = '') => ({ building: (Object.keys(BUILDING_NAMES) as JourneyBuilding[]).find((b) => label.startsWith(BUILDING_NAMES[b])), floor: Number(/\d/.exec(label)?.[0]) || undefined });
  const rows: Row[] = [];
  let answers = 0;
  for (const s of f.ops.surveys) {
    const got = s.responses.filter((r) => inside({ ...place, rooms: [], ...(place.rooms.length ? { buildings: unitsIn(place, f.dir).map((u) => u.building), floors: unitsIn(place, f.dir).map((u) => u.floor) } : {}) }, at(r.floorLabel), f.dir));
    answers += got.length;
    for (const question of got.length ? s.questions : []) {
      const said = got.map((r) => r.answers[question.id]).filter((a) => a !== undefined && a !== '');
      if (!said.length) continue;
      const numbers = said.filter((a): a is number => typeof a === 'number');
      const words = numbers.length ? `${Math.round((numbers.reduce((a, b) => a + b, 0) / numbers.length) * 10) / 10} of ${question.type === 'nps' ? 10 : 5} on average` : question.type === 'text' ? said.map((a) => `“${String(a)}”`).join(' ') : tallyBy(said.flat().map(String), (a) => a).sort((a, b) => b[1] - a[1]).map(([a, n]) => `${a} (${n})`).join(', ');
      rows.push({ cells: [question.prompt, words], href: '#/ops/surveys' });
    }
  }
  if (!answers) return nothing('Survey answers', `No survey answer is on file for ${placeWords(place, f.dir)}.`, [source]);
  return { title: `Survey answers, ${placeWords(place, f.dir)}`, text: `${plural(answers, 'person', 'people')} answered.`, columns: ['Question', 'Answers'], rows, sources: [source] };
};

/* ---------- any other words: look in every record ---------- */

const SMALL = new Set('a an and any are about all at be by can did do does everything find for from get give have has how i in is it its me my of on or our please show so some somebody tell that the their them there these they this to up us was we were what when where which who why will with you your room rooms victory village'.split(' '));
export const keywords = (text: string) => [...new Set(tidyWords(text))];
const tidyWords = (text: string) => text.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').split(' ').map((w) => w.replace(/'s$|^'|'$/g, '')).filter((w) => w.length > 1 && !SMALL.has(w));
const stem = (word: string) => (word.length > 4 ? word.replace(/(?:ies|es|s|ing|ed)$/, '') : word);
interface Paper { title: string; text: string; source: Source }
export function papers(f: Facts): Paper[] {
  const { ops } = f, of = (label: string, tab: string) => opsSource(f, label, tab);
  return [
    ...ops.wikiPages.flatMap((p) => p.blocks.filter((b) => b.text).map((b) => ({ title: p.title, text: b.text, source: of('Wiki', 'wiki') }))),
    ...ops.notePages.flatMap((p) => p.cards.map((c) => ({ title: `${p.title}, ${c.title}`, text: c.body, source: of('Notes', 'notes') }))),
    ...ops.messages.map((m) => ({ title: `${m.author} in chat`, text: m.body, source: of('Teamchat', 'comms') })),
    ...ops.projects.flatMap((p) => [{ title: p.name, text: p.brief, source: of('Projects', 'projects') }, ...p.tasks.map((t) => ({ title: p.name, text: `${t.title} ${t.checklist.map((c) => c.text).join(', ')}`.trim(), source: of('Projects', 'projects') }))]),
    ...ops.contacts.map((c) => ({ title: `${c.name}, ${c.role}`, text: `${c.notes} ${c.tags.join(', ')}`, source: of('Contacts', 'contacts') })),
    ...ops.inventory.map((i) => ({ title: i.name, text: `${i.onHand} on hand in ${i.location}, bin ${i.bin}. ${i.category}, from ${i.supplier}`, source: of('Inventory', 'inventory') })),
    ...ops.inspections.map((i) => ({ title: `Inspection of ${i.roomNumber}`, text: i.notes, source: of('Inspections', '') })),
    ...ops.ledger.map((l) => ({ title: l.category, text: `${l.description}, ${money(l.amount)}`, source: of('Ledger', '') })),
    ...ops.surveys.flatMap((s) => [{ title: s.title, text: s.description, source: of('Surveys', 'surveys') }, ...s.responses.flatMap((r) => Object.values(r.answers).filter((a): a is string => typeof a === 'string').map((a) => ({ title: s.title, text: a, source: of('Surveys', 'surveys') })))]),
    ...ops.sheets.flatMap((s) => Array.from({ length: s.rows }, (_, r) => Array.from({ length: Math.min(s.cols, 26) }, (_c, c) => evalCell(`${String.fromCharCode(65 + c)}${r + 1}`, s.cells)).filter(Boolean).join(', ')).filter(Boolean).map((text) => ({ title: `Spreadsheet, ${s.name}`, text, source: of('Spreadsheet', 'sheets') }))),
    ...f.repairs.map((t) => ({ title: `${t.category} in ${t.roomId.replace(/^\D+/, '')}`, text: t.note, source: DEVICE })),
    ...f.dir.furniture.map((p) => ({ title: p.name, text: `${feet(p.widthIn)} wide, ${feet(p.depthIn)} deep, ${feet(p.heightIn)} high. ${p.category}`, source: { origin: 'record', label: 'Furniture list', href: '#/furniture' } as Source })),
    ...f.pages.map((p) => ({ title: p.title, text: `${p.hint}`, source: { origin: 'record', label: 'Site page', href: p.hash } as Source })),
  ];
}
const pages: Answerer = (f, _part, q) => {
  const wanted = keywords(q.text), sheets = papers(f);
  const weigh = new Map(wanted.map((w) => { const s = stem(w); return [s, Math.log(1 + sheets.length / (1 + sheets.filter((p) => `${p.title} ${p.text}`.toLowerCase().includes(s)).length))]; }));
  const found = sheets.map((p) => {
    const title = p.title.toLowerCase(), text = p.text.toLowerCase();
    return { p, score: [...weigh].reduce((n, [s, w]) => { const sign = new RegExp(`\\b${s.replace(/[^a-z0-9]/g, '')}`); return n + (sign.test(title) ? w * 1.4 : sign.test(text) ? w : 0); }, 0) };
  }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
  const strong = found.filter((r) => r.score >= found[0].score * 0.45);
  if (!strong.length) return nothing('Nothing on file', 'No record on this site mentions that. Try a room number, a building, or one of the topics.', []);
  return { title: 'Found in the records', text: strong[0].p.text.length > 240 ? `${strong[0].p.text.slice(0, 240).replace(/\s\S*$/, '')}…` : strong[0].p.text, columns: ['Where', 'What it says'], rows: strong.slice(0, 8).map(({ p }) => ({ cells: [p.title, p.text], href: p.source.href })), total: strong.length, sources: sourcesOf(strong.map(({ p }) => p)) };
};

const ANSWERS: Record<TopicId, Answerer> = { about, similar, compare, count, size, furniture, checks, history, repairs, problems, inspections, duration, money: cost, residents, entries, cameras, shifts, contacts, person, projects, stock, time, messages, surveys, pages };
export const needsCameras = (topics: (TopicId | undefined)[]) => topics.some((t) => t === 'cameras' || t === 'entries');

/** Which topics a question ends up asking about. */
export function topicsOf(f: Facts, q: Question): TopicId[] {
  return q.parts.map(({ topic, place, text }) => {
    if (personIn(f, text) && (!topic || ['about', 'projects', 'contacts', 'shifts', 'count'].includes(topic))) return 'person';
    // "Which 4-bed rooms are not checked" wants those rooms, not the tally.
    if (topic === 'checks' && /\b(?:which|list|show|find|how many)\b.*\brooms?\b/.test(text)) return 'count';
    // Words nobody planned for are looked up, never answered with something else.
    const other = keywords(text).some((w) => !/^\d+$|^(?:sand|sail|surf|floors?|level|layouts?|beds?|baths?|bathrooms?|address|kind|type|details?|info\w*|building|buildings)$/.test(w));
    if (!topic || topic === 'about') return other || (!topic && isNowhere(place)) ? 'pages' : 'about';
    return topic;
  });
}
export function answer(f: Facts, q: Question): Section[] {
  return topicsOf(f, q).map((topic, i) => ({ topic, ...ANSWERS[topic](f, q.parts[i], q) }));
}
export interface Reply { question: Question; sections: Section[]; /** Something the visitor should know about how the question was read. */ notice?: string }
export function reply(f: Facts, raw: string, last?: Question): Reply {
  const question = readQuestion(raw, { isRoom: (n) => f.dir.byNumber.has(n), today: f.today, last });
  const { unknown, carried, parts } = question;
  if (unknown.length) {
    const near = f.dir.units.map((u) => u.number).filter((n) => unknown.some((x) => n.slice(0, 2) === x.slice(0, 2))).slice(0, 4);
    const notice = `There is no room ${list(unknown)} on file.${near.length ? ` Rooms nearby are ${list(near)}.` : ' Room numbers here start with 1 for Sand, 2 for Sail and 3 for Surf.'}`;
    // Answering for the whole village instead would look like an answer about that room.
    return { question, notice, sections: parts.every((p) => isNowhere(p.place)) ? [] : answer(f, question) };
  }
  return { question, sections: answer(f, question), ...(carried ? { notice: `Read as a question about ${placeWords(parts[0].place, f.dir)}, from what you asked before.` } : {}) };
}
/** Several topics about one place, picked with the buttons. */
export const pickedQuestion = (topics: TopicId[], place: Place): Question => ({ text: '', carried: false, unknown: [], parts: topics.map((topic) => ({ topic, text: TOPICS.find((t) => t.id === topic)?.ask.toLowerCase() ?? '', place })) });

/** What can be asked about, with how much of it there is. */
export function shelves(f: Facts): (Source & { count: string })[] {
  const o = f.ops, ops = (label: string, tab: string, n: number, one: string, many?: string) => ({ ...opsSource(f, label, tab), count: plural(n, one, many) });
  return [
    { ...RECORD.directory, count: plural(f.dir.units.length, 'room') }, { ...RECORD.models, count: plural(Object.keys(f.files).length, 'room model') }, { ...RECORD.furniture, count: plural(KINDS.reduce((n, k) => n + addUp(f.furniture)[k.id], 0), 'piece') },
    { ...RECORD.progress, count: plural(Object.keys(f.marks).length, 'check mark') }, { ...DEVICE, count: plural(f.repairs.length, 'repair') },
    ops('Inspections', '', o.inspections.length, 'inspection'), ops('Ledger', '', o.ledger.length, 'entry', 'entries'), ops('Projects', 'projects', o.projects.length, 'project'), ops('Contacts', 'contacts', o.contacts.length, 'contact'), ops('Shifts', 'shifts', o.shifts.length, 'shift'),
    ops('Inventory', 'inventory', o.inventory.length, 'part'), ops('Time tracking', 'time', o.timeEntries.length, 'entry', 'entries'), ops('Teamchat', 'comms', o.messages.length, 'message'), ops('Surveys', 'surveys', o.surveys.length, 'survey'), ops('Spreadsheet', 'sheets', o.sheets.length, 'sheet'), ops('Notes', 'notes', o.notePages.reduce((n, p) => n + p.cards.length, 0), 'note'), ops('Wiki', 'wiki', o.wikiPages.length, 'page'),
    { ...SIMULATED, count: 'Demo people only' },
  ];
}

/** The question without "and draft a text to them", which the button under the answer does. A place or a second question after it stays. */
export const withoutDraft = (ask: string) => ask.replace(/[,;]?\s+and\s+(?:then\s+)?(?:draft|prepare|write)\s+(?:(?:an?|the)\s+)?(?:text|sms|message|email)(?:\s+message)?(?:\s+(?:to|for)\s+(?:(?:all|the|those|these|sample|affected)\s+)*(?:residents?|people|roommates?|students?|tenants?|everyone|everybody|them))?\b/i, '').trim();
