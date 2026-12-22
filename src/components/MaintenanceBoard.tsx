// The maintenance board: the architect floor map plus one room's task log.
// Tasks save to this device (localStorage); nothing here needs a backend.
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, MapPin, Plus, Trash2, Wrench } from 'lucide-react';
import type { TourFloor, TourItem } from '../data/tour3dPlan';
import type { TourItemProgress } from '../lib/tour3d';
import {
  MAINTENANCE_CATEGORIES, MAINTENANCE_PRIORITIES, MAINTENANCE_STATUSES, PRIORITY_LABEL, STATUS_LABEL,
  newTaskId, readTasks, removeTask, roomMarkers, setTaskStatus, taskTotals, tasksForRoom, upsertTask, writeTasks,
  type MaintenanceCategory, type MaintenancePriority, type MaintenanceTask, type RoomMarker,
} from '../lib/maintenance';
import { FloorMap, itemTitle } from './FloorMap';
import './maintenance.css';

type Filter = 'all' | 'open' | 'high' | 'done';
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'high', label: 'High' },
  { id: 'done', label: 'Done' },
];

const PRIORITY_CLASS: Record<MaintenancePriority, string> = {
  high: 'bg-red-500/20 text-red-300',
  medium: 'bg-amber-500/20 text-amber-300',
  low: 'bg-sky-500/20 text-sky-300',
};

