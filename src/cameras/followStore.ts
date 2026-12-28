// Which made-up walkers are being followed, and the cameras each one has passed.
import type { Camera } from './cameras';

const KEY = 'vv-sim-follow-v1';
const STOPS = 6;
/** How many people the Directory keeps. */
export const MOST = 8;
export interface Stop { camera: Camera; time: string }
let tracked = '';
let pinned: string[] = [];
const trails = new Map<string, Stop[]>();
const nothing: Stop[] = [];
try {
  const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
  if (Array.isArray(saved)) pinned = saved.filter((id): id is string => typeof id === 'string' && /^(sand|sail|surf)-\d+-\d+$/.test(id)).slice(0, MOST);
} catch { /* storage unavailable */ }
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());
export const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const followStore = { tracked: () => tracked, pinned: () => pinned, trail: (id: string) => trails.get(id) ?? nothing };

export function followWalker(id: string) { tracked = id; emit(); }
/** Newest first. Two panels on one walker add each camera once. */
export function noteStop(id: string, camera: Camera) {
  const had = trails.get(id) ?? nothing;
  if (had[0]?.camera.id === camera.id) return;
  trails.set(id, [{ camera, time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) }, ...had].slice(0, STOPS));
  emit();
}
export function togglePin(id: string) {
  if (!pinned.includes(id) && pinned.length >= MOST) return;
  pinned = pinned.includes(id) ? pinned.filter((tag) => tag !== id) : [id, ...pinned];
  try { localStorage.setItem(KEY, JSON.stringify(pinned)); } catch { /* kept for this session */ }
  emit();
}
