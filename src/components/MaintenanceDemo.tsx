// The Streamline demo: a scripted "Monday morning" on the real floor map.
// Notifications arrive, rooms light up, a plan is chosen, a problem is typed
// and logged (it really saves), then the queue drains. Nothing here fakes the
// map: it is the same FloorMap with demo blips.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Bell, Check, Clock, Droplets, Paintbrush, Sparkles, Wind, Wrench, X, Zap } from 'lucide-react';
import type { TourFloor, TourItem } from '../data/tour3dPlan';
import type { TourItemProgress } from '../lib/tour3d';
import {
  estimateCompletion, newTaskId, TRADE_BY_CATEGORY,
  type MaintenanceCategory, type MaintenancePriority, type MaintenanceTask,
} from '../lib/maintenance';
import { FloorMap, itemTitle } from './FloorMap';

type Phase = 'intro' | 'burst' | 'report' | 'ask' | 'plan' | 'log' | 'resolve' | 'done';
interface DemoTask {
  id: string; roomId: string; category: MaintenanceCategory; priority: MaintenancePriority;
  note: string; status: 'open' | 'done'; longLead?: boolean;
}

const PHASES: Phase[] = ['intro', 'burst', 'report', 'ask', 'plan', 'log', 'resolve', 'done'];
const PHASE_LABEL: Record<Phase, string> = { intro: 'Start', burst: 'Alerts', report: 'Report', ask: 'Ask', plan: 'Plan', log: 'Log one', resolve: 'Clear', done: 'Done' };
const PRIORITY_COLOR: Record<MaintenancePriority, string> = { high: 'bg-red-500', medium: 'bg-amber-500', low: 'bg-sky-500' };
/** The morning report's recommendation for each seeded issue. */
const ACTIONS = [
  'Shut-off tagged and the vendor is booked for 9:00.',
  'Thermostat reset remotely; a tech has the part.',
  'Bulb and ballast are on the cart.',
  'Drain filter cleared, rinse cycle running.',
  'Queued for the next turn day - not urgent.',
];
const QUESTIONS: Array<{ id: 'staff' | 'hours' | 'first'; q: string; options: Array<{ label: string; value: string }> }> = [
  { id: 'staff', q: 'How many staff do you have today?', options: [{ label: 'Just me', value: '1' }, { label: '2 of us', value: '2' }, { label: 'A full crew', value: '4' }] },
  { id: 'hours', q: 'How long do you have this morning?', options: [{ label: '1 hour', value: '1' }, { label: '3 hours', value: '3' }, { label: 'All morning', value: '6' }] },
  { id: 'first', q: 'What gets fixed first?', options: [{ label: 'Water', value: 'water' }, { label: 'AC & heat', value: 'ac' }, { label: 'Resident comfort', value: 'comfort' }] },
];
const FIRST_LABEL: Record<string, string> = { water: 'water', ac: 'AC & heat', comfort: 'resident comfort' };
const SEED: Array<{ category: MaintenanceCategory; priority: MaintenancePriority; note: string; longLead?: boolean }> = [
  { category: 'Plumbing', priority: 'high', note: 'Burst pipe under the vanity' },
  { category: 'HVAC', priority: 'high', note: 'No heat · thermostat fault' },
  { category: 'Electrical', priority: 'medium', note: 'Hall light out' },
  { category: 'Appliance', priority: 'medium', note: 'Dishwasher not draining' },
  { category: 'Paint & walls', priority: 'low', note: 'Door frame scuffed' },
];
const QUICK: Array<{ label: string; category: MaintenanceCategory; priority: MaintenancePriority; note: string; longLead?: boolean }> = [
  { label: 'Leak', category: 'Plumbing', priority: 'high', note: 'Water leak under the bathroom sink' },
  { label: 'AC out', category: 'HVAC', priority: 'high', note: 'AC not cooling' },
  { label: 'Cracked glass', category: 'Other', priority: 'high', note: 'Cracked window glass at the corner', longLead: true },
  { label: 'Slow drain', category: 'Plumbing', priority: 'medium', note: 'Slow drain in bath B' },
  { label: 'Wall scuffs', category: 'Paint & walls', priority: 'low', note: 'Scuffed paint in the hallway' },
];

function CategoryIcon({ category, className }: { category: MaintenanceCategory; className?: string }) {
  const Icon = category === 'Plumbing' ? Droplets : category === 'HVAC' ? Wind : category === 'Electrical' ? Zap : category === 'Paint & walls' ? Paintbrush : Wrench;
  return <Icon className={className} aria-hidden="true" />;
}

