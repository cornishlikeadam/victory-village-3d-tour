// "Checked in person" marks made on this device: the room was visited and it matches its model.
import { useSyncExternalStore } from 'react';

const KEY = 'vv3d-room-checks-v1';
type Marks = Record<string, string>;

let raw: string | null = null;
let marks: Marks = {};
const listeners = new Set<() => void>();

function read(): Marks {
  let next: string | null = null;
  try { next = localStorage.getItem(KEY); } catch { return marks; }
  if (next === raw) return marks;
  raw = next;
  marks = {};
  try {
    for (const [number, when] of Object.entries(JSON.parse(next || '{}') as Marks)) if (/^\d{4}$/.test(number) && typeof when === 'string') marks[number] = when;
  } catch { /* damaged: start again */ }
  return marks;
}
export function markRoom(number: string, on: boolean) {
  const next = { ...read() };
  if (on) next[number] = new Date().toISOString(); else delete next[number];
  marks = next;
  try {
    const encoded = JSON.stringify(next);
    localStorage.setItem(KEY, encoded);
    raw = encoded;
  } catch { /* storage blocked: kept for this visit */ }
  listeners.forEach((l) => l());
}
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) listeners.forEach((l) => l()); });
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** Room number → when it was marked. */
export const useRoomMarks = () => useSyncExternalStore(subscribe, read);
