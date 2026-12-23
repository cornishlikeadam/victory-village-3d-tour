// Maintenance tasks for the floor map. Pure data helpers plus a small
// localStorage wrapper: a task is a note about one room, with a category,
// a priority and a status. Nothing here talks to a server, so the board
// works on the static phone build too.
export type MaintenancePriority = 'low' | 'medium' | 'high';
export type MaintenanceStatus = 'open' | 'doing' | 'done';
export type MaintenanceCategory =
  | 'Plumbing' | 'Electrical' | 'HVAC' | 'Paint & walls' | 'Furniture' | 'Cleaning' | 'Appliance' | 'Other';

export interface MaintenanceTask {
  id: string;
  roomId: string;
  building: 'sail' | 'surf';
  floor: number;
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  note: string;
  /** Waiting on a part or vendor: the estimate adds a month. */
  longLead?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RoomMarker {
  count: number;
  tone: 'high' | 'medium' | 'low' | 'done';
}

export const MAINTENANCE_STORAGE = 'vv3d-maintenance-v1';
export const MAINTENANCE_CATEGORIES: MaintenanceCategory[] = ['Plumbing', 'Electrical', 'HVAC', 'Paint & walls', 'Furniture', 'Cleaning', 'Appliance', 'Other'];
export const MAINTENANCE_PRIORITIES: MaintenancePriority[] = ['low', 'medium', 'high'];
export const MAINTENANCE_STATUSES: MaintenanceStatus[] = ['open', 'doing', 'done'];
export const PRIORITY_LABEL: Record<MaintenancePriority, string> = { low: 'Low', medium: 'Medium', high: 'High' };
export const STATUS_LABEL: Record<MaintenanceStatus, string> = { open: 'Open', doing: 'In progress', done: 'Done' };
export const PRIORITY_RANK: Record<MaintenancePriority, number> = { low: 1, medium: 2, high: 3 };
const STATUS_RANK: Record<MaintenanceStatus, number> = { open: 0, doing: 1, done: 2 };

export const roomKey = (building: string, floor: number, roomId: string) => `${building}-${floor}-${roomId}`;

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === 'string' && (list as readonly string[]).includes(value);

/** Keep only well-formed tasks; damaged entries are dropped, never guessed. */
export function normalizeTasks(value: unknown): MaintenanceTask[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: MaintenanceTask[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const t = raw as Record<string, unknown>;
    if (typeof t.id !== 'string' || !t.id || seen.has(t.id)) continue;
    if (typeof t.roomId !== 'string' || !t.roomId) continue;
    if (t.building !== 'sail' && t.building !== 'surf') continue;
    const floor = Number(t.floor);
    if (!Number.isInteger(floor)) continue;
    seen.add(t.id);
    out.push({
      id: t.id,
      roomId: t.roomId,
      building: t.building,
      floor,
      category: isOneOf(MAINTENANCE_CATEGORIES, t.category) ? t.category : 'Other',
      priority: isOneOf(MAINTENANCE_PRIORITIES, t.priority) ? t.priority : 'medium',
      status: isOneOf(MAINTENANCE_STATUSES, t.status) ? t.status : 'open',
      note: typeof t.note === 'string' ? t.note.slice(0, 600) : '',
      ...(t.longLead === true ? { longLead: true } : {}),
      createdAt: typeof t.createdAt === 'string' ? t.createdAt : '',
      updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : '',
    });
  }
  return out;
}

export function tasksForRoom(tasks: MaintenanceTask[], building: string, floor: number, roomId: string): MaintenanceTask[] {
  return tasks
    .filter((t) => t.building === building && t.floor === floor && t.roomId === roomId)
    .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || b.updatedAt.localeCompare(a.updatedAt));
}

export function upsertTask(tasks: MaintenanceTask[], task: MaintenanceTask): MaintenanceTask[] {
  const i = tasks.findIndex((t) => t.id === task.id);
  if (i < 0) return [task, ...tasks];
  const next = [...tasks];
  next[i] = task;
  return next;
}