export function MaintenanceDemo({ floor, selectedRoomId, onSelectRoom, progress, modelDone, onAddTask, onClose, reminder, onReminder }: {
  floor: TourFloor;
  selectedRoomId: string | null;
  onSelectRoom: (id: string) => void;
  progress: Record<string, TourItemProgress>;
  modelDone: (item: TourItem) => boolean;
  onAddTask: (task: { roomId: string; category: MaintenanceCategory; priority: MaintenancePriority; note: string; longLead?: boolean }) => void;
  onClose: () => void;
  reminder: string | null;
  onReminder: (time: string | null) => void;
}) {
  const [phase, setPhase] = useState<Phase>('intro');
  const [demoTasks, setDemoTasks] = useState<DemoTask[]>([]);
  const [revealed, setRevealed] = useState(0);
  const [adherence, setAdherence] = useState(70);
  const [problem, setProblem] = useState('');
  const [category, setCategory] = useState<MaintenanceCategory>('Plumbing');
  const [priority, setPriority] = useState<MaintenancePriority>('high');
  const [longLead, setLongLead] = useState(false);
  const [targetRoom, setTargetRoom] = useState(selectedRoomId ?? '');
  const [remind, setRemind] = useState(Boolean(reminder));
  const [remindAt, setRemindAt] = useState(reminder ?? '08:00');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const logged = useRef(0);

  const staff = Number(answers.staff ?? '2');
  const hours = Number(answers.hours ?? '3');
  const first = answers.first ?? 'comfort';

  const units = useMemo(() => [...floor.units, ...floor.spaces], [floor]);
  const roomLabel = (id: string) => units.find((u) => u.id === id)?.id ?? id;
  const title = (id: string) => {
    const item = units.find((u) => u.id === id);
    return item ? itemTitle(item) : `Room ${id}`;
  };

  const seedRooms = useMemo(() => floor.units.slice(0, SEED.length).map((u) => u.id), [floor]);
  const start = () => {
    setDemoTasks(SEED.map((s, i) => ({ ...s, id: newTaskId(Date.now() + i, i / 10), roomId: seedRooms[i % Math.max(1, seedRooms.length)] ?? '', status: 'open' })));
    setRevealed(0);
    setTargetRoom(seedRooms[0] ?? '');
    setPhase('burst');
  };

  // Alerts come on one at a time, like a slow dimmer, not all at once.
  useEffect(() => {
    if (phase !== 'burst' || revealed >= SEED.length) return;
    const id = window.setTimeout(() => setRevealed((n) => n + 1), revealed === 0 ? 250 : 620);
    return () => window.clearTimeout(id);
  }, [phase, revealed]);

  const markers = useMemo(() => {
    const out: Record<string, { count: number; tone: 'high' | 'medium' | 'low' | 'done' }> = {};
    demoTasks.slice(0, phase === 'burst' ? revealed : demoTasks.length).forEach((t, i) => {
      if (!t.roomId) return;
      const active = t.status !== 'done';
      const prev = out[t.roomId];
      const tone = active ? t.priority : prev ? prev.tone : 'done';
      out[t.roomId] = { count: (prev?.count ?? 0) + (active ? 1 : 0), tone: active ? (prev && prev.tone === 'high' ? 'high' : tone) : tone };
      void i;
    });
    return out;
  }, [demoTasks, phase, revealed]);

  const open = demoTasks.filter((t) => t.status !== 'done');
  const estimate = estimateCompletion(open.map((t) => ({ ...t, building: floor.building, floor: floor.level, createdAt: '', updatedAt: '' })), adherence / 100, Math.max(0.5, staff / 2));

  // The morning report has already run three of the fixes when it opens.
  useEffect(() => {
    if (phase !== 'report') return;
    setDemoTasks((list) => list.map((t, i) => (i < 3 ? { ...t, status: 'done' } : t)));
  }, [phase]);

  useEffect(() => {
    if (phase === 'resolve' && demoTasks.length && demoTasks.every((t) => t.status === 'done')) setPhase('done');
  }, [phase, demoTasks]);

  const logProblem = () => {
    if (!problem.trim() || !targetRoom) return;
    onAddTask({ roomId: targetRoom, category, priority, note: problem.trim(), longLead });
    setDemoTasks((list) => [...list, { id: newTaskId(), roomId: targetRoom, category, priority, note: problem.trim(), status: 'open', longLead }]);
    onSelectRoom(targetRoom);
    logged.current += 1;
    setProblem('');
    setLongLead(false);
  };

  const resolveNext = () => {
    setDemoTasks((list) => {
      const rank = { high: 3, medium: 2, low: 1 };
      const prefer = (t: DemoTask) => first === 'water' ? t.category === 'Plumbing' : first === 'ac' ? t.category === 'HVAC' : true;
      const score = (t: DemoTask) => rank[t.priority] + (prefer(t) ? 0.5 : 0);
      const index = list.reduce((best, t, i) => (t.status === 'open' && (best < 0 || score(t) > score(list[best])) ? i : best), -1);
      if (index < 0) return list;
      const next = [...list];
      next[index] = { ...next[index], status: 'done' };
      return next;
    });
  };

  const step = PHASES.indexOf(phase);
  const solved = demoTasks.filter((t) => t.status === 'done').length;

  return (
    <div className="demo-overlay" role="dialog" aria-modal="true" aria-labelledby="demo-title">
      <header className="demo-bar">
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-[var(--finish-accent,#f3b562)]" aria-hidden="true" />
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#f2ece2]">Streamline demo</span>
        </div>
        <ol className="demo-steps" aria-label="Demo steps">
          {PHASES.slice(1).map((p, i) => <li key={p} aria-current={phase === p ? 'step' : undefined} data-on={step >= i + 1}>{PHASE_LABEL[p]}</li>)}
        </ol>
        <button type="button" onClick={onClose} aria-label="Close demo" className="demo-close"><X size={16} /></button>
      </header>

      <div className="demo-body">
        {phase === 'intro' ? (
          <div className="demo-intro">
            <p className="demo-kicker">Community director · interactive demo</p>
            <h2 id="demo-title">Monday, 7:58 AM.</h2>
            <p>Five things came in overnight and they are already sorted for you. In about a minute you will triage them, plan the week, log one yourself, and clear the board.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={start} className="demo-primary">Start the morning <ArrowRight size={15} aria-hidden="true" /></button>
              <button type="button" onClick={onClose} className="demo-ghost">Not now</button>
            </div>
            <p className="demo-note">Runs on the real {floor.building === 'sail' ? 'Sail' : 'Surf'} floor {floor.level} map. Anything you log is saved to your board.</p>
          </div>
        ) : (
          <>
            <div className="demo-stage">
              <div className={`demo-notes ${phase === 'burst' ? '' : 'demo-notes--gone'}`} aria-live="polite">
                {demoTasks.slice(0, SEED.length).map((t, i) => (
                  <article key={t.id} className={`demo-note demo-note--${i} ${i < revealed ? 'is-in' : ''}`} style={{ animationDelay: `${i * 90}ms` }}>
                    <div className="flex items-center gap-2">
                      <span className={`grid h-7 w-7 place-items-center rounded-full text-white ${PRIORITY_COLOR[t.priority]}`}><CategoryIcon category={t.category} className="h-3.5 w-3.5" /></span>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#f2ece2]">{TRADE_BY_CATEGORY[t.category]}</p>
                      <span className="ml-auto font-mono text-[10px] text-[#f2ece2]/55">{t.roomId}</span>
                    </div>
                    <p className="mt-1.5 text-[13px] leading-snug text-[#f2ece2]/85">{t.note}</p>
                  </article>
                ))}
              </div>

              <FloorMap floor={floor} selectedId={targetRoom || null} progress={progress} modelDone={modelDone} onSelect={(id) => setTargetRoom(id)} markers={markers} />

              {phase === 'burst' && (
                <div className="demo-counter">
                  <Bell size={14} aria-hidden="true" /> {revealed} new · {demoTasks.slice(0, revealed).filter((t) => t.priority === 'high').length} urgent
                </div>
              )}
            </div>

            <div className="demo-dock">
              {phase === 'burst' && (
                <>
                  <p className="demo-dock-copy">They arrive one by one, already triaged by trade and urgency.</p>
                  <button type="button" disabled={revealed < SEED.length} onClick={() => setPhase('report')} className="demo-primary">Open Streamline <ArrowRight size={15} aria-hidden="true" /></button>
                </>
              )}

              {phase === 'report' && (
                <div className="w-full">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <p className="demo-kicker">Morning report · 5 issues, 3 already handled</p>
                      <p id="demo-title" className="demo-estimate">2 need you</p>
                    </div>
                    <button type="button" onClick={() => setPhase('ask')} className="demo-primary">Take the questions <ArrowRight size={15} aria-hidden="true" /></button>
                  </div>
                  <ul className="demo-report mt-2">
                    {demoTasks.slice(0, SEED.length).map((t, i) => (
                      <li key={t.id} className="demo-report-row">
                        <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-white ${PRIORITY_COLOR[t.priority]}`}><CategoryIcon category={t.category} className="h-3 w-3" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[12px] font-semibold">{t.roomId} · {TRADE_BY_CATEGORY[t.category]}</span>
                          <span className="block truncate text-[11px] text-[#f2ece2]/60">{t.note}</span>
                          <span className="block text-[11px] text-[#f2ece2]/80">{ACTIONS[i] ?? 'Reviewed.'}</span>
                        </span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[9px] uppercase ${t.status === 'done' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>{t.status === 'done' ? 'Handled' : 'Needs you'}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {phase === 'ask' && (() => {
                const answered = QUESTIONS.filter((q) => answers[q.id]);
                const current = QUESTIONS.find((q) => !answers[q.id]);
                return (
                  <div className="w-full">
                    <div className="flex items-center gap-2">
                      <p className="demo-kicker">A few questions · {answered.length}/{QUESTIONS.length}</p>
                      <span className="ml-auto flex gap-1" aria-hidden="true">{QUESTIONS.map((q) => <i key={q.id} className={`h-1.5 w-6 rounded-full ${answers[q.id] ? 'bg-[#f3b562]' : 'bg-[#f2ece2]/15'}`} />)}</span>
                    </div>
                    {current ? (
                      <>
                        <p id="demo-title" className="mt-1 text-[1.15rem] font-semibold">{current.q}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {current.options.map((o) => (
                            <button key={o.value} type="button" onClick={() => setAnswers((a) => ({ ...a, [current.id]: o.value }))} className="demo-ghost">{o.label}</button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <>
                        <p id="demo-title" className="mt-1 text-[1.05rem] font-semibold">{staff} staff · {hours} hours · {FIRST_LABEL[first]} first</p>
                        <p className="mt-1 max-w-[60ch] text-[12px] leading-relaxed text-[#f2ece2]/65">
                          With {staff === 1 ? 'just you' : `${staff} staff`} and {hours} hour{hours === 1 ? '' : 's'}, the board clears in about {estimate.label}.{' '}
                          {first === 'water' ? 'Water goes first, so the burst pipe leads.' : first === 'ac' ? 'AC goes first, so the no-heat room leads.' : 'Residents first, so the occupied rooms lead.'}
                          {hours < 3 ? ' You will need a second pass tomorrow for the rest.' : ''}
                        </p>
                        <div className="mt-3 flex justify-end"><button type="button" onClick={() => setPhase('plan')} className="demo-primary">Follow the plan <ArrowRight size={15} aria-hidden="true" /></button></div>
                      </>
                    )}
                  </div>
                );
              })()}

              {phase === 'plan' && (
                <div className="w-full">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="demo-kicker">Estimated time to clear</p>
                      <p id="demo-title" className="demo-estimate">{estimate.label}{estimate.longLead ? ' + long-lead' : ''}</p>
                    </div>
                    <p className="max-w-[34ch] text-[11px] leading-relaxed text-[#f2ece2]/55">A part or vendor item adds about a month however hard you push, like the Surf corner glass.</p>
                  </div>
                  <label className="mt-3 block text-[11px] text-[#f2ece2]/70" htmlFor="demo-adherence">How closely will you stick to the plan? <strong className="text-[#f2ece2]">{adherence}%</strong></label>
                  <input id="demo-adherence" type="range" min={0} max={100} value={adherence} onChange={(e) => setAdherence(Number(e.target.value))} className="w-full accent-[#f3b562]" />
                  <div className="mt-3 flex justify-end">
                    <button type="button" onClick={() => setPhase('log')} className="demo-primary">Follow the plan <ArrowRight size={15} aria-hidden="true" /></button>
                  </div>
                </div>
              )}

              {phase === 'log' && (
                <div className="w-full">
                  <p className="demo-kicker">Log one yourself</p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK.map((q) => (
                      <button key={q.label} type="button" onClick={() => { setProblem(q.note); setCategory(q.category); setPriority(q.priority); setLongLead(Boolean(q.longLead)); }}
                        className="min-h-8 rounded-full border border-[#f2ece2]/25 px-3 text-[11px] text-[#f2ece2]/80 hover:border-[#f3b562]">{q.label}</button>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <input value={problem} onChange={(e) => setProblem(e.target.value)} placeholder="Type a problem…" aria-label="Describe the problem" className="min-h-11 min-w-[220px] flex-1 rounded-[8px] border border-[#f2ece2]/20 bg-[#1c1814] px-3 text-[13px] text-[#f2ece2] placeholder:text-[#f2ece2]/40" />
                    <select value={targetRoom} onChange={(e) => setTargetRoom(e.target.value)} aria-label="Room" className="min-h-11 rounded-[8px] border border-[#f2ece2]/20 bg-[#1c1814] px-2 text-[12px] text-[#f2ece2]">
                      {units.map((u) => <option key={u.id} value={u.id}>{itemTitle(u)}</option>)}
                    </select>
                    <select value={category} onChange={(e) => setCategory(e.target.value as MaintenanceCategory)} aria-label="Category" className="min-h-11 rounded-[8px] border border-[#f2ece2]/20 bg-[#1c1814] px-2 text-[12px] text-[#f2ece2]">
                      {(Object.keys(TRADE_BY_CATEGORY) as MaintenanceCategory[]).map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <div className="flex gap-1 rounded-full border border-[#f2ece2]/20 p-1" role="group" aria-label="Priority">
                      {(['low', 'medium', 'high'] as const).map((p) => (
                        <button key={p} type="button" aria-pressed={priority === p} onClick={() => setPriority(p)} className={`min-h-7 rounded-full px-2.5 text-[10px] font-semibold uppercase ${priority === p ? `${PRIORITY_COLOR[p]} text-white` : 'text-[#f2ece2]/55'}`}>{p}</button>
                      ))}
                    </div>
                    <label className="flex items-center gap-1.5 text-[11px] text-[#f2ece2]/65">
                      <input type="checkbox" checked={longLead} onChange={(e) => setLongLead(e.target.checked)} className="h-4 w-4 accent-[#f3b562]" /> Part or vendor needed
                    </label>
                    <button type="button" onClick={logProblem} disabled={!problem.trim() || !targetRoom} className="demo-primary ml-auto">Log it <Check size={15} aria-hidden="true" /></button>
                    <button type="button" onClick={() => setPhase('resolve')} className="demo-ghost">Clear the board <ArrowRight size={14} aria-hidden="true" /></button>
                  </div>
                </div>
              )}

              {phase === 'resolve' && (
                <div className="w-full">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="demo-kicker">The board, draining</p>
                      <p id="demo-title" className="demo-estimate">{open.length} left</p>
                    </div>
                    <button type="button" onClick={resolveNext} disabled={!open.length} className="demo-primary">Resolve next <Check size={15} aria-hidden="true" /></button>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#f2ece2]/10">
                    <div className="h-full rounded-full bg-[#f3b562] transition-[width] duration-500" style={{ width: `${demoTasks.length ? (solved / demoTasks.length) * 100 : 0}%` }} />
                  </div>
                  <p className="mt-2 text-[11px] text-[#f2ece2]/55">{solved} of {demoTasks.length} cleared · blips drop off as you go.</p>
                </div>
              )}

              {phase === 'done' && (
                <div className="w-full">
                  <p className="demo-kicker">Board clear</p>
                  <p id="demo-title" className="demo-estimate">{solved} tasks cleared</p>
                  <label className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-[#f2ece2]/75">
                    <input type="checkbox" checked={remind} onChange={(e) => { setRemind(e.target.checked); onReminder(e.target.checked ? remindAt : null); }} className="h-4 w-4 accent-[#f3b562]" />
                    <Clock size={14} aria-hidden="true" /> Remind me each morning at
                    <input type="time" value={remindAt} onChange={(e) => { setRemindAt(e.target.value); if (remind) onReminder(e.target.value); }} aria-label="Reminder time" className="rounded-[6px] border border-[#f2ece2]/20 bg-[#1c1814] px-1.5 py-1 text-[12px] text-[#f2ece2]" />
                    <span className="text-[10px] text-[#f2ece2]/45">(shows when you open the app)</span>
                  </label>
                  <div className="mt-3 flex justify-end">
                    <button type="button" onClick={onClose} className="demo-primary">Finish demo <Check size={15} aria-hidden="true" /></button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
