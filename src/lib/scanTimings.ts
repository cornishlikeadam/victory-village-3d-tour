// Most recent cold or warm first-frame measurement on this browser, per scene.
export interface ScanTiming { ms: number; measuredAt: string }
const KEY = 'vv3d-first-frame';

export function readScanTimings(): Record<string, ScanTiming> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); }
  catch { return {}; }
}

export function recordScanTiming(roomKey: string, ms: number): void {
  try {
    const timings = readScanTimings();
    timings[roomKey] = { ms, measuredAt: new Date().toISOString() };
    localStorage.setItem(KEY, JSON.stringify(timings));
  } catch { /* Private browsing can disable storage. */ }
}
