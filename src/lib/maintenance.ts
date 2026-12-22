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
