// The maintenance board: the architect floor map plus one room's task log.
// Tasks save to this device (localStorage); nothing here needs a backend.
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bell, Mail, MapPin, Package, Play, Plus, Trash2, Wrench } from 'lucide-react';
import { COUNT_ROOMS } from '../furniture/data';
import { InventoryTab } from '../ops/panels/InventoryTab';
import { adjustInventoryStock, lowStockItems, opsStore, useOps } from '../ops/store';
import '../ops/ops.css';
import type { TourFloor, TourItem } from '../data/tour3dPlan';
import type { TourItemProgress } from '../lib/tour3d';
import {
  MAINTENANCE_CATEGORIES, MAINTENANCE_PRIORITIES, MAINTENANCE_STATUSES, MAINTENANCE_STORAGE, PRIORITY_LABEL, STATUS_LABEL,
  dispatchSummary, newTaskId, readReminder, readTasks, removeTask, roomMarkers, setTaskStatus, taskTotals, tasksForRoom, upsertTask, writeReminder, changeTasks,
  type MaintenanceCategory, type MaintenancePriority, type MaintenanceTask, type RoomMarker,
} from '../lib/maintenance';
import { FloorMap, itemTitle } from './FloorMap';
import { MaintenanceDemo } from './MaintenanceDemo';
import './maintenance.css';

type Filter = 'all' | 'open' | 'high' | 'done';
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'high', label: 'High' },
  { id: 'done', label: 'Done' },
];

const PRIORITY_CLASS: Record<MaintenancePriority, string> = {
  high: 'bg-[#ff3b30]/12 text-[#c80014]',
  medium: 'bg-[#ff9500]/15 text-[#a84a00]',
  low: 'bg-[#af52de]/12 text-[#8944ab]',
};