export function MaintenanceBoard({ floor, selected, onSelect, progress, modelDone }: {
  floor: TourFloor;
  selected: TourItem | null;
  onSelect: (id: string) => void;
  progress: Record<string, TourItemProgress>;
  modelDone: (item: TourItem) => boolean;
}) {
  const [tasks, setTasks] = useState<MaintenanceTask[]>(readTasks);
  const [filter, setFilter] = useState<Filter>('all');
  const [category, setCategory] = useState<MaintenanceCategory>('Plumbing');
  const [priority, setPriority] = useState<MaintenancePriority>('medium');
  const [note, setNote] = useState('');

  useEffect(() => { writeTasks(tasks); }, [tasks]);
  // A note typed for one room must not follow you to the next.
  useEffect(() => { setNote(''); }, [selected?.id]);

  const items = useMemo(() => [...floor.units, ...floor.spaces, ...floor.vertical], [floor]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const floorMarkers = useMemo(() => {
    const prefix = `${floor.building}-${floor.level}-`;
    const out: Record<string, RoomMarker> = {};
    for (const [key, marker] of Object.entries(roomMarkers(tasks))) {
      if (key.startsWith(prefix)) out[key.slice(prefix.length)] = marker;
    }
    return out;
  }, [tasks, floor.building, floor.level]);

  const totals = useMemo(() => taskTotals(tasks.filter((t) => t.building === floor.building)), [tasks, floor.building]);
  const roomTasks = selected ? tasksForRoom(tasks, floor.building, floor.level, selected.id) : [];
  const shownTasks = roomTasks.filter((t) =>
    filter === 'all' ? true : filter === 'open' ? t.status !== 'done' : filter === 'high' ? t.status !== 'done' && t.priority === 'high' : t.status === 'done');
  const floorOpen = tasks
    .filter((t) => t.building === floor.building && t.floor === floor.level && t.status !== 'done')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const addTask = () => {
    if (!selected) return;
    const now = new Date().toISOString();
    setTasks((list) => upsertTask(list, {
      id: newTaskId(), roomId: selected.id, building: floor.building, floor: floor.level,
      category, priority, status: 'open', note: note.trim().slice(0, 600), createdAt: now, updatedAt: now,
    }));
    setNote('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-mono text-[0.75rem] text-[rgb(var(--c-a1a1a6))]">
          Open {totals.open} · In progress {totals.doing} · Done {totals.done} · High {totals.high} · {totals.rooms} rooms
        </p>
        <div className="ml-auto flex gap-1 rounded-full border hairline-border-strong p-1" role="group" aria-label="Filter tasks">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}
              className={`min-h-9 rounded-full px-3 text-[0.75rem] font-medium ${filter === f.id ? 'bg-[rgb(var(--c-f59e0b)/0.16)] text-[rgb(var(--c-e9b44c))]' : 'text-[rgb(var(--c-a1a1a6))]'}`}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(360px,460px)] lg:items-start">
        <div className="min-w-0">
          <FloorMap floor={floor} selectedId={selected?.id ?? null} progress={progress} modelDone={modelDone} onSelect={onSelect} markers={floorMarkers} />
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[0.75rem] text-[rgb(var(--c-a1a1a6))]" aria-label="Maintenance legend">
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" /> High</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-amber-600" aria-hidden="true" /> Medium</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-blue-600" aria-hidden="true" /> Low</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-green-600" aria-hidden="true" /> Done</span>
          </p>
        </div>

        <aside className="min-w-0 rounded-[14px] border hairline-border bg-[rgb(var(--c-19191b))] p-4">
          {selected ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-[1.15rem] font-semibold leading-tight">{itemTitle(selected)}</h3>
                  <p className="mt-0.5 text-[0.8125rem] text-[rgb(var(--c-85858b))]">
                    {selected.planType ? `${selected.planType} · ` : ''}Floor {floor.level}
                  </p>
                </div>
                <span className="rounded-full border hairline-border-strong px-2.5 py-1 font-mono text-[0.6875rem] text-[rgb(var(--c-a1a1a6))]">
                  {roomTasks.filter((t) => t.status !== 'done').length} open
                </span>
              </div>

              <form onSubmit={(e) => { e.preventDefault(); addTask(); }} className="mt-3 space-y-2 rounded-[12px] border hairline-border bg-[rgb(var(--c-232325)/0.4)] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[0.75rem] text-[rgb(var(--c-a1a1a6))]">
                    Category
                    <select value={category} onChange={(e) => setCategory(e.target.value as MaintenanceCategory)}
                      className="min-h-9 rounded-[8px] border hairline-border-strong bg-[rgb(var(--c-19191b))] px-2 text-[0.8125rem] text-[rgb(var(--c-ededed))]">
                      {MAINTENANCE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                  <div className="flex gap-1 rounded-full border hairline-border-strong p-1" role="group" aria-label="Priority">
                    {MAINTENANCE_PRIORITIES.map((p) => (
                      <button key={p} type="button" aria-pressed={priority === p} onClick={() => setPriority(p)}
                        className={`min-h-7 rounded-full px-2.5 text-[0.6875rem] font-semibold ${priority === p ? PRIORITY_CLASS[p] : 'text-[rgb(var(--c-85858b))]'}`}>
                        {PRIORITY_LABEL[p]}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="What needs attention? e.g. slow drain in bath A"
                  aria-label="Maintenance note"
                  className="w-full rounded-[8px] border hairline-border-strong bg-[rgb(var(--c-19191b))] p-2 text-[0.875rem] text-[rgb(var(--c-ededed))] placeholder:text-[rgb(var(--c-85858b))]"
                />
                <button type="submit" className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)] px-4 text-[0.8125rem] font-medium">
                  <Plus size={14} aria-hidden="true" /> Log task
                </button>
              </form>

              <ul className="mt-3 space-y-2">
                {shownTasks.map((t) => (
                  <li key={t.id} className="rounded-[10px] border hairline-border bg-[rgb(var(--c-232325))] p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold ${PRIORITY_CLASS[t.priority]}`}>{PRIORITY_LABEL[t.priority]}</span>
                      <span className="rounded-full border hairline-border px-2 py-0.5 text-[0.6875rem] text-[rgb(var(--c-a1a1a6))]">{t.category}</span>
                      <button type="button" onClick={() => setTasks((list) => removeTask(list, t.id))} aria-label={`Delete ${t.category} task`}
                        className="ml-auto grid h-9 w-9 place-items-center rounded-full text-[rgb(var(--c-85858b))] hover:text-[rgb(var(--c-e5484d))]">
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                    {t.note && <p className="mt-1.5 text-[0.875rem] leading-relaxed">{t.note}</p>}
                    <div className="mt-2 flex gap-1" role="group" aria-label="Task status">
                      {MAINTENANCE_STATUSES.map((s) => (
                        <button key={s} type="button" aria-pressed={t.status === s} onClick={() => setTasks((list) => setTaskStatus(list, t.id, s))}
                          className={`min-h-8 rounded-full border px-2.5 text-[0.6875rem] ${t.status === s ? 'border-[rgb(var(--c-4cc38a)/0.5)] bg-[rgb(var(--c-4cc38a)/0.12)] text-[rgb(var(--c-6ee7b7))]' : 'hairline-border text-[rgb(var(--c-85858b))]'}`}>
                          {STATUS_LABEL[s]}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
                {shownTasks.length === 0 && (
                  <li className="rounded-[10px] border border-dashed hairline-border-strong p-4 text-center text-[0.8125rem] text-[rgb(var(--c-85858b))]">
                    No tasks {filter === 'all' ? 'for this room yet' : `matching “${FILTERS.find((f) => f.id === filter)?.label}”`}.
                  </li>
                )}
              </ul>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <MapPin size={18} className="text-[rgb(var(--c-f59e0b))]" aria-hidden="true" />
                <h3 className="text-[1.05rem] font-semibold">Pick a room on the map</h3>
              </div>
              <p className="mt-1 text-[0.8125rem] leading-relaxed text-[rgb(var(--c-a1a1a6))]">
                Tap any rectangle to log a maintenance note, set its priority and track it to done.
              </p>
              <h4 className="mt-4 flex items-center gap-1.5 text-[0.8125rem] font-medium text-[rgb(var(--c-a1a1a6))]">
                <Wrench size={14} aria-hidden="true" /> Open on this floor
              </h4>
              {floorOpen.length ? (
                <ul className="mt-2 space-y-1.5">
                  {floorOpen.slice(0, 12).map((t) => (
                    <li key={t.id}>
                      <button type="button" onClick={() => onSelect(t.roomId)}
                        className="flex w-full items-center gap-2 rounded-[8px] border hairline-border px-2.5 py-2 text-left text-[0.8125rem] hover:bg-[rgb(var(--c-232325))]">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${t.priority === 'high' ? 'bg-red-500' : t.priority === 'medium' ? 'bg-amber-500' : 'bg-sky-500'}`} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{t.note || `${t.category} task`}</span>
                        <span className="shrink-0 font-mono text-[0.6875rem] text-[rgb(var(--c-85858b))]">{byId.get(t.roomId)?.id ?? t.roomId}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 flex items-center gap-1.5 text-[0.8125rem] text-[rgb(var(--c-85858b))]"><AlertTriangle size={13} aria-hidden="true" /> No open maintenance on this floor.</p>
              )}
              <p className="mt-4 border-t hairline-border pt-3 font-mono text-[0.6875rem] leading-relaxed text-[rgb(var(--c-85858b))]">
                Saved on this device. Export from the checker to move answers to another device.
              </p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
