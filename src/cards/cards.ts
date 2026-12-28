// Door cards: links, addresses and the checked set. Pure, so the tests can read it.
import qrcode from 'qrcode-generator';
import { towerHash, type JourneyBuilding } from '../lib/journey.ts';

/** Printed on paper, so it is always the published site and never the address this page happens to run at. */
export const LIVE_SITE = 'https://cornishlikeadam.github.io/victory-village-3d-tour/';

export interface CardRoom { id: string; number: string; building: JourneyBuilding; floor: number; hasModel: boolean }

/** A room without its own 3D file opens at its door in the hall. */
export const roomHash = (r: CardRoom) => towerHash({ building: r.building, floor: r.floor, view: r.hasModel ? 'room' : 'hall', roomId: r.id });
export const roomLink = (r: CardRoom) => `${LIVE_SITE}${roomHash(r)}`;

export interface CardsRoute { building: JourneyBuilding; floor: number; roomId: string | null; missing?: string }
export const floorHash = (building: JourneyBuilding, floor: number) => `#/cards/${building}/${floor}`;
export const cardHash = (id: string) => `#/cards/${id}`;

/** #/cards, #/cards/surf/3 or #/cards/surf-3310. Null when the address is another page. */
export function readCardsRoute(hash: string, rooms: CardRoom[]): CardsRoute | null {
  const path = hash.split('?')[0].replace(/\/$/, '');
  if (!/^#\/cards(?:\/|$)/.test(path)) return null;
  const rest = path.slice('#/cards'.length + 1);
  const room = rooms.find((r) => r.id === rest);
  if (room) return { building: room.building, floor: room.floor, roomId: room.id };
  const place = /^([a-z]+)(?:\/(\d+))?$/.exec(rest);
  const on = place && rooms.find((r) => r.building === place[1] && (!place[2] || r.floor === Number(place[2])));
  if (on) return { building: on.building, floor: on.floor, roomId: null };
  const first = rooms.find((r) => r.building === 'sail') ?? rooms[0];
  return { building: first.building, floor: first.floor, roomId: null, ...(rest ? { missing: rest } : {}) };
}

/** Room numbers whose door photo is ticked in the Rooms checklist on this device. */
export function doorTicks(saved: string | null): Set<string> {
  try {
    const items = (JSON.parse(saved ?? 'null') as { items?: Record<string, { checks?: { door?: unknown } }> } | null)?.items ?? {};
    return new Set(Object.keys(items).filter((id) => /^\d{4}$/.test(id) && items[id]?.checks?.door === true));
  } catch {
    return new Set();
  }
}

export const QUIET = 4;
/** One path of dark squares on a 1-unit grid, with the blank edge a scanner needs around it. */
export function qrShape(text: string): { size: number; path: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.isDark(y, x)) continue;
      let run = 1;
      while (x + run < n && qr.isDark(y, x + run)) run += 1;
      path += `M${x + QUIET} ${y + QUIET}h${run}v1h-${run}z`;
      x += run - 1;
    }
  }
  return { size: n + QUIET * 2, path };
}

export const pagesOf = <T>(list: T[], per: number): T[][] => Array.from({ length: Math.ceil(list.length / per) }, (_, i) => list.slice(i * per, (i + 1) * per));
