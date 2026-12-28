const KEY = 'vv-sim-follow-v1';
let tracked = '';
let pinned: string[] = [];
try {
  const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
  if (Array.isArray(saved)) pinned = saved.filter((id): id is string => typeof id === 'string').slice(0, 8);
} catch { /* storage unavailable */ }
const listeners = new Set<() => void>();
export const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const emit = () => listeners.forEach((fn) => fn());
export function followWalker(id: string) { tracked = id; emit(); }

export const followStore = { tracked: () => tracked, pinned: () => pinned };
export function togglePin(id: string) {
  pinned = pinned.includes(id) ? pinned.filter((tag) => tag !== id) : [id, ...pinned].slice(0, 8);
  try { localStorage.setItem(KEY, JSON.stringify(pinned)); } catch { /* kept for this session */ }
  emit();
}