export function MaintenanceBoard({ floor, selected, onSelect, progress, modelDone, onGoToRoom }: {
  floor: TourFloor;
  selected: TourItem | null;
  onSelect: (id: string) => void;
  progress: Record<string, TourItemProgress>;
  modelDone: (item: TourItem) => boolean;
  onGoToRoom?: (roomId: string) => void;
}) {
  const [tasks, setTasks] = useState<MaintenanceTask[]>(readTasks);
  const [filter, setFilter] = useState<Filter>('all');
  const [category, setCategory] = useState<MaintenanceCategory>('Plumbing');
  const [priority, setPriority] = useState<MaintenancePriority>('medium');
  const [note, setNote] = useState('');
  const [longLead, setLongLead] = useState(false);
  const [demo, setDemo] = useState(false);
  const [reminder, setReminder] = useState<string | null>(readReminder);
  const [sent, setSent] = useState('');
  const [boardTab, setBoardTab] = useState<'map' | 'inventory'>('map');
  const [partSku, setPartSku] = useState('');
  const ops = useOps();
  const lowCount = useMemo(() => lowStockItems(ops.inventory).length, [ops.inventory]);
  const selectedFurniture = useMemo(() => (selected ? COUNT_ROOMS.find((r) => r.building === floor.building && r.number === selected.id) : undefined), [selected, floor.building]);

  const changeSaved = (change: (list: MaintenanceTask[]) => MaintenanceTask[]) => setTasks(changeTasks(tasks, change));
  useEffect(() => {
    const sync = (e: StorageEvent) => { if (e.key === MAINTENANCE_STORAGE || e.key === null) setTasks(readTasks()); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  // A note typed for one room must not follow you to the next.
  useEffect(() => { setNote(''); }, [selected?.id]);

  const items = useMemo(() => [...floor.units, ...floor.spaces, ...floor.vertical], [floor]);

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

  const addTask = () => {
    if (!selected) return;
    logTask({ roomId: selected.id, category, priority, note, longLead });
    setNote('');
    setLongLead(false);
  };

  const logTask = (input: { roomId: string; category: MaintenanceCategory; priority: MaintenancePriority; note: string; longLead?: boolean }) => {
    const now = new Date().toISOString();
    changeSaved((list) => upsertTask(list, {
      id: newTaskId(), building: floor.building, floor: floor.level, status: 'open',
      createdAt: now, updatedAt: now, ...input, note: input.note.trim().slice(0, 600),
    }));
  };

  const dispatch = useMemo(
    () => dispatchSummary(tasks.filter((t) => t.building === floor.building), `Victory Village · ${floor.building === 'sail' ? 'Sail' : 'Surf'}`),
    [tasks, floor.building],
  );
  const openEmail = () => {
    window.location.href = `mailto:?subject=${encodeURIComponent(dispatch.subject)}&body=${encodeURIComponent(dispatch.body)}`;
  };
  const copyDispatch = async () => {
    try {
      await navigator.clipboard.writeText(`${dispatch.subject}\n\n${dispatch.body}`);
      setSent('Dispatch copied.');
    } catch {
      setSent('Copy blocked by the browser.');
    }
  };

  if (demo) {
    return <MaintenanceDemo
      floor={floor}
      selectedRoomId={selected?.id ?? null}
      onSelectRoom={onSelect}
      progress={progress}
      modelDone={modelDone}
      onAddTask={logTask}
      onClose={() => setDemo(false)}
      reminder={reminder}
      onReminder={(time) => { setReminder(time); writeReminder(time); }}
    />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-full border hairline-border-strong p-1 bg-white/70" role="group" aria-label="Maintenance view">
          <button type="button" aria-pressed={boardTab === 'map'} onClick={() => setBoardTab('map')}
            className={`min-h-9 whitespace-nowrap rounded-full px-3 text-[0.75rem] font-medium ${boardTab === 'map' ? 'bg-[#1d1d1f] text-white' : 'text-[rgb(var(--c-a1a1a6))]'}`}>
            Map &amp; orders
          </button>
          <button type="button" aria-pressed={boardTab === 'inventory'} onClick={() => setBoardTab('inventory')} data-testid="maint-inventory-tab"
            className={`inline-flex items-center gap-1.5 min-h-9 whitespace-nowrap rounded-full px-3 text-[0.75rem] font-medium ${boardTab === 'inventory' ? 'bg-[#1d1d1f] text-white' : 'text-[rgb(var(--c-a1a1a6))]'}`}>
            <Package size={13} strokeWidth={1.5} aria-hidden="true" />
            Inventory{lowCount > 0 ? ` (${lowCount} low)` : ''}
          </button>
        </div>
        <p className="font-mono text-[0.75rem] text-[rgb(var(--c-a1a1a6))]">
          Open {totals.open} · In progress {totals.doing} · Done {totals.done} · High {totals.high} · {totals.rooms} rooms
        </p>
        {boardTab === 'map' && (
          <div className="ml-auto flex gap-1 rounded-full border hairline-border-strong p-1" role="group" aria-label="Filter tasks">
            {FILTERS.map((f) => (
              <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}
                className={`min-h-9 rounded-full px-3 text-[0.75rem] font-medium ${filter === f.id ? 'bg-[rgb(var(--c-f59e0b)/0.16)] text-[rgb(var(--c-e9b44c))]' : 'text-[rgb(var(--c-a1a1a6))]'}`}>
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {boardTab === 'inventory' && (
        <div className="ops-page">
          <InventoryTab ops={ops} compact buildingFilter={floor.building} selectedRoomNumber={selected?.id ?? null} />
        </div>
      )}

      {boardTab === 'map' && <>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setDemo(true)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)] px-4 text-[0.8125rem] font-medium">
          <Play size={13} aria-hidden="true" /> Run demo
        </button>
        <button type="button" onClick={openEmail} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border hairline-border-strong bg-[rgb(var(--c-232325))] px-4 text-[0.8125rem]">
          <Mail size={13} aria-hidden="true" /> Email maintenance
        </button>
        <button type="button" onClick={() => void copyDispatch()} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border hairline-border-strong px-4 text-[0.8125rem] text-[rgb(var(--c-a1a1a6))]">
          Copy dispatch
        </button>
        {reminder && (
          <span className="inline-flex items-center gap-1.5 rounded-full border hairline-border px-3 py-1.5 font-mono text-[0.6875rem] text-[rgb(var(--c-a1a1a6))]">
            <Bell size={11} aria-hidden="true" /> Morning reminder {reminder}
            <button type="button" aria-label="Clear morning reminder" onClick={() => { setReminder(null); writeReminder(null); }} className="text-[rgb(var(--c-85858b))] hover:text-[rgb(var(--c-ededed))]">×</button>
          </span>
        )}
        {sent && <span role="status" className="font-mono text-[0.6875rem] text-[rgb(var(--c-e9b44c))]">{sent}</span>}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(360px,460px)] lg:items-start">
        <div className="min-w-0">
          <FloorMap floor={floor} selectedId={selected?.id ?? null} progress={progress} modelDone={modelDone} onSelect={onSelect} markers={floorMarkers} />
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[0.75rem] text-[rgb(var(--c-a1a1a6))]" aria-label="Maintenance legend">
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#e0251b]" aria-hidden="true" /> High</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#b45300]" aria-hidden="true" /> Medium</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#8944ab]" aria-hidden="true" /> Low</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#248a3d]" aria-hidden="true" /> Done</span>
          </p>
        </div>

        <aside className="min-w-0 vv-card rounded-[22px] border hairline-border bg-[rgb(var(--c-19191b))] p-4">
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
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[0.75rem] text-[rgb(var(--c-a1a1a6))]">
                    <input type="checkbox" checked={longLead} onChange={(e) => setLongLead(e.target.checked)} className="h-4 w-4 accent-[#248a3d]" />
                    Part or vendor needed
                  </label>
                  <button type="submit" className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)] px-4 text-[0.8125rem] font-medium">
                    <Plus size={14} aria-hidden="true" /> Log task
                  </button>
                </div>
              </form>

              <div className="mt-3 rounded-[12px] border hairline-border bg-[rgb(var(--c-232325)/0.35)] p-3 space-y-2">
                <p className="flex items-center gap-1.5 text-[0.75rem] font-semibold">
                  <Package size={13} strokeWidth={1.5} aria-hidden="true" /> Room inventory & parts
                </p>
                {selectedFurniture && (
                  <p className="font-mono text-[0.6875rem] text-[rgb(var(--c-a1a1a6))] tabular-nums">
                    Beds {selectedFurniture.counts.bed ?? 0} · Desks {selectedFurniture.counts.desk ?? 0} · Chairs {selectedFurniture.counts.chair ?? 0} · Storage {selectedFurniture.counts.storage ?? 0}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  <select value={partSku} onChange={(e) => setPartSku(e.target.value)} aria-label="Pull replacement part"
                    className="flex-1 min-w-[140px] min-h-9 rounded-[8px] border hairline-border-strong bg-[rgb(var(--c-19191b))] px-2 text-[0.75rem]">
                    <option value="">Pull part from stock…</option>
                    {ops.inventory.map((it) => (
                      <option key={it.sku} value={it.sku} disabled={it.onHand <= 0}>{it.name} ({it.onHand} left)</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!partSku}
                    className="min-h-9 rounded-full border hairline-border-strong bg-[rgb(var(--c-19191b))] px-3 text-[0.75rem] font-medium"
                    onClick={() => {
                      const item = ops.inventory.find((it) => it.sku === partSku);
                      if (!item) return;
                      opsStore.update((s) => adjustInventoryStock(s, item.sku, 'pull', 1, { roomNumber: selected.id, note: `Pulled for ${selected.id} maintenance` }));
                      logTask({ roomId: selected.id, category: item.category === 'HVAC' ? 'HVAC' : item.category === 'Plumbing' ? 'Plumbing' : item.category === 'Electrical' ? 'Electrical' : item.category === 'Furniture' ? 'Furniture' : 'Other', priority: 'medium', note: `Pulled 1 ${item.unit} of ${item.name} (${item.sku})` });
                      setSent(`Pulled ${item.sku} for ${selected.id}.`);
                      setPartSku('');
                    }}
                  >
                    Pull & log
                  </button>
                </div>
              </div>

              <ul className="mt-3 space-y-2">
                {shownTasks.map((t) => (
                  <li key={t.id} className="rounded-[14px] border hairline-border bg-[rgb(var(--c-232325))] p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold ${PRIORITY_CLASS[t.priority]}`}>{PRIORITY_LABEL[t.priority]}</span>
                      <span className="rounded-full border hairline-border px-2 py-0.5 text-[0.6875rem] text-[rgb(var(--c-a1a1a6))]">{t.category}</span>
                      <button type="button" onClick={() => changeSaved((list) => removeTask(list, t.id))} aria-label={`Delete ${t.category} task`}
                        className="ml-auto grid h-9 w-9 place-items-center rounded-full text-[rgb(var(--c-85858b))] hover:text-[rgb(var(--c-e5484d))]">
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                    {t.note && <p className="mt-1.5 text-[0.875rem] leading-relaxed">{t.note}</p>}
                    <div className="mt-2 flex gap-1" role="group" aria-label="Task status">
                      {MAINTENANCE_STATUSES.map((s) => (
                        <button key={s} type="button" aria-pressed={t.status === s} onClick={() => changeSaved((list) => setTaskStatus(list, t.id, s))}
                          className={`min-h-8 rounded-full border px-2.5 text-[0.6875rem] ${t.status === s ? 'border-[rgb(var(--c-4cc38a)/0.5)] bg-[rgb(var(--c-4cc38a)/0.12)] text-[rgb(var(--c-6ee7b7))]' : 'hairline-border text-[rgb(var(--c-85858b))]'}`}>
                          {STATUS_LABEL[s]}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
                {shownTasks.length === 0 && (
                  <li className="rounded-[14px] border border-dashed hairline-border-strong p-4 text-center text-[0.8125rem] text-[rgb(var(--c-85858b))]">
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
                <Wrench size={14} aria-hidden="true" /> Trade pad · {floor.building === 'sail' ? 'Sail' : 'Surf'}
              </h4>
              {dispatch.groups.length ? (
                <div className="mt-2 space-y-2">
                  {dispatch.groups.map((group) => (
                    <div key={group.trade} className="rounded-[8px] border hairline-border p-2">
                      <p className="flex items-baseline justify-between text-[0.6875rem] font-semibold text-[rgb(var(--c-f59e0b))]">
                        {group.trade}<span className="font-mono text-[0.625rem] text-[rgb(var(--c-85858b))]">{group.tasks.length}</span>
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {group.tasks.map((t) => (
                          <button key={t.id} type="button" onClick={() => onGoToRoom?.(t.roomId)}
                            className="inline-flex items-center gap-1 rounded-full border hairline-border px-2 py-0.5 font-mono text-[0.625rem] text-[rgb(var(--c-a1a1a6))] hover:border-[rgb(var(--c-f59e0b)/0.6)]">
                            <span className={`h-1.5 w-1.5 rounded-full ${t.priority === 'high' ? 'bg-[#e0251b]' : t.priority === 'medium' ? 'bg-[#b45300]' : 'bg-[#8944ab]'}`} aria-hidden="true" />
                            {t.roomId}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 flex items-center gap-1.5 text-[0.8125rem] text-[rgb(var(--c-85858b))]"><AlertTriangle size={13} aria-hidden="true" /> No open maintenance in this building.</p>
              )}
              <p className="mt-4 border-t hairline-border pt-3 font-mono text-[0.6875rem] leading-relaxed text-[rgb(var(--c-85858b))]">
                Saved on this device. Export from the checker to move answers to another device.
              </p>
            </>
          )}
        </aside>
      </div>
      </>}
    </div>
  );
}
