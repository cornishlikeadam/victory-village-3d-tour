import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, RefreshCw } from 'lucide-react';
import type { BathFixtureType, RoomRecord, RoomStatus } from '../types';
import type { TourFloor, TourItem, TourItemKind } from '../data/tour3dPlan';
import {
  KIND_WORDS,
  MODEL_CHECK,
  SKIP_LABEL,
  canSkip,
  checksFor,
  describePlanType,
  emptyTourState,
  floorComplete,
  floorId,
  floorsOf,
  itemComplete,
  itemsOf,
  mergeTourUpdate,
  normalizeTourState,
  planSize,
} from '../lib/tour3d';
import type { TourBuilding, TourItemProgress, TourState } from '../lib/tour3d';

// 3D whole-building tour: what each floor needs beyond the apartments (common rooms, hallways,
// stairs, elevators), plus what is still open in the regular room project.
// Progress lives in /api/tour3d. Reading is public; ticking a box needs the edit key.

const EDIT_KEY_STORAGE = 'vv-edit-key';
const API = '/api/tour3d';

const STATUS_WORDS: Record<RoomStatus, string> = {
  unvisited: 'To do',
  occupied_skip: 'Occupied',
  measured: 'Measured',
  cloned_archetype: 'Copy',
  rendered_uploaded: '3D done',
};
const BATH_WORDS: Record<BathFixtureType, string> = {
  shower_stall: 'shower stall',
  bathtub_combo: 'tub and shower',
  ada_roll_in: 'accessible roll-in shower',
};

// What to bring and do for each kind of place. Order is the default walking order.
const VISIT: Array<{ kind: TourItemKind; title: string; todo: (level: number) => string }> = [
  { kind: 'hallway', title: 'Hallways', todo: () => 'Hold the phone at eye level and record a video walking end to end. Take a photo at each end and at every turn. Add a LiDAR scan where the corridor geometry is unclear.' },
  { kind: 'scan', title: 'Common rooms', todo: () => 'Polycam in LiDAR room mode. Photo each corner and the door. Measure the ceiling height (tape or laser) and write it down.' },
  { kind: 'staff', title: 'Staff rooms', todo: () => 'Ask staff before going in. If it is private or not needed, mark it Skip.' },
  { kind: 'elevator', title: 'Elevators', todo: (level) => level === 1 ? 'Photo of the elevator lobby, and one photo inside the cab.' : 'Photo of the elevator lobby.' },
  { kind: 'stair', title: 'Stairs', todo: () => 'One photo of the landing on this floor.' },
  { kind: 'unit', title: 'Apartments', todo: () => 'Photo of the door from the hallway, with the room number readable. The room model itself comes from the regular project.' },
  { kind: 'plan', title: 'Utility rooms', todo: () => 'Door photo from the hallway only. The room itself comes from the plans, so no need to go in.' },
];

// Map marker look per kind. Done = filled green (green means done across the site). Selected = orange ring.
const KIND_STROKE: Record<TourItemKind, string> = {
  unit: 'rgb(var(--c-ededed))',
  scan: 'rgb(var(--c-3b82f6))',
  staff: 'rgb(var(--c-a1a1a6))',
  hallway: 'rgb(var(--c-38bdf8))',
  plan: 'rgb(var(--c-85858b))',
  stair: 'rgb(var(--c-ededed))',
  elevator: 'rgb(var(--c-ededed))',
};
const DONE_FILL = 'rgb(var(--c-4cc38a))';
const DRAW_ORDER: TourItemKind[] = ['plan', 'hallway', 'staff', 'scan', 'stair', 'elevator', 'unit'];
const MAP_W = 1000;

function readKey() {
  try { return localStorage.getItem(EDIT_KEY_STORAGE) || ''; } catch { return ''; }
}

const itemTitle = (item: TourItem) =>
  item.kind === 'unit' ? `Room ${item.id}` : item.number ? `${item.name ?? 'Room'} ${item.number}` : item.name ?? item.id;

type Patch = { checks?: Record<string, boolean>; skip?: boolean };