export function removeTask(tasks: MaintenanceTask[], id: string): MaintenanceTask[] {
  return tasks.filter((t) => t.id !== id);
}

export function setTaskStatus(tasks: MaintenanceTask[], id: string, status: MaintenanceStatus, now = new Date().toISOString()): MaintenanceTask[] {
  return tasks.map((t) => (t.id === id ? { ...t, status, updatedAt: now } : t));
}

/** Per-room blip data: open work wins, highest priority sets the colour. */
export function roomMarkers(tasks: MaintenanceTask[]): Record<string, RoomMarker> {
  const byRoom = new Map<string, MaintenanceTask[]>();
  for (const t of tasks) {
    const key = roomKey(t.building, t.floor, t.roomId);
    const list = byRoom.get(key);
    if (list) list.push(t);
    else byRoom.set(key, [t]);
  }
  const out: Record<string, RoomMarker> = {};
  for (const [key, list] of byRoom) {
    const active = list.filter((t) => t.status !== 'done');
    if (active.length) {
      const top = active.reduce((a, b) => (PRIORITY_RANK[b.priority] > PRIORITY_RANK[a.priority] ? b : a));
      out[key] = { count: active.length, tone: top.priority };
    } else {
      out[key] = { count: 0, tone: 'done' };
    }
  }
  return out;
}

export function taskTotals(tasks: MaintenanceTask[]) {
  return {
    open: tasks.filter((t) => t.status === 'open').length,
    doing: tasks.filter((t) => t.status === 'doing').length,
    done: tasks.filter((t) => t.status === 'done').length,
    high: tasks.filter((t) => t.status !== 'done' && t.priority === 'high').length,
    rooms: new Set(tasks.filter((t) => t.status !== 'done').map((t) => roomKey(t.building, t.floor, t.roomId))).size,
  };
}

/** Which trade a category goes to (water is not AC). */
export const TRADE_BY_CATEGORY: Record<MaintenanceCategory, string> = {
  Plumbing: 'Water',
  Electrical: 'Electrical',
  HVAC: 'AC & heat',
  'Paint & walls': 'Paint & walls',
  Furniture: 'Furniture',
  Cleaning: 'Housekeeping',
  Appliance: 'Appliances',
  Other: 'General',
};

/** One email-ready dispatch, grouped by trade, for the open work. */
export function dispatchSummary(tasks: MaintenanceTask[], siteLabel = 'Victory Village'): { subject: string; body: string; groups: Array<{ trade: string; tasks: MaintenanceTask[] }> } {
  const open = tasks.filter((t) => t.status !== 'done');
  const byTrade = new Map<string, MaintenanceTask[]>();
  for (const t of open) {
    const trade = TRADE_BY_CATEGORY[t.category];
    const list = byTrade.get(trade);
    if (list) list.push(t);
    else byTrade.set(trade, [t]);
  }
  const groups = [...byTrade.entries()]
    .map(([trade, list]) => ({ trade, tasks: [...list].sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || a.roomId.localeCompare(b.roomId)) }))
    .sort((a, b) => b.tasks.length - a.tasks.length || a.trade.localeCompare(b.trade));
  const urgent = open.filter((t) => t.priority === 'high').length;
  const subject = `${siteLabel} maintenance · ${open.length} open${urgent ? ` · ${urgent} high priority` : ''}`;
  const lines = [`${siteLabel} maintenance dispatch`, `${open.length} open tasks${urgent ? `, ${urgent} high priority` : ''}`, ''];
  for (const group of groups) {
    lines.push(`${group.trade.toUpperCase()} (${group.tasks.length})`);
    for (const t of group.tasks) {
      lines.push(`- ${t.building.toUpperCase()} ${t.roomId} · ${t.priority.toUpperCase()} · ${t.note || `${t.category} task`}${t.longLead ? ' [waiting on part/vendor]' : ''}`);
    }
    lines.push('');
  }
  if (!groups.length) lines.push('Nothing open. ');
  return { subject, body: lines.join('\n'), groups };
}

