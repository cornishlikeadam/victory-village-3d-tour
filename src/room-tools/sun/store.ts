import { useSyncExternalStore } from 'react';
import { makeStore } from './makeStore.ts';
import { savannahClock, sunOn, type Day } from './solar.ts';

export type DateId = 'today' | 'mar' | 'jun' | 'sep' | 'dec';
export interface SunState {
  date: DateId;
  day: Day;
  minutes: number;
  /** True bearings of the room's windows, read from the model. Undefined until the scene has looked. */
  windows?: number[];
}
export const DATES: { id: DateId; label: string; month?: number }[] = [
  { id: 'today', label: 'Today' }, { id: 'mar', label: '21 Mar', month: 3 }, { id: 'jun', label: '21 Jun', month: 6 }, { id: 'sep', label: '21 Sep', month: 9 }, { id: 'dec', label: '21 Dec', month: 12 },
];
export function dayFor(id: DateId): Day {
  const { year, month, day } = savannahClock(Date.now());
  const fixed = DATES.find((d) => d.id === id)?.month;
  return fixed ? { year, month: fixed, day: 21 } : { year, month, day };
}
function start(): SunState {
  const day = dayFor('today');
  const now = Math.round(savannahClock(Date.now()).minutes / 5) * 5;
  // Opened after dark, the room would only be dim, so start in the afternoon instead.
  return { date: 'today', day, minutes: sunOn(day, now).altitude > 3 ? now : 15 * 60 };
}
export const sunStore = makeStore<SunState>(start());
export const useSun = () => useSyncExternalStore(sunStore.subscribe, sunStore.get);
