// Who is working right now for one building, the closest match first. Pure module.
import type { ShiftRecord } from '../ops/types.ts';

export function onShift(shifts: ShiftRecord[], building: string, now: Date): ShiftRecord[] {
  const hour = now.getHours() + now.getMinutes() / 60;
  const fits = (s: ShiftRecord) => (s.location.startsWith(building) ? 2 : s.location.endsWith('Desk') ? 0 : -9) + (s.role === 'Maintenance' ? 1 : 0);
  return shifts
    .filter((s) => s.dayOffset === 0 && s.status !== 'break' && s.status !== 'completed' && hour >= s.startHour && (s.endHour < s.startHour || hour < s.endHour) && fits(s) >= 0)
    .sort((a, b) => fits(b) - fits(a));
}
