// Shifts: daily schedule timeline, 7-day week grid, live break & swap state, conflict checks, and demo rotation.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Check, Coffee, Download, Play, Plus, Square, X } from 'lucide-react';
import { formatHour, hasShiftConflict } from '../formula';
import { addShift, approveShiftSwap, declineShiftSwap, opsStore, requestShiftSwap, toggleShiftBreak } from '../store';
import type { OpsState, ShiftRecord } from '../types';

const DAYS = ['Today', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const START_HOUR = 7;
const SPAN_HOURS = 17; // 7 AM .. 12 AM

const STATUS_BADGE: Record<ShiftRecord['status'], { cls: string; label: string }> = {
  active: { cls: 'is-green', label: 'On duty' },
  break: { cls: 'is-orange', label: 'On break' },
  swapping: { cls: 'is-purple', label: 'Switching' },
  scheduled: { cls: '', label: 'Scheduled' },
  completed: { cls: 'is-blue', label: 'Completed' },
};

export function ShiftsTab({ ops, query }: { ops: OpsState; query: string }) {
  const [view, setView] = useState<'day' | 'week'>('day');
  const [selectedDay, setSelectedDay] = useState(0);
  const [adding, setAdding] = useState(false);
  const [personId, setPersonId] = useState(ops.contacts[0]?.id ?? 'c-devon');
  const [role, setRole] = useState<ShiftRecord['role']>('RA');
  const [location, setLocation] = useState<ShiftRecord['location']>('Victory Front Desk');
  const [startHour, setStartHour] = useState(9);
  const [endHour, setEndHour] = useState(14);
  const [conflictMsg, setConflictMsg] = useState('');
  const [demoRunning, setDemoRunning] = useState(false);
  const [demoNote, setDemoNote] = useState('');
  const timersRef = useRef<number[]>([]);

  useEffect(() => () => { timersRef.current.forEach((id) => window.clearTimeout(id)); }, []);

  const q = query.trim().toLowerCase();
  const visible = useMemo(() => ops.shifts.filter((s) => {
    if (!q) return true;
    return `${s.personName} ${s.role} ${s.location} ${s.notes ?? ''}`.toLowerCase().includes(q);
  }), [ops.shifts, q]);

  const dayShifts = visible.filter((s) => s.dayOffset === selectedDay).sort((a, b) => a.startHour - b.startHour);
  const pendingSwaps = ops.swaps.filter((sw) => sw.status === 'pending');

  const deskCovered = ops.shifts.some((s) => s.dayOffset === selectedDay && s.location === 'Victory Front Desk' && (s.status === 'active' || s.status === 'scheduled' || s.status === 'swapping'));

  const submitShift = (e: React.FormEvent) => {
    e.preventDefault();
    const contact = ops.contacts.find((c) => c.id === personId);
    const name = contact?.name ?? 'Staff member';
    const clash = hasShiftConflict(ops.shifts, { personId, dayOffset: selectedDay, startHour, endHour });
    if (clash) {
      setConflictMsg(`Overlap warning: ${name} already has ${clash.location} (${formatHour(clash.startHour)}–${formatHour(clash.endHour)}).`);
      return;
    }
    setConflictMsg('');
    opsStore.update((s) => addShift(s, {
      personId,
      personName: name,
      role,
      location,
      dayOffset: selectedDay,
      startHour,
      endHour,
      status: selectedDay === 0 ? 'active' : 'scheduled',
    }));
    setAdding(false);
  };

  const stopDemo = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setDemoRunning(false);
    setDemoNote('');
  };

  const runDemo = () => {
    stopDemo();
    setView('day');
    setSelectedDay(0);
    setDemoRunning(true);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stepMs = calm ? 0 : 950;
    const beats: Array<() => void> = [
      () => {
        setDemoNote('Step 1 of 3: Devon takes a 15-minute front desk break');
        const target = opsStore.get().shifts.find((s) => s.dayOffset === 0 && s.personId === 'c-devon') ?? opsStore.get().shifts[0];
        if (target && target.status !== 'break') opsStore.update((s) => toggleShiftBreak(s, target.id, '15 min'));
      },
      () => {
        setDemoNote('Step 2 of 3: Initiating RA handoff swap (Maya → Jordan)');
        const mayaShift = opsStore.get().shifts.find((s) => s.dayOffset === 0 && s.personId === 'c-maya');
        if (mayaShift) opsStore.update((s) => requestShiftSwap(s, mayaShift.id, 'c-jordan', 'Jordan Hale', 'Live demo shift swap'));
      },
      () => {
        setDemoNote('Step 3 of 3: Conflict check passed — swap ready to approve');
        setDemoRunning(false);
      },
    ];
    beats.forEach((fn, i) => {
      timersRef.current.push(window.setTimeout(fn, i * stepMs));
    });
  };

  const exportCsv = () => {
    const header = 'Day,Name,Role,Location,Start,End,Status,Notes';
    const rows = ops.shifts.map((s) => [DAYS[s.dayOffset] ?? `Day ${s.dayOffset}`, s.personName, s.role, s.location, formatHour(s.startHour), formatHour(s.endHour), s.status, `"${(s.notes ?? '').replace(/"/g, '""')}"`].join(','));
    const blob = new Blob([[header, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'victory-village-shifts.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const barBounds = (s: ShiftRecord) => {
    const effectiveStart = Math.max(START_HOUR, Math.min(START_HOUR + SPAN_HOURS - 1, s.startHour));
    const effectiveEnd = s.endHour <= s.startHour ? START_HOUR + SPAN_HOURS : Math.min(START_HOUR + SPAN_HOURS, s.endHour);
    const leftPct = ((effectiveStart - START_HOUR) / SPAN_HOURS) * 100;
    const widthPct = Math.max(10, ((effectiveEnd - effectiveStart) / SPAN_HOURS) * 100);
    return { leftPct, widthPct };
  };

  return (
    <div className="space-y-4">
      <section className="ops-card glass" aria-labelledby="ops-shifts-title">
        <div className="ops-card-head">
          <div>
            <h3 id="ops-shifts-title">RA, OA and Mentor schedule</h3>
            <p>
              {deskCovered ? 'Victory Front Desk covered on this day.' : 'Coverage alert: Victory Front Desk has no active shift assigned.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="ops-seg" role="group" aria-label="Schedule view">
              <button type="button" aria-pressed={view === 'day'} onClick={() => setView('day')}>Daily timeline</button>
              <button type="button" aria-pressed={view === 'week'} onClick={() => setView('week')}>Week grid</button>
            </div>
            {demoRunning ? (
              <button type="button" className="ops-btn is-sm is-danger" onClick={stopDemo}>
                <Square size={12} strokeWidth={1.5} aria-hidden="true" /> Stop
              </button>
            ) : (
              <button type="button" className="ops-btn is-sm is-primary" onClick={runDemo} data-testid="shifts-demo-btn">
                <Play size={12} strokeWidth={1.5} aria-hidden="true" /> Run demo
              </button>
            )}
            <button type="button" className="ops-btn is-sm" onClick={exportCsv}>
              <Download size={14} strokeWidth={1.5} aria-hidden="true" /> CSV
            </button>
            <button type="button" className="ops-btn is-sm" onClick={() => setAdding((v) => !v)}>
              <Plus size={14} strokeWidth={1.5} aria-hidden="true" /> Add shift
            </button>
          </div>
        </div>

        {demoNote && <p className="mb-3 ops-badge is-purple" role="status">{demoNote}</p>}

        {adding && (
          <form onSubmit={submitShift} className="mb-4 grid gap-2 rounded-2xl border border-black/10 bg-white/85 p-3 sm:grid-cols-5">
            <select className="ops-select" value={personId} onChange={(e) => setPersonId(e.target.value)} aria-label="Staff member">
              {ops.contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select className="ops-select" value={role} onChange={(e) => setRole(e.target.value as ShiftRecord['role'])} aria-label="Role">
              <option>RA</option>
              <option>OA</option>
              <option>SCADhome Mentor</option>
              <option>Community Director</option>
              <option>Maintenance</option>
            </select>
            <select className="ops-select" value={location} onChange={(e) => setLocation(e.target.value as ShiftRecord['location'])} aria-label="Shift location">
              <option>Victory Front Desk</option>
              <option>Sand Rounds</option>
              <option>Sail Rounds</option>
              <option>Surf Rounds</option>
              <option>On-call Desk</option>
            </select>
            <input className="ops-input" type="number" min={0} max={23} value={startHour} onChange={(e) => setStartHour(Number(e.target.value))} aria-label="Start hour" />
            <input className="ops-input" type="number" min={1} max={24} value={endHour} onChange={(e) => setEndHour(Number(e.target.value))} aria-label="End hour" />
            {conflictMsg && <p className="text-[13px] text-[#b80012] sm:col-span-5" role="alert">{conflictMsg}</p>}
            <div className="flex gap-2 sm:col-span-5">
              <button type="submit" className="ops-btn is-primary is-sm">Save shift</button>
              <button type="button" className="ops-btn is-sm" onClick={() => setAdding(false)}>Cancel</button>
            </div>
          </form>
        )}

        {view === 'day' ? (
          <>
            <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Choose day">
              {DAYS.map((day, idx) => (
                <button key={day} type="button" className="ops-chip" aria-pressed={selectedDay === idx} onClick={() => setSelectedDay(idx)}>
                  {day}
                </button>
              ))}
            </div>
            <div className="ops-timeline">
              {dayShifts.map((s) => {
                const { leftPct, widthPct } = barBounds(s);
                const st = STATUS_BADGE[s.status];
                const barCls = s.status === 'active' ? 'is-active' : s.status === 'break' ? 'is-break' : s.status === 'swapping' ? 'is-swapping' : 'is-scheduled';
                const other = ops.contacts.find((c) => c.id !== s.personId && (c.role === 'Resident Assistant' || c.role === 'Office Assistant' || c.role === 'SCADhome Mentor'));
                return (
                  <div key={s.id} className="ops-timeline-row">
                    <div className="min-w-0">
                      <div className="font-semibold text-[13.5px] truncate">{s.personName}</div>
                      <div className="text-[12px] text-[#6e6e73]">{s.role} · {s.location}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <span className={`ops-badge ${st.cls}`}>{st.label}{s.breakUntil ? ` (${s.breakUntil})` : ''}</span>
                        {s.swapWithName && <span className="ops-badge is-purple">{s.personName.split(' ')[0]} → {s.swapWithName.split(' ')[0]}</span>}
                      </div>
                    </div>
                    <div className="space-y-2 min-w-0">
                      <div className="ops-timeline-track">
                        <div className={`ops-shift-bar ${barCls}`} style={{ left: `${leftPct}%`, width: `${widthPct}%` }}>
                          <span className="tabular-nums">{formatHour(s.startHour)}–{formatHour(s.endHour)}{s.endHour <= s.startHour ? ' +1' : ''}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" className="ops-btn is-sm" onClick={() => opsStore.update((stState) => toggleShiftBreak(stState, s.id, '15 min'))}>
                          <Coffee size={12} strokeWidth={1.5} aria-hidden="true" /> {s.status === 'break' ? 'End break' : 'Take break'}
                        </button>
                        {other && s.status !== 'swapping' && (
                          <button type="button" className="ops-btn is-sm" onClick={() => opsStore.update((stState) => requestShiftSwap(stState, s.id, other.id, other.name, 'Shift swap requested'))}>
                            <ArrowLeftRight size={12} strokeWidth={1.5} aria-hidden="true" /> Swap with {other.name.split(' ')[0]}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              {!dayShifts.length && <p className="py-6 text-center text-[13.5px] text-[#6e6e73]">No shifts scheduled for {DAYS[selectedDay]}.</p>}
            </div>
          </>
        ) : (
          <div className="ops-week-grid">
            {DAYS.map((day, idx) => {
              const items = visible.filter((s) => s.dayOffset === idx).sort((a, b) => a.startHour - b.startHour);
              return (
                <div key={day} className="ops-day-col">
                  <h4>{day}</h4>
                  {items.map((s) => (
                    <div key={s.id} className="rounded-xl border border-black/10 bg-white p-2 text-[12px]">
                      <div className="font-semibold">{s.personName}</div>
                      <div className="text-[#6e6e73]">{s.role} · {formatHour(s.startHour)}–{formatHour(s.endHour)}</div>
                      <span className={`mt-1 ops-badge ${STATUS_BADGE[s.status].cls}`}>{STATUS_BADGE[s.status].label}</span>
                    </div>
                  ))}
                  {!items.length && <p className="text-[12px] text-[#6e6e73]">Open</p>}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="ops-card glass" aria-labelledby="ops-swaps-title">
        <div className="ops-card-head">
          <div>
            <h3 id="ops-swaps-title">Shift swap queue</h3>
            <p>{pendingSwaps.length} pending handoff {pendingSwaps.length === 1 ? 'request' : 'requests'}.</p>
          </div>
        </div>
        <div className="space-y-2">
          {pendingSwaps.map((sw) => (
            <div key={sw.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/10 bg-white/85 p-3 text-[13.5px]">
              <div>
                <strong>{sw.fromName} → {sw.toName}</strong>
                <div className="text-[12.5px] text-[#6e6e73]">{sw.reason} · Requested {sw.createdAt}</div>
              </div>
              <div className="flex gap-2">
                <button type="button" className="ops-btn is-sm is-primary" onClick={() => opsStore.update((s) => approveShiftSwap(s, sw.id))}>
                  <Check size={13} strokeWidth={1.5} aria-hidden="true" /> Approve
                </button>
                <button type="button" className="ops-btn is-sm" onClick={() => opsStore.update((s) => declineShiftSwap(s, sw.id))}>
                  <X size={13} strokeWidth={1.5} aria-hidden="true" /> Decline
                </button>
              </div>
            </div>
          ))}
          {!pendingSwaps.length && <p className="text-[13px] text-[#6e6e73]">No pending swaps. Trigger one above or run the demo.</p>}
        </div>
      </section>
    </div>
  );
}
