// Live pad state shared by the pad page and the pop-out box, saved on this device.
import { useSyncExternalStore } from 'react';
import { MAINTENANCE_STORAGE, changeTasks, normalizeTasks, upsertTask, type MaintenanceTask } from '../lib/maintenance';
import { ROOMS } from './data';
import { PAD_STORAGE, addPanel, openingSpecs, readPad, restore, type PadState, type PanelSpec } from './state';

type Listener = () => void;
function makeSignal() {
  const listeners = new Set<Listener>();
  return { emit: () => listeners.forEach((l) => l()), subscribe: (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; } };
}

/* ---------- the board ---------- */
const load = (): PadState | null => {
  try { return readPad(JSON.parse(localStorage.getItem(PAD_STORAGE) || 'null'), ROOMS); } catch { return null; }
};
const board = makeSignal();
const EMPTY: PadState = { panels: [] };
let pad: PadState | null = load();
let past: PadState[] = [];
let timer = 0;
let arrived: string | null = null;
/** On while the opening board is being laid out: a reload then starts it again instead of keeping half. */
let held = false;
const persist = () => {
  if (held) return;
  try { localStorage.setItem(PAD_STORAGE, JSON.stringify(pad ?? EMPTY)); } catch { /* storage blocked: kept for this visit */ }
};
export const padStore = {
  get: () => pad ?? EMPTY,
  subscribe: board.subscribe,
  /** No board has been saved here yet, so the opening one should be laid out. */
  isNew: () => pad === null,
  /** `remember` keeps the board as it was, for Undo. Moves and selections do not need it. */
  update(change: (s: PadState) => PadState, remember = false) {
    const before = pad ?? EMPTY;
    const next = change(before);
    if (next === before && pad) return;
    if (remember && pad) past = [...past.slice(-19), pad];
    pad = next;
    window.clearTimeout(timer);
    timer = window.setTimeout(persist, 200);
    board.emit();
  },
  hold(on: boolean) { held = on; if (!on && pad) persist(); },
  canUndo: () => past.length > 0,
  undo() {
    const last = past.pop();
    if (!last) return;
    pad = restore(last, pad ?? EMPTY);
    persist();
    board.emit();
  },
  /** Used by the pop-out box on other pages. False when all nine places are taken. */
  putOnPad(spec: PanelSpec): boolean {
    const base = pad ?? openingSpecs().reduce((s, o) => addPanel(s, o).state, EMPTY);
    const made = addPanel(base, spec);
    if (!made.id) return false;
    if (pad) past = [...past.slice(-19), pad];
    pad = made.state;
    arrived = made.id;
    persist();
    board.emit();
    return true;
  },
};
/** The panel the pop-out box just put here, once, so the pad can go to it. */
export const takeArrived = () => { const id = arrived; arrived = null; return id; };
window.addEventListener('pagehide', () => { if (pad) persist(); });
export const usePad = () => useSyncExternalStore(board.subscribe, padStore.get);

/* ---------- work items, the same list the maintenance map keeps ---------- */
const work = makeSignal();
let rawTasks: string | null = null;
let tasks: MaintenanceTask[] = [];
const realTasks = (): MaintenanceTask[] => {
  let raw: string | null = null;
  try { raw = localStorage.getItem(MAINTENANCE_STORAGE); } catch { return tasks; }
  if (raw !== rawTasks) {
    rawTasks = raw;
    try { tasks = normalizeTasks(JSON.parse(raw || '[]')); } catch { tasks = []; }
  }
  return tasks;
};
// A box showing the maintenance map writes the same storage from its own frame.
window.addEventListener('storage', (e) => { if (e.key === MAINTENANCE_STORAGE || e.key === null) work.emit(); });

const sampleTask = (id: string, building: 'sail' | 'surf', floor: number, roomId: string, category: MaintenanceTask['category'], priority: MaintenanceTask['priority'], note: string, longLead = false): MaintenanceTask =>
  ({ id: `sample-${id}`, building, floor, roomId, category, priority, status: 'open', note, ...(longLead ? { longLead } : {}), createdAt: '', updatedAt: '' });
const SAMPLE: MaintenanceTask[] = [
  sampleTask('1', 'sail', 2, '2203', 'Plumbing', 'high', 'Water under the bathroom sink'),
  sampleTask('2', 'surf', 3, '3307', 'HVAC', 'high', 'No cool air in the living room'),
  sampleTask('3', 'sail', 4, '2410', 'Furniture', 'medium', 'Desk drawer off its rail'),
  sampleTask('4', 'surf', 1, '3105', 'Electrical', 'medium', 'Hall light flickers', true),
  sampleTask('5', 'sail', 2, '2211', 'Paint & walls', 'low', 'Scuffs behind the couch'),
];
let sample: MaintenanceTask[] | null = null;
export const workStore = {
  get: () => sample ?? realTasks(),
  isSample: () => sample !== null,
  setSample(on: boolean) { sample = on ? SAMPLE : null; work.emit(); },
  update(change: (t: MaintenanceTask[]) => MaintenanceTask[]) {
    if (sample) sample = change(sample);
    else { tasks = changeTasks(realTasks(), change); rawTasks = JSON.stringify(tasks); }
    work.emit();
  },
  /** A real job always goes to the real list, so logging one ends the sample day. */
  log(task: MaintenanceTask) { sample = null; workStore.update((t) => upsertTask(t, task)); },
};
export const useWork = () => useSyncExternalStore(work.subscribe, workStore.get);
export const useSample = () => useSyncExternalStore(work.subscribe, workStore.isSample);

/* ---------- live 3D pages ---------- */
// Each open page is a full copy of the site with its own 3D view. Browsers drop
// the oldest view when too many run, so only the most recent few stay live.
const MAX_AWAKE = window.matchMedia('(max-width: 759px)').matches ? 2 : 3;
const frames = makeSignal();
let awake: string[] = [];
export const frameStore = {
  wake(id: string) { if (awake[awake.length - 1] === id) return; awake = [...awake.filter((a) => a !== id), id].slice(-MAX_AWAKE); frames.emit(); },
  release(id: string) { if (!awake.includes(id)) return; awake = awake.filter((a) => a !== id); frames.emit(); },
};
export const useAwake = (id: string) => useSyncExternalStore(frames.subscribe, () => awake.includes(id));