function MarkerShape({ kind, label, done }: { kind: TourItemKind; label?: string; done: boolean }) {
  const stroke = KIND_STROKE[kind];
  const fill = done ? DONE_FILL : 'rgb(var(--c-19191b))';
  const common = { stroke, strokeWidth: 3, style: { fill } as React.CSSProperties };
  let shape: React.ReactNode;
  switch (kind) {
    case 'unit':
      shape = <>
        <rect x={-34} y={-17} width={68} height={34} rx={6} {...common} />
        <text y={7} textAnchor="middle" style={{ fill: done ? 'rgb(var(--c-141415))' : 'rgb(var(--c-ededed))', fontSize: 20, fontFamily: 'var(--font-mono, monospace)', fontWeight: 600 }}>{label}</text>
      </>;
      break;
    case 'scan': shape = <circle r={15} {...common} />; break;
    case 'staff': shape = <path d="M0 -17 L17 0 L0 17 L-17 0 Z" {...common} strokeDasharray="5 4" />; break;
    case 'hallway': shape = <rect x={-22} y={-9} width={44} height={18} rx={9} {...common} />; break;
    case 'plan': shape = <rect x={-7} y={-7} width={14} height={14} {...common} strokeWidth={2} />; break;
    case 'stair': shape = <path d="M0 -16 L16 13 L-16 13 Z" {...common} />; break;
    case 'elevator': shape = <>
      <rect x={-14} y={-14} width={28} height={28} rx={3} {...common} />
      <path d="M-6 -3 L0 -9 L6 -3 M-6 3 L0 9 L6 3" fill="none" stroke={done ? 'rgb(var(--c-141415))' : stroke} strokeWidth={2.5} />
    </>; break;
  }
  return <>{shape}</>;
}

function Marker({ item, x, y, done, selected, onSelect }: {
  item: TourItem; x: number; y: number; done: boolean; selected: boolean; onSelect: () => void;
}) {
  const label = `${itemTitle(item)}, ${KIND_WORDS[item.kind]}${done ? ', done' : ''}`;
  return (
    <g
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={selected}
      onClick={onSelect}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}
      className="cursor-pointer focus:outline-none [&:focus-visible>.marker-ring]:opacity-100"
    >
      <title>{label}</title>
      {/* Larger invisible hit area so markers are easier to tap. */}
      <circle r={item.kind === 'plan' ? 16 : 30} style={{ fill: 'transparent' }} />
      <circle className="marker-ring" r={item.kind === 'unit' ? 44 : 26} fill="none" stroke="rgb(var(--c-f59e0b))" strokeWidth={4} opacity={selected ? 1 : 0} />
      <MarkerShape kind={item.kind} label={item.id} done={done} />
    </g>
  );
}

function LegendSwatch({ kind, done = false }: { kind: TourItemKind; done?: boolean }) {
  const pos = kind === 'unit' ? { w: 52, h: 30 } : { w: 30, h: 30 };
  return (
    <svg width={pos.w * 0.8} height={pos.h * 0.8} viewBox={`${-pos.w / 2} ${-pos.h / 2} ${pos.w} ${pos.h}`} aria-hidden="true" className="shrink-0">
      {kind === 'unit'
        ? <rect x={-22} y={-11} width={44} height={22} rx={5} stroke={KIND_STROKE.unit} strokeWidth={3} style={{ fill: done ? DONE_FILL : 'rgb(var(--c-19191b))' }} />
        : <g transform="scale(0.8)"><MarkerShape kind={kind} done={done} /></g>}
    </svg>
  );
}

function Check({ checked, disabled, label, onChange }: { checked: boolean; disabled: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <label className={`min-h-11 flex items-center gap-3 px-3 py-2 rounded-[8px] border hairline-border ${disabled ? 'opacity-70' : 'cursor-pointer hover:bg-[rgb(var(--c-232325))] active:bg-[rgb(var(--c-2e2e32))]'} ${checked ? 'bg-[rgb(var(--c-4cc38a)/0.12)]' : 'bg-[rgb(var(--c-141415))]'}`}>
      <input
        type="checkbox"
        className="w-5 h-5 shrink-0 accent-[rgb(var(--c-4cc38a))]"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="text-[0.9375rem] text-[rgb(var(--c-ededed))]">{label}</span>
    </label>
  );
}

