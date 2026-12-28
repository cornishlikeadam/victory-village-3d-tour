// What "done" means for each room, and the sums the Progress page shows.
// Pure: no storage and no DOM, so the numbers can be tested.
import type { JourneyBuilding } from '../lib/journey.ts';

/**
 * none:    no 3D model on file.
 * plan:    drawn from the architect plan only. Nobody has confirmed it.
 * picture: finished pictures are on file, but no 3D file to walk into.
 * model:   a finished 3D model is on file.
 * checked: someone stood in the room and marked it as matching.
 */
export type RoomState = 'none' | 'plan' | 'picture' | 'model' | 'checked';
export const STATES: RoomState[] = ['checked', 'model', 'picture', 'plan', 'none'];
export const STATE_WORDS: Record<RoomState, { name: string; means: string }> = {
  checked: { name: 'Checked in person', means: 'Someone stood in the room and it matched the model.' },
  model: { name: 'Model finished', means: 'The 3D model is done. Nobody has marked it as checked yet.' },
  picture: { name: 'Pictures only', means: 'Finished pictures are on file. There is no 3D model to open yet.' },
  plan: { name: 'Drawn from the plan', means: 'An estimate from the architect plan. It still needs a visit.' },
  none: { name: 'Nothing yet', means: 'No model and no pictures on file.' },
};

export interface RoomFacts {
  id: string;
  number: string;
  building: JourneyBuilding;
  floor: number;
  beds: number;
  baths: number;
  layoutName: string;
  hasModel: boolean;
  estimate: boolean;
  image: string | null;
}
export interface RoomLight extends RoomFacts {
  state: RoomState;
  /** Day the current file went up, as 20261205. */
  day: number | null;
}

/** 'v=20261214-sail2' → 20261214 */
export function packDay(version: string | undefined): number | null {
  const hit = /(20\d{6})/.exec(version ?? '');
  return hit ? Number(hit[1]) : null;
}

export function roomLights(rooms: RoomFacts[], packs: Record<string, { v: string }>, checked: ReadonlySet<string>): RoomLight[] {
  return rooms.map((room) => ({
    ...room,
    state: !room.hasModel ? (room.image ? 'picture' : 'none') : checked.has(room.number) ? 'checked' : room.estimate ? 'plan' : 'model',
    day: room.hasModel || room.image ? packDay(packs[room.number]?.v) : null,
  }));
}

export interface Tally { rooms: number; checked: number; model: number; picture: number; plan: number; none: number; /** Finished models, checked or not. */ finished: number; percent: number }
export function tally(rooms: Pick<RoomLight, 'state'>[]): Tally {
  const out: Tally = { rooms: rooms.length, checked: 0, model: 0, picture: 0, plan: 0, none: 0, finished: 0, percent: 0 };
  for (const room of rooms) out[room.state] += 1;
  out.finished = out.checked + out.model;
  out.percent = percent(out.finished, out.rooms);
  return out;
}
/** Whole percent that never says 100 while something is left, or 0 once something is done. */
export function percent(done: number, all: number): number {
  if (!all || !done) return 0;
  if (done >= all) return 100;
  return Math.min(99, Math.max(1, Math.round((done / all) * 100)));
}

/** The order the lights came on: by day, then building, then door number. */
export function buildOrder(rooms: RoomLight[]): RoomLight[] {
  const place = { sand: 0, sail: 1, surf: 2 };
  return rooms.filter((r) => r.day !== null).sort((a, b) => a.day! - b.day! || place[a.building] - place[b.building] || Number(a.number) - Number(b.number));
}
/** How many rooms are lit `t` of the way through, and the day that is. Each day gets the same share of time, however many rooms it holds. */
export function replayAt(order: RoomLight[], t: number): { lit: number; day: number | null } {
  if (!order.length) return { lit: 0, day: null };
  const days = [...new Set(order.map((r) => r.day!))];
  const at = Math.max(0, Math.min(1, t)) * days.length;
  const index = Math.min(days.length - 1, Math.floor(at));
  const before = order.filter((r) => r.day! < days[index]).length;
  const today = order.filter((r) => r.day === days[index]).length;
  return { lit: before + Math.round(today * Math.min(1, at - index)), day: days[index] };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayWords = (day: number) => `${day % 100} ${MONTHS[Math.floor(day / 100) % 100 - 1]} ${Math.floor(day / 10000)}`;
export const dayOf = (date: Date) => date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();

/* ---------- the link that carries the checks ---------- */

// One bit for each room, in door-number order, as URL-safe text. Nothing else travels in the link.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const ordered = (numbers: string[]) => [...numbers].sort();

export function packChecks(numbers: string[], checked: ReadonlySet<string>): string {
  const all = ordered(numbers);
  let out = '';
  for (let i = 0; i < all.length; i += 6) {
    let six = 0;
    for (let k = 0; k < 6; k += 1) if (all[i + k] && checked.has(all[i + k])) six |= 1 << k;
    out += ALPHABET[six];
  }
  return out.replace(/A+$/, '') || 'A';
}
/** null when the text is not one of ours. */
export function unpackChecks(numbers: string[], text: string): Set<string> | null {
  const all = ordered(numbers);
  if (!text || text.length > Math.ceil(all.length / 6)) return null;
  const out = new Set<string>();
  for (let i = 0; i < text.length; i += 1) {
    const six = ALPHABET.indexOf(text[i]);
    if (six < 0) return null;
    for (let k = 0; k < 6; k += 1) if (six & (1 << k)) { const number = all[i * 6 + k]; if (!number) return null; out.add(number); }
  }
  return out;
}

export interface ProgressRoute { building?: JourneyBuilding; ask?: string; shared?: { text: string; day: number } }
export function readProgressRoute(hash: string): ProgressRoute {
  const match = /^#\/progress(?:\/(sand|sail|surf))?(?:\?(.*))?$/.exec(hash);
  if (!match) return {};
  const query = new URLSearchParams(match[2] ?? '');
  const out: ProgressRoute = {};
  if (match[1]) out.building = match[1] as JourneyBuilding;
  const ask = query.get('q')?.slice(0, 120);
  if (ask) out.ask = ask;
  const text = query.get('c');
  const day = Number(query.get('d'));
  if (text && /^[\w-]{1,80}$/.test(text)) out.shared = { text, day: day > 20200000 && day < 21000000 ? day : 0 };
  return out;
}
export function progressHash({ building, ask, shared }: ProgressRoute): string {
  const query = new URLSearchParams();
  if (ask) query.set('q', ask);
  if (shared) { query.set('c', shared.text); if (shared.day) query.set('d', String(shared.day)); }
  const tail = query.toString();
  return `#/progress${building ? `/${building}` : ''}${tail ? `?${tail}` : ''}`;
}
