// Local-first store for the Victory Village Operations Suite ('vv3d-ops-v1').
// Uses pure reducers so unit tests can verify every transition cleanly without DOM APIs.
import { useSyncExternalStore } from 'react';
import { opsId } from './formula.ts';
import { createEmptyState, createSeedState } from './seed.ts';
import type {
  CommsMessage,
  ContactRecord,
  InventoryItem,
  OpsState,
  ProjectRecord,
  ProjectTask,
  PropertyRecord,
  ShiftRecord,
  StockLocation,
  SurveyRecord,
  SurveyResponse,
  TimeEntry,
} from './types.ts';

export const OPS_STORAGE = 'vv3d-ops-v1';

/* ---------- pure reducers ---------- */

export function assignContactToProject(state: OpsState, projectId: string, contactId: string): OpsState {
  const project = state.projects.find((p) => p.id === projectId);
  if (!project || !state.contacts.some((c) => c.id === contactId)) return state;
  if (project.contactIds.includes(contactId)) return state;
  return {
    ...state,
    projects: state.projects.map((p) => (p.id === projectId ? { ...p, contactIds: [...p.contactIds, contactId], updatedAt: new Date().toISOString().slice(0, 10) } : p)),
  };
}

export function unassignContactFromProject(state: OpsState, projectId: string, contactId: string): OpsState {
  return {
    ...state,
    projects: state.projects.map((p) => (p.id === projectId ? { ...p, contactIds: p.contactIds.filter((id) => id !== contactId) } : p)),
  };
}

export function addProjectTask(state: OpsState, projectId: string, task: Omit<ProjectTask, 'id'>): OpsState {
  const created: ProjectTask = { ...task, id: opsId('pt') };
  return {
    ...state,
    projects: state.projects.map((p) => (p.id === projectId ? { ...p, tasks: [created, ...p.tasks], updatedAt: new Date().toISOString().slice(0, 10) } : p)),
  };
}

export function addProject(state: OpsState, project: Omit<ProjectRecord, 'id' | 'updatedAt'>): OpsState {
  const created: ProjectRecord = { ...project, id: opsId('proj'), updatedAt: new Date().toISOString().slice(0, 10) };
  return { ...state, projects: [created, ...state.projects] };
}

export function addContact(state: OpsState, contact: Omit<ContactRecord, 'id'>): OpsState {
  return { ...state, contacts: [{ ...contact, id: opsId('c') }, ...state.contacts] };
}

export function sendCommsMessage(state: OpsState, msg: Omit<CommsMessage, 'id' | 'createdAt' | 'reactions'>): OpsState {
  const created: CommsMessage = {
    ...msg,
    id: opsId('msg'),
    createdAt: new Date().toISOString().slice(0, 16),
    reactions: {},
  };
  return { ...state, messages: [...state.messages, created] };
}

export function shareSurveyToChannel(state: OpsState, surveyId: string, channelId: string, author = 'Elena Torres', role = 'SCADhome Mentor'): OpsState {
  const survey = state.surveys.find((s) => s.id === surveyId);
  if (!survey || !state.channels.some((c) => c.id === channelId)) return state;
  const published = state.surveys.map((s) => (s.id === surveyId ? { ...s, published: true, targetChannelId: channelId } : s));
  return sendCommsMessage(
    { ...state, surveys: published },
    {
      channelId,
      author,
      role,
      body: `Please take 30 seconds to fill out "${survey.title}". ${survey.description}`,
      surveyId,
    },
  );
}

export function submitSurveyResponse(state: OpsState, surveyId: string, response: Omit<SurveyResponse, 'id' | 'submittedAt'>): OpsState {
  const created: SurveyResponse = { ...response, id: opsId('rsp'), submittedAt: new Date().toISOString().slice(0, 10) };
  return {
    ...state,
    surveys: state.surveys.map((s) => (s.id === surveyId ? { ...s, responses: [created, ...s.responses] } : s)),
  };
}

export function addSurvey(state: OpsState, survey: Omit<SurveyRecord, 'id' | 'createdAt' | 'responses'>): OpsState {
  const created: SurveyRecord = { ...survey, id: opsId('srv'), createdAt: new Date().toISOString().slice(0, 10), responses: [] };
  return { ...state, surveys: [created, ...state.surveys] };
}

export function adjustInventoryStock(
  state: OpsState,
  sku: string,
  kind: 'receive' | 'pull' | 'transfer' | 'recount',
  qty: number,
  options: { roomNumber?: string; taskId?: string; note?: string; toLocation?: StockLocation } = {},
): OpsState {
  const item = state.inventory.find((i) => i.sku === sku);
  if (!item) return state;
  const signedDelta = kind === 'pull' ? -Math.abs(qty) : kind === 'receive' ? Math.abs(qty) : kind === 'recount' ? qty - item.onHand : 0;
  const nextQty = kind === 'recount' ? Math.max(0, qty) : kind === 'transfer' ? item.onHand : Math.max(0, item.onHand + signedDelta);
  const nextLocation = kind === 'transfer' && options.toLocation ? options.toLocation : item.location;
  const movement = {
    id: opsId('mv'),
    sku,
    itemName: item.name,
    kind,
    qty: kind === 'transfer' ? qty : nextQty - item.onHand,
    fromLocation: item.location,
    toLocation: kind === 'transfer' ? nextLocation : kind === 'receive' ? item.location : undefined,
    roomNumber: options.roomNumber,
    taskId: options.taskId,
    note: options.note?.trim() || `${kind} ${qty} ${item.unit}`,
    at: new Date().toISOString().slice(0, 10),
  };
  return {
    ...state,
    inventory: state.inventory.map((i) => (i.sku === sku ? { ...i, onHand: nextQty, location: nextLocation } : i)),
    movements: [movement, ...state.movements],
  };
}