const card = 'p-4 sm:p-5 rounded-[14px] bg-[rgb(var(--c-19191b))] border hairline-border card-shadow';
const eyebrow = 'text-[0.75rem] font-mono uppercase tracking-[0.08em] text-[rgb(var(--c-85858b))]';
const pill = (on: boolean) =>
  `min-h-11 px-4 rounded-full border text-[0.9375rem] font-medium transition-colors ${
    on
      ? 'bg-[rgb(var(--c-ededed))] text-[rgb(var(--c-141415))] border-transparent'
      : 'hairline-border-strong bg-[rgb(var(--c-19191b))] text-[rgb(var(--c-a1a1a6))] hover:text-[rgb(var(--c-ededed))] active:bg-[rgb(var(--c-2e2e32))]'
  }`;
const smallButton = 'min-h-11 px-3.5 rounded-full border hairline-border-strong bg-[rgb(var(--c-19191b))] hover:bg-[rgb(var(--c-232325))] active:bg-[rgb(var(--c-2e2e32))] text-[0.875rem] font-medium text-[rgb(var(--c-ededed))] inline-flex items-center gap-1.5';

export function Tour3DChecker({ rooms, onOpenRoom }: { rooms: RoomRecord[]; onOpenRoom: (room: RoomRecord) => void }) {
  const [building, setBuilding] = useState<TourBuilding>('sail');
  const [level, setLevel] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [progress, setProgress] = useState<TourState>(emptyTourState);
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading');
  const [editKey, setEditKey] = useState(readKey);
  const [saveError, setSaveError] = useState('');
  const [keyRejected, setKeyRejected] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);
  const panelRef = useRef<HTMLHeadingElement>(null);

  const loadProgress = useCallback(async () => {
    setLoad('loading');
    try {
      const res = await fetch(API, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const json = await res.json();
      setProgress(normalizeTourState(json?.data));
      setLoad('ready');
    } catch {
      setLoad('error');
    }
  }, []);
  useEffect(() => { void loadProgress(); }, [loadProgress]);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === EDIT_KEY_STORAGE) setEditKey(readKey()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const floors = floorsOf(building);
  const floor: TourFloor = floors.find((f) => f.level === level) ?? floors[0];
  const roomByNumber = useMemo(() => {
    const m = new Map<string, RoomRecord>();
    for (const r of rooms) m.set(`${r.building}-${r.roomNumber}`, r);
    return m;
  }, [rooms]);
  const liveRoom = (item: TourItem) => (item.kind === 'unit' ? roomByNumber.get(`${building}-${item.id}`) : undefined);
  const modelDone = (item: TourItem) => liveRoom(item)?.status === 'rendered_uploaded';
  const isDone = (item: TourItem, lvl: number) => itemComplete(item, lvl, progress.items[item.id], modelDone(item));
  // Field work only: the unit model is not a hallway task, so it does not count here.
  const visitDone = (item: TourItem, lvl: number) => itemComplete(item, lvl, progress.items[item.id], true);

  const canEdit = Boolean(editKey) && load === 'ready' && !keyRejected && !saving;

  async function save(itemId: string, patch: Patch) {
    if (!canEdit || saveInFlight.current) return;
    saveInFlight.current = true;
    setSaving(true);
    setSaveError('');
    const before = progress;
    setProgress(mergeTourUpdate(before, { itemId, ...patch }));
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Edit-Key': editKey },
        body: JSON.stringify({ itemId, ...patch }),
      });
      const json = await res.json().catch(() => null);
      if (res.status === 401) {
        setKeyRejected(true);
        throw new Error('The edit key was rejected. Enter the key again.');
      }
      if (!res.ok || !json?.data) throw new Error(json?.error || 'Could not save. Try again.');
      setProgress(normalizeTourState(json.data));
    } catch (error) {
      setProgress(before);
      setSaveError(error instanceof Error ? error.message : 'Could not save. Try again.');
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  function enterKey() {
    const typed = (window.prompt('Paste the edit key to check items (asked once per device):') || '').trim();
    if (typed.length < 24) return;
    try { localStorage.setItem(EDIT_KEY_STORAGE, typed); } catch { /* kept for this visit only */ }
    setEditKey(typed);
    setSaveError('');
    setKeyRejected(false);
  }

  // ---- Building summary ----
  const summary = useMemo(() => {
    const count = (kinds: TourItemKind[]) => {
      let done = 0; let total = 0;
      for (const f of floors) for (const it of itemsOf(f)) if (kinds.includes(it.kind)) { total += 1; if (itemComplete(it, f.level, progress.items[it.id], true)) done += 1; }
      return { done, total };
    };
    const live = rooms.filter((r) => r.building === building);
    return {
      traced: { done: floors.filter((f) => progress.items[floorId(f)]?.checks.traced).length, total: floors.length },
      models: { done: live.filter((r) => r.status === 'rendered_uploaded').length, total: live.length },
      common: count(['scan', 'staff']),
      halls: count(['hallway']),
      vertical: count(['stair', 'elevator']),
    };
  }, [floors, progress, rooms, building]);

  // ---- Map geometry: fit every marker (a few sit just past the sheet edge) ----
  const geo = useMemo(() => {
    const h = MAP_W / floor.aspect;
    const pts = itemsOf(floor).map((it) => ({ x: it.x * MAP_W, y: it.y * h }));
    const pad = 50;
    const minX = Math.min(0, ...pts.map((p) => p.x)) - pad;
    const minY = Math.min(0, ...pts.map((p) => p.y)) - pad;
    const maxX = Math.max(MAP_W, ...pts.map((p) => p.x)) + pad;
    const maxY = Math.max(h, ...pts.map((p) => p.y)) + pad;
    return { h, viewBox: `${minX} ${minY} ${maxX - minX} ${maxY - minY}`, minX, minY, w: maxX - minX, hh: maxY - minY };
  }, [floor]);
  const drawItems = useMemo(
    () => [...itemsOf(floor)].sort((a, z) => DRAW_ORDER.indexOf(a.kind) - DRAW_ORDER.indexOf(z.kind)),
    [floor]
  );

  const selected = selectedId ? itemsOf(floor).find((it) => it.id === selectedId) ?? null : null;
  function select(id: string, fromList = false) {
    setSelectedId(id);
    if (fromList) window.requestAnimationFrame(() => { panelRef.current?.scrollIntoView({ block: 'start' }); panelRef.current?.focus({ preventScroll: true }); });
  }
  function pickBuilding(b: TourBuilding) { setBuilding(b); setLevel(1); setSelectedId(null); }
  function pickLevel(l: number) { setLevel(l); setSelectedId(null); }

  // ---- Field visit groups for this floor ----
  const groups = VISIT.map((v) => {
    const items = itemsOf(floor).filter((it) => it.kind === v.kind);
    const sorted = [...items].sort((a, z) => Number(visitDone(a, floor.level)) - Number(visitDone(z, floor.level)) || a.id.localeCompare(z.id, undefined, { numeric: true }));
    return { ...v, items: sorted, left: items.filter((it) => !visitDone(it, floor.level)).length };
  }).filter((g) => g.items.length > 0);
  const visitGroups = [
    ...groups.filter((g) => g.kind !== 'plan' && g.left > 0),
    ...groups.filter((g) => g.kind !== 'plan' && g.left === 0),
    ...groups.filter((g) => g.kind === 'plan'),
  ];

  // ---- Regular project, from live room records ----
  const regular = useMemo(() => {
    const live = rooms.filter((r) => r.building === building).sort((a, z) => a.roomNumber.localeCompare(z.roomNumber, undefined, { numeric: true }));
    const planUnits = floorsOf(building).flatMap((f) => f.units.map((u) => ({ u, level: f.level })));
    const differs: Array<{ id: string; text: string }> = [];
    const noRecord: string[] = [];
    for (const { u } of planUnits) {
      const r = roomByNumber.get(`${building}-${u.id}`);
      if (!r) { noRecord.push(u.id); continue; }
      const recordAccessible = r.bathType === 'ada_roll_in';
      if (Boolean(u.accessible) !== recordAccessible) {
        differs.push({
          id: u.id,
          text: u.accessible
            ? `Plans show it accessible (${u.planType}); the record has a ${BATH_WORDS[r.bathType] ?? r.bathType}.`
            : `Plans show a standard ${describePlanType(u.planType).replace(', per plans', '').toLowerCase()}; the record has an accessible roll-in shower.`,
        });
      } else if (recordAccessible && u.planType?.includes('ADA-T')) {
        differs.push({ id: u.id, text: 'Plans show ADA-T. The checker currently records a roll-in shower. Verify the shower type in the field.' });
      }
    }
    const perFloor = floorsOf(building).map((f) => {
      const c = { level: f.level, '4-bed': 0, '2-bed': 0, studio: 0, accessible: 0 };
      for (const u of f.units) { const s = planSize(u.planType); if (s !== 'other') c[s] += 1; if (u.accessible) c.accessible += 1; }
      return c;
    });
    const totals = perFloor.reduce((t, c) => ({ '4-bed': t['4-bed'] + c['4-bed'], '2-bed': t['2-bed'] + c['2-bed'], studio: t.studio + c.studio, accessible: t.accessible + c.accessible }), { '4-bed': 0, '2-bed': 0, studio: 0, accessible: 0 });
    return {
      notDone: live.filter((r) => r.status !== 'rendered_uploaded'),
      liveCount: live.length,
      differs,
      noRecord,
      perFloor,
      totals,
      accessible: planUnits.filter(({ u }) => u.accessible).map(({ u }) => u),
    };
  }, [rooms, building, roomByNumber]);

  const floorProgress = progress.items[floorId(floor)];
  const readOnlyHint = load === 'error'
    ? 'Progress could not load, so checking is paused. Try again below.'
    : (!editKey || keyRejected) ? 'Enter the edit key to check items' : '';

  return (
    <section aria-labelledby="page-title" className="space-y-5 max-w-[1200px] mx-auto">
      {/* 1. Intro, building switch, building summary */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Building">
          <button type="button" aria-pressed={building === 'sail'} onClick={() => pickBuilding('sail')} className={pill(building === 'sail')}>Sail</button>
          <button type="button" aria-pressed={building === 'surf'} onClick={() => pickBuilding('surf')} className={pill(building === 'surf')}>
            Surf
          </button>
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-5 gap-2" aria-label={`${building === 'sail' ? 'Sail' : 'Surf'} progress`}>
          {[
            ['Floors traced', summary.traced],
            ['Apartment models ready', summary.models],
            ['Common rooms done', summary.common],
            ['Hallways done', summary.halls],
            ['Stairs and elevators done', summary.vertical],
          ].map(([label, v]) => {
            const { done, total } = v as { done: number; total: number };
            return (
              <div key={label as string} className="p-3 rounded-[12px] bg-[rgb(var(--c-19191b))] border hairline-border">
                <dt className="text-[0.75rem] text-[rgb(var(--c-85858b))]">{label as string}</dt>
                <dd className="mt-0.5 font-mono text-[1.125rem] text-[rgb(var(--c-ededed))]">
                  {done}<span className="text-[rgb(var(--c-85858b))] text-[0.8125rem]"> of {total}</span>
                </dd>
              </div>
            );
          })}
        </dl>
        {load === 'loading' && <p role="status" className="text-[0.8125rem] text-[rgb(var(--c-a1a1a6))]">Loading tour progress…</p>}
        {load === 'error' && (
          <div role="status" className="flex flex-wrap items-center gap-3 p-3 rounded-[12px] border hairline-border bg-[rgb(var(--c-19191b))]">
            <p className="text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">Tour progress could not load right now. The checklist below still shows what each place needs; ticks are paused until it loads.</p>
            <button type="button" className={smallButton} onClick={() => void loadProgress()}><RefreshCw className="w-4 h-4" aria-hidden="true" />Try again</button>
          </div>
        )}
      </div>

      {/* 2. Floor picker + floor checks */}
      <div className={`${card} space-y-3`}>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Floor">
          <span className="text-[0.8125rem] text-[rgb(var(--c-85858b))] mr-1">Floor</span>
          {floors.map((f) => (
            <button key={f.level} type="button" aria-pressed={f.level === floor.level} onClick={() => pickLevel(f.level)} className={`${pill(f.level === floor.level)} min-w-11 font-mono`}>
              {f.level}
              {floorComplete(f, progress.items[floorId(f)]) && <span className="sr-only"> (floor checks done)</span>}
            </button>
          ))}
        </div>
        <div className="grid sm:grid-cols-2 gap-2">
          {checksFor('floor', floor.level).map((c) => (
            <Check key={c.key} label={c.label} checked={floorProgress?.checks[c.key] === true} disabled={!canEdit}
              onChange={(v) => void save(floorId(floor), { checks: { [c.key]: v } })} />
          ))}
        </div>
      </div>

      {(readOnlyHint || saveError || saving) && (
        <div className="flex flex-wrap items-center gap-3" aria-live="polite">
          {saveError && <p role="alert" className="text-[0.875rem] text-[rgb(var(--c-ff8b8e))] flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />{saveError}</p>}
          {!saveError && saving && <p className="text-[0.8125rem] text-[rgb(var(--c-a1a1a6))]">Saving…</p>}
          {readOnlyHint && <p className="text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">{readOnlyHint}.</p>}
          {(!editKey || keyRejected) && load !== 'error' && (
            <button type="button" className={smallButton} onClick={enterKey}><KeyRound className="w-4 h-4" aria-hidden="true" />Enter the edit key</button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* 3. Schematic floor map */}
        <div className={`${card} lg:col-span-7 space-y-3 min-w-0`}>
          <div>
            <p className={eyebrow}>{building === 'sail' ? 'Sail' : 'Surf'} · floor {floor.level} · schematic</p>
            <p className="text-[0.8125rem] text-[rgb(var(--c-a1a1a6))]">Approximate positions from the plans. Tap a marker to open its checklist.</p>
          </div>
          <div className="overflow-x-auto -mx-1 px-1">
            <svg
              viewBox={geo.viewBox}
              className="w-full min-w-[680px] lg:min-w-0 h-auto block rounded-[10px] bg-[rgb(var(--c-141415))]"
              role="group"
              aria-label={`Schematic of ${building === 'sail' ? 'Sail' : 'Surf'} floor ${floor.level}`}
            >
              <rect x={0} y={0} width={MAP_W} height={geo.h} fill="none" stroke="rgb(var(--hair) / var(--hair-strong-a))" strokeWidth={2} strokeDasharray="10 8" />
              {drawItems.map((it) => (
                <Marker key={it.id} item={it} x={it.x * MAP_W} y={it.y * geo.h} done={isDone(it, floor.level)} selected={it.id === selectedId} onSelect={() => select(it.id)} />
              ))}
            </svg>
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[0.75rem] text-[rgb(var(--c-a1a1a6))]" aria-label="Map key">
            {(['unit', 'scan', 'staff', 'hallway', 'stair', 'elevator', 'plan'] as TourItemKind[]).map((k) => (
              <li key={k} className="flex items-center gap-1.5"><LegendSwatch kind={k} />{k === 'unit' ? 'Apartment' : k === 'plan' ? 'Utility room' : k === 'staff' ? 'Staff room' : KIND_WORDS[k]}</li>
            ))}
            <li className="flex items-center gap-1.5"><LegendSwatch kind="scan" done />Filled green = done</li>
          </ul>
        </div>

        {/* 4. Selected item */}
        <div className={`${card} lg:col-span-5 space-y-3 min-w-0`}>
          <h2 ref={panelRef} tabIndex={-1} className="text-[1.5rem] font-medium text-[rgb(var(--c-ededed))] focus:outline-none scroll-mt-24">
            {selected ? itemTitle(selected) : 'Choose a place'}
          </h2>
          {!selected ? (
            <p className="text-[0.9375rem] text-[rgb(var(--c-a1a1a6))]">Tap a mark on the map, or a place in the field-visit list below, to see what it needs.</p>
          ) : (
            <SelectedPanel
              key={`${selected.id}-${load}`}
              item={selected}
              level={floor.level}
              progress={progress.items[selected.id]}
              liveRoom={liveRoom(selected)}
              canEdit={canEdit}
              onSave={(patch) => save(selected.id, patch)}
            />
          )}
        </div>
      </div>

      {/* 5. Field visit for this floor */}
      <div className={`${card} space-y-3`}>
        <h2 className="text-[1.5rem] font-medium text-[rgb(var(--c-ededed))]">Field visit for this floor</h2>
        <p className="text-[0.8125rem] text-[rgb(var(--c-a1a1a6))]">Things that still need a visit come first. Utility rooms are last; they only need a door photo.</p>
        {visitGroups.map((g) => {
          const body = (
            <>
              <p className="text-[0.875rem] text-[rgb(var(--c-a1a1a6))] mb-2">{g.todo(floor.level)}</p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {g.items.map((it) => {
                  const done = visitDone(it, floor.level);
                  return (
                    <li key={it.id}>
                      <button type="button" onClick={() => select(it.id, true)} aria-pressed={it.id === selectedId}
                        className={`w-full min-h-11 px-3 py-2 rounded-[8px] border text-left flex items-center gap-2 text-[0.9375rem] transition-colors hover:bg-[rgb(var(--c-232325))] active:bg-[rgb(var(--c-2e2e32))] ${it.id === selectedId ? 'border-[rgb(var(--c-f59e0b))]' : 'hairline-border'} ${done ? 'text-[rgb(var(--c-85858b))]' : 'text-[rgb(var(--c-ededed))]'}`}>
                        {done ? <CheckCircle2 className="w-4 h-4 shrink-0 text-[rgb(var(--c-4cc38a))]" aria-label="Done" /> : <span className="w-4 h-4 shrink-0 rounded-full border-2 border-[rgb(var(--c-85858b))]" aria-hidden="true" />}
                        <span className="min-w-0 truncate">{itemTitle(it)}{progress.items[it.id]?.skip ? ' · skipped' : ''}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          );
          const heading = (
            <span className="text-[0.9375rem] font-semibold text-[rgb(var(--c-ededed))]">
              {g.title} <span className="font-mono font-normal text-[0.8125rem] text-[rgb(var(--c-85858b))]">· {g.left ? `${g.left} to visit of ${g.items.length}` : `all ${g.items.length} done`}</span>
            </span>
          );
          return g.kind === 'plan' ? (
            <details key={g.kind} className="border-t hairline-border pt-3">
              <summary className="min-h-11 flex items-center cursor-pointer">{heading}</summary>
              <div className="mt-2">{body}</div>
            </details>
          ) : (
            <div key={g.kind} className="border-t hairline-border pt-3">
              <h3 className="mb-1">{heading}</h3>
              {body}
            </div>
          );
        })}
      </div>

      {/* 6. Regular project: what's left */}
      <div className={`${card} space-y-4`}>
        <div>
          <h2 className="text-[1.5rem] font-medium text-[rgb(var(--c-ededed))]">Regular project: what's left in {building === 'sail' ? 'Sail' : 'Surf'}</h2>
        </div>
        <div className="space-y-2">
          <h3 className="text-[0.9375rem] font-semibold text-[rgb(var(--c-ededed))]">
            Rooms without a finished model <span className="font-mono font-normal text-[0.8125rem] text-[rgb(var(--c-85858b))]">· {regular.notDone.length} of {regular.liveCount}</span>
          </h3>
          {regular.notDone.length === 0 ? (
            <p className="text-[0.875rem] text-[rgb(var(--c-4cc38a))]">Every room in this building has its finished model.</p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {regular.notDone.map((r) => (
                <li key={r.id} className="px-2 py-1 rounded-[6px] bg-[rgb(var(--c-232325))] font-mono text-[0.75rem] text-[rgb(var(--c-a1a1a6))]">
                  <button type="button" onClick={() => onOpenRoom(r)} className="min-h-11 text-left hover:underline">
                    <span className="text-[rgb(var(--c-ededed))]">{r.roomNumber}</span> · {STATUS_WORDS[r.status] ?? r.status}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {building === 'surf' && (
          <div className="space-y-2">
            <h3 className="text-[0.9375rem] font-semibold text-[rgb(var(--c-ededed))]">Surf apartments by type, per plans</h3>
            <p className="text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">Scan one of each distinct layout per floor, including accessible and penthouse variants. Photograph the matching rooms for comparison.</p>
            <div className="overflow-x-auto">
              <table className="w-full max-w-[520px] text-[0.8125rem] font-mono">
                <thead className="text-[rgb(var(--c-85858b))]">
                  <tr><th scope="col" className="text-left font-normal py-1 pr-2">Floor</th><th scope="col" className="text-right font-normal pr-2">4-bed</th><th scope="col" className="text-right font-normal pr-2">2-bed</th><th scope="col" className="text-right font-normal pr-2">Studio</th><th scope="col" className="text-right font-normal">Accessible</th></tr>
                </thead>
                <tbody className="text-[rgb(var(--c-ededed))]">
                  {regular.perFloor.map((c) => (
                    <tr key={c.level} className="border-t hairline-border"><th scope="row" className="text-left font-normal py-1 pr-2">{c.level}</th><td className="text-right pr-2">{c['4-bed']}</td><td className="text-right pr-2">{c['2-bed']}</td><td className="text-right pr-2">{c.studio}</td><td className="text-right">{c.accessible}</td></tr>
                  ))}
                  <tr className="border-t hairline-border-strong font-semibold"><th scope="row" className="text-left py-1 pr-2">All</th><td className="text-right pr-2">{regular.totals['4-bed']}</td><td className="text-right pr-2">{regular.totals['2-bed']}</td><td className="text-right pr-2">{regular.totals.studio}</td><td className="text-right">{regular.totals.accessible}</td></tr>
                </tbody>
              </table>
            </div>
            <p className="text-[0.75rem] text-[rgb(var(--c-85858b))]">Accessible apartments are also counted in their size column.</p>
            <p className="text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">
              Accessible rooms on the plans:{' '}
              {regular.accessible.length ? regular.accessible.map((u) => `${u.id} (${describePlanType(u.planType).replace(', per plans', '')})`).join(', ') : 'none'}.
            </p>
          </div>
        )}

        <div className="space-y-2">
          <h3 className="text-[0.9375rem] font-semibold text-[rgb(var(--c-ededed))]">Record differs from plans</h3>
          {regular.differs.length === 0 ? (
            <p className="text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">Accessibility labels match the plans.</p>
          ) : (
            <ul className="space-y-1.5">
              {regular.differs.map((d) => (
                <li key={d.id} className="flex items-start gap-2 text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-[rgb(var(--c-fbbf24))]" aria-hidden="true" />
                  <span><span className="font-mono text-[rgb(var(--c-ededed))]">{d.id}</span>: {d.text}</span>
                </li>
              ))}
            </ul>
          )}
          {regular.noRecord.length > 0 && (
            <p className="text-[0.8125rem] text-[rgb(var(--c-85858b))]">On the plans but with no room record: {regular.noRecord.join(', ')}.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function SelectedPanel({ item, level, progress, liveRoom, canEdit, onSave }: {
  item: TourItem; level: number; progress: TourItemProgress | undefined; liveRoom: RoomRecord | undefined;
  canEdit: boolean; onSave: (patch: Patch) => Promise<void>;
}) {
  const skipped = Boolean(progress?.skip);
  const checks = checksFor(item.kind, level);
  const modelReady = liveRoom?.status === 'rendered_uploaded';

  return (
    <div className="space-y-3">
      <p className="text-[0.9375rem] text-[rgb(var(--c-a1a1a6))]">
        {KIND_WORDS[item.kind]}
        {item.kind === 'unit' && <> · {describePlanType(item.planType)}</>}
      </p>
      <ul className="space-y-2" aria-label="Checklist">
        {item.kind === 'unit' && (
          <li className={`min-h-11 flex items-center gap-3 px-3 py-2 rounded-[8px] border hairline-border ${modelReady ? 'bg-[rgb(var(--c-4cc38a)/0.12)]' : 'bg-[rgb(var(--c-141415))]'}`}>
            {modelReady
              ? <CheckCircle2 className="w-5 h-5 shrink-0 text-[rgb(var(--c-4cc38a))]" aria-hidden="true" />
              : <span className="w-5 h-5 shrink-0 rounded-full border-2 border-[rgb(var(--c-85858b))]" aria-hidden="true" />}
            <span className="text-[0.9375rem] text-[rgb(var(--c-ededed))]">
              {MODEL_CHECK.label}: {modelReady ? 'done' : 'not yet'}
              <span className="block text-[0.75rem] text-[rgb(var(--c-85858b))]">
                {liveRoom ? `Set automatically from the room record (now: ${STATUS_WORDS[liveRoom.status] ?? liveRoom.status}).` : 'No room record with this number yet.'}
              </span>
            </span>
          </li>
        )}
        {checks.map((c) => (
          <li key={c.key}>
            <Check label={c.label} checked={progress?.checks[c.key] === true} disabled={!canEdit || skipped}
              onChange={(v) => void onSave({ checks: { [c.key]: v } })} />
          </li>
        ))}
        {canSkip(item.id) && (
          <li>
            <Check label={SKIP_LABEL} checked={skipped} disabled={!canEdit} onChange={(v) => void onSave({ skip: v })} />
          </li>
        )}
      </ul>
    </div>
  );
}
