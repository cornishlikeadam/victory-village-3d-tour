import { useEffect, useMemo, useState } from 'react';
import { useCheckedRooms } from '../lib/surfChecks';
import { doorTicks } from './cards';

const SAVED = 'vv3d-local-progress';
const read = () => { try { return localStorage.getItem(SAVED); } catch { return null; } };

export interface Checked { door: Set<string>; matched: Set<string>; has: (roomNumber: string) => boolean }

/** A room counts as checked once its door is ticked in Rooms, or Room Check has it saved as a match. */
export function useChecked(): Checked {
  const matched = useCheckedRooms();
  const [saved, setSaved] = useState(read);
  useEffect(() => {
    const sync = () => setSaved(read());
    window.addEventListener('storage', sync);
    document.addEventListener('visibilitychange', sync);
    return () => { window.removeEventListener('storage', sync); document.removeEventListener('visibilitychange', sync); };
  }, []);
  return useMemo(() => {
    const door = doorTicks(saved);
    return { door, matched, has: (n) => door.has(n) || matched.has(n) };
  }, [saved, matched]);
}