const TASK_HOURS: Record<MaintenancePriority, number> = { high: 5, medium: 2.5, low: 1 };
/** Task-hours one coordinator and crew can clear in a working day. */
const CREW_HOURS_PER_DAY = 12;
/** A part or vendor item is not done inside a month, no matter the plan. */
const LONG_LEAD_DAYS = 30;

/**
 * Rough time to clear the open work. `adherence` is 0..1: 1 = follow the plan.
 * `crew` scales the crew (1 = the baseline team). This is a demo estimate,
 * not a promise about any real job.
 */
export function estimateCompletion(tasks: MaintenanceTask[], adherence: number, crew = 1): { days: number; label: string; longLead: boolean } {
  const open = tasks.filter((t) => t.status !== 'done');
  const effort = open.reduce((sum, t) => sum + TASK_HOURS[t.priority], 0);
  const a = Math.max(0, Math.min(1, Number.isFinite(adherence) ? adherence : 1));
  const crewFactor = Math.max(0.25, Math.min(4, Number.isFinite(crew) ? crew : 1));
  const longLead = open.some((t) => t.longLead === true);
  let days = effort / CREW_HOURS_PER_DAY / (0.4 + 0.6 * a) / crewFactor;
  if (longLead) days = Math.max(days, LONG_LEAD_DAYS);
  days = Math.max(open.length ? 0.25 : 0, days);
  const label = !open.length ? 'clear'
    : days < 1 ? `${Math.max(1, Math.round(days * 8))} hours`
      : days < 7 ? `${Math.round(days * 10) / 10} ${Math.round(days * 10) / 10 === 1 ? 'day' : 'days'}`
        : days < 28 ? (() => { const weeks = Math.max(1, Math.round(days / 7)); return `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`; })()
          : (() => { const months = Math.max(1, Math.round(days / 30)); return `${months} ${months === 1 ? 'month' : 'months'}`; })();
  return { days, label, longLead };
}

/** A stable id without needing crypto.randomUUID on older phones. */
export function newTaskId(now = Date.now(), random = Math.random()): string {
  return `m-${now.toString(36)}-${Math.floor(random * 1e6).toString(36)}`;
}

export function readTasks(): MaintenanceTask[] {
  try {
    return normalizeTasks(JSON.parse(localStorage.getItem(MAINTENANCE_STORAGE) || '[]'));
  } catch {
    return [];
  }
}

export function writeTasks(tasks: MaintenanceTask[]): void {
  try {
    localStorage.setItem(MAINTENANCE_STORAGE, JSON.stringify(tasks));
  } catch {
    /* storage blocked: kept for this visit only */
  }
}

/**
 * Change the saved list as it is now, not as this page last saw it: the pad can
 * have the maintenance map and its own work list open side by side.
 * `known` is only used when the browser blocks storage.
 */
export function changeTasks(known: MaintenanceTask[], change: (tasks: MaintenanceTask[]) => MaintenanceTask[]): MaintenanceTask[] {
  let saved: string | null = null;
  try { saved = localStorage.getItem(MAINTENANCE_STORAGE); } catch { /* storage blocked */ }
  const next = change(saved === null ? known : readTasks());
  writeTasks(next);
  return next;
}

export const REMINDER_STORAGE = 'vv3d-maintenance-reminder';

/** A morning reminder is a saved time, not a push: it shows when the app opens. */
export function readReminder(): string | null {
  try {
    const value = localStorage.getItem(REMINDER_STORAGE);
    return value && /^\d{2}:\d{2}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeReminder(time: string | null): void {
  try {
    if (time) localStorage.setItem(REMINDER_STORAGE, time);
    else localStorage.removeItem(REMINDER_STORAGE);
  } catch {
    /* storage blocked */
  }
}