export function addInventoryItem(state: OpsState, item: InventoryItem): OpsState {
  if (state.inventory.some((i) => i.sku === item.sku)) return state;
  return { ...state, inventory: [item, ...state.inventory] };
}

export function lowStockItems(items: InventoryItem[]): InventoryItem[] {
  return items.filter((i) => i.onHand <= i.minStock);
}

export function toggleShiftBreak(state: OpsState, shiftId: string, breakUntil = '15 min'): OpsState {
  return {
    ...state,
    shifts: state.shifts.map((s) => {
      if (s.id !== shiftId) return s;
      if (s.status === 'break') return { ...s, status: 'active', breakUntil: undefined };
      return { ...s, status: 'break', breakUntil };
    }),
  };
}

export function requestShiftSwap(state: OpsState, shiftId: string, toPersonId: string, toName: string, reason: string): OpsState {
  const shift = state.shifts.find((s) => s.id === shiftId);
  if (!shift || shift.personId === toPersonId) return state;
  const swap = {
    id: opsId('sw'),
    shiftId,
    fromPersonId: shift.personId,
    fromName: shift.personName,
    toPersonId,
    toName,
    reason: reason.trim() || 'Schedule handoff',
    status: 'pending' as const,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  return {
    ...state,
    shifts: state.shifts.map((s) => (s.id === shiftId ? { ...s, status: 'swapping', swapWithId: toPersonId, swapWithName: toName } : s)),
    swaps: [swap, ...state.swaps],
  };
}

export function approveShiftSwap(state: OpsState, swapId: string): OpsState {
  const swap = state.swaps.find((sw) => sw.id === swapId);
  if (!swap || swap.status !== 'pending') return state;
  return {
    ...state,
    swaps: state.swaps.map((sw) => (sw.id === swapId ? { ...sw, status: 'approved' } : sw)),
    shifts: state.shifts.map((s) => (s.id === swap.shiftId
      ? { ...s, personId: swap.toPersonId, personName: swap.toName, status: 'active', swapWithId: undefined, swapWithName: undefined, notes: `Swapped from ${swap.fromName}` }
      : s)),
  };
}

export function declineShiftSwap(state: OpsState, swapId: string): OpsState {
  const swap = state.swaps.find((sw) => sw.id === swapId);
  if (!swap) return state;
  return {
    ...state,
    swaps: state.swaps.map((sw) => (sw.id === swapId ? { ...sw, status: 'declined' } : sw)),
    shifts: state.shifts.map((s) => (s.id === swap.shiftId ? { ...s, status: 'active', swapWithId: undefined, swapWithName: undefined } : s)),
  };
}

export function addShift(state: OpsState, shift: Omit<ShiftRecord, 'id'>): OpsState {
  return { ...state, shifts: [...state.shifts, { ...shift, id: opsId('sh') }] };
}

export function startTimer(state: OpsState, timer: { propertyId: string; projectId?: string; personName: string; taskLabel: string }, nowIso = new Date().toISOString()): OpsState {
  return { ...state, activeTimer: { ...timer, startedAt: nowIso } };
}

export function stopTimer(state: OpsState, nowMs = Date.now()): OpsState {
  const timer = state.activeTimer;
  if (!timer) return state;
  const elapsedMin = Math.max(1, Math.round((nowMs - Date.parse(timer.startedAt)) / 60_000));
  const entry: TimeEntry = {
    id: opsId('tm'),
    propertyId: timer.propertyId,
    projectId: timer.projectId,
    personName: timer.personName,
    taskLabel: timer.taskLabel,
    minutes: elapsedMin,
    date: new Date(nowMs).toISOString().slice(0, 10),
    notes: 'Tracked via live timer',
  };
  return { ...state, activeTimer: null, timeEntries: [entry, ...state.timeEntries] };
}

export function addProperty(state: OpsState, property: Omit<PropertyRecord, 'id'>): OpsState {
  return { ...state, properties: [...state.properties, { ...property, id: opsId('prop') }] };
}

/* ---------- localStorage-backed store ---------- */

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

const readSaved = (): OpsState => {
  try {
    const raw = localStorage.getItem(OPS_STORAGE);
    if (!raw) return createSeedState();
    const parsed = JSON.parse(raw) as Partial<OpsState>;
    if (parsed?.version !== 1 || !Array.isArray(parsed.properties) || !Array.isArray(parsed.contacts)) {
      return createSeedState();
    }
    return parsed as OpsState;
  } catch {
    return createSeedState();
  }
};

let current: OpsState | null = null;
const ensure = (): OpsState => {
  if (!current) current = readSaved();
  return current;
};

const write = (next: OpsState) => {
  current = next;
  try {
    localStorage.setItem(OPS_STORAGE, JSON.stringify(next));
  } catch {
    /* storage blocked: kept for this visit only */
  }
  emit();
};

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === OPS_STORAGE || e.key === null) {
      current = readSaved();
      emit();
    }
  });
}

export const opsStore = {
  get: ensure,
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
  update(fn: (s: OpsState) => OpsState) {
    const before = ensure();
    const next = fn(before);
    if (next !== before) write(next);
  },
  useOwnRecords() {
    write(createEmptyState());
  },
  resetSample() {
    write(createSeedState());
  },
  setDraggedContact(id: string | null) {
    const before = ensure();
    if (before.draggedContactId === id) return;
    current = { ...before, draggedContactId: id };
    emit();
  },
};

export const useOps = () => useSyncExternalStore(opsStore.subscribe, opsStore.get);
