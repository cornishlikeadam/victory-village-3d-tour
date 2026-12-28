// Which Surf estimates have been checked in person.
//
// Every Surf room is an estimate from the architect plan until someone stands in
// it. Three sources can clear a room: the published list (surfChecks.json), a mark
// made on the Progress page, and matches saved by the Room Check page in this same browser. Room Check lives on
// the same github.io origin, so its saved reviews can be read here. Nothing is
// written or sent.
import { useEffect, useMemo, useState } from 'react';
import published from '../data/surfChecks.json';
import renderPacks from '../data/renderPacks.json';
import { useRoomMarks } from './roomChecks';

const PACKS = renderPacks as Record<string, { estimate?: boolean }>;
export const isEstimate = (roomNumber: string) => Boolean(PACKS[roomNumber]?.estimate);

const DB = 'victory-room-field-review';
type Review = { roomId?: unknown; decision?: unknown };

async function localMatches(): Promise<string[]> {
  // Opening a database that does not exist would create an empty one and break Room Check's own setup.
  if (typeof indexedDB === 'undefined' || !indexedDB.databases) return [];
  if (!(await indexedDB.databases()).some((d) => d.name === DB)) return [];
  return new Promise((resolve) => {
    const open = indexedDB.open(DB);
    open.onerror = () => resolve([]);
    open.onupgradeneeded = () => open.transaction?.abort();
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('reviews')) { db.close(); resolve([]); return; }
      const found: string[] = [];
      const cursor = db.transaction('reviews').objectStore('reviews').openCursor();
      cursor.onerror = () => { db.close(); resolve([]); };
      cursor.onsuccess = () => {
        const at = cursor.result;
        if (!at) { db.close(); resolve(found); return; }
        const review = at.value as Review;
        if (review.decision === 'matches' && typeof review.roomId === 'string' && isEstimate(review.roomId)) found.push(review.roomId);
        at.continue();
      };
    };
  });
}

/** Room numbers, in any building, that someone has checked on site. */
export function useCheckedRooms(): Set<string> {
  const marks = useRoomMarks();
  const [mine, setMine] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    const read = () => { if (document.visibilityState === 'visible') localMatches().then((list) => { if (live) setMine((old) => (old.join() === list.join() ? old : list)); }).catch(() => {}); };
    read();
    document.addEventListener('visibilitychange', read);
    return () => { live = false; document.removeEventListener('visibilitychange', read); };
  }, []);
  return useMemo(() => new Set([...(published.checked as string[]), ...mine, ...Object.keys(marks)]), [mine, marks]);
}

export const roomCheckUrl = (roomNumber: string) => `https://cornishlikeadam.github.io/victory-room-check-page/#room-${roomNumber}`;
