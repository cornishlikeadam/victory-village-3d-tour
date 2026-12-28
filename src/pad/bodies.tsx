// What each kind of panel shows. Every number here is worked out from the hall
// records or from work logged on this device.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Copy, Footprints, Mail, MessageSquare, Pin, Plus, Ruler } from 'lucide-react';
import { ASSET_BASE } from '../config';
import { FloorMap } from '../components/FloorMap';
import { TOUR_FLOORS } from '../data/tour3dPlan';
import { BUILDING_NAMES, towerHash, type JourneyBuilding } from '../lib/journey';
import {
  MAINTENANCE_CATEGORIES, MAINTENANCE_PRIORITIES, PRIORITY_LABEL, PRIORITY_RANK, dispatchSummary, estimateCompletion, newTaskId, roomKey, roomMarkers,
  setTaskStatus, taskTotals, type MaintenanceCategory, type MaintenancePriority, type MaintenanceTask,
} from '../lib/maintenance';
import { BUILDING_IDS, feet, fitPiece, plural, type Space, type Unit } from './directory';
import { DIR } from './data';
import { FurnitureBody } from '../furniture/FurnitureBody';
import { assignContactToProject, lowStockItems, opsStore, sendCommsMessage, useOps } from '../ops/store';
import { formatHour } from '../ops/formula';
import '../ops/ops.css';
import type { Focus, Panel, PanelSpec } from './state';
import { useSample, useWork, workStore } from './store';
import { WebBox } from './WebBox';
import { cameraFor, type Camera } from '../cameras/cameras';
import { engine } from '../cameras/engine';
import { Feed, usePlaying } from '../cameras/Feed';
import { cameraStore, useCameras } from '../cameras/store';
import { filterResidents } from '../lib/residents';
import { residentStore, useResidentOutreach } from '../lib/residentStore';

export interface PanelApi {
  select: (id: string, focus: Focus) => void;
  patch: (id: string, patch: Partial<Panel>) => void;
  spawn: (id: string, spec: PanelSpec) => void;
  route: (id: string, hash: string) => void;
  tabs: (id: string, tabs: string[], tab: number) => void;
  ask: (id: string, text: string) => void;
}
type BodyProps = { panel: Panel; api: PanelApi };

const focusOf = (u: Unit): Focus => ({ building: u.building, floor: u.floor, roomId: u.id });
const unitOf = (p: Panel) => (p.focus.roomId ? DIR.byId.get(p.focus.roomId) : undefined);
export const imageOf = (u: Unit | undefined) => (u?.image ? `${ASSET_BASE}${u.image}` : null);
const unitForTask = (t: MaintenanceTask) => DIR.byId.get(`${t.building}-${t.roomId}`);

function Empty({ children }: { children: React.ReactNode }) { return <div className="pb-empty">{children}</div>; }

function Segments<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ id: T; name: string }>; onChange: (v: T) => void }) {
  return (
    <div className="pb-seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.name}</button>)}
    </div>
  );
}
const BUILDING_OPTIONS = BUILDING_IDS.map((id) => ({ id, name: BUILDING_NAMES[id] }));

/* ---------- every room ---------- */
const BED_NAME: Record<number, string> = { 1: '1 bed', 2: '2 beds', 4: '4 beds' };
type Shade = NonNullable<Panel['shade']>;

function Units({ panel, api }: BodyProps) {
  const { building } = panel.focus;
  const shade: Shade = panel.shade ?? 'beds';
  const setShade = (next: Shade) => api.patch(panel.id, { shade: next });
  const work = useWork();
  const grid = useRef<HTMLDivElement>(null);
  const busy = useMemo(() => new Set(work.filter((t) => t.status !== 'done').map((t) => `${t.building}-${t.roomId}`)), [work]);
  const levels = [...DIR.floors[building]].reverse();
  const here = DIR.units.filter((u) => u.building === building);
  const across = Math.max(...levels.map((level) => here.filter((u) => u.floor === level).length));
  const stop = here.some((u) => u.id === panel.focus.roomId) ? panel.focus.roomId : here[0].id;
  const tone = (u: Unit) => (shade === 'beds' ? `b${u.beds}` : shade === 'model' ? (u.estimate ? 'work' : u.hasModel ? 'yes' : 'no') : busy.has(u.id) ? 'work' : 'no');
  const counts = shade === 'beds'
    ? [1, 2, 4].map((n) => ({ key: `b${n}`, name: BED_NAME[n], n: here.filter((u) => u.beds === n).length, beds: n })).filter((c) => c.n)
    : shade === 'model'
      ? [{ key: 'yes', name: '3D model on file', n: here.filter((u) => u.hasModel && !u.estimate).length }, { key: 'work', name: 'Estimate to check', n: here.filter((u) => u.estimate).length }, { key: 'no', name: 'Not yet', n: here.filter((u) => !u.hasModel).length }].filter((c) => c.n)
      : [{ key: 'work', name: 'Open work', n: here.filter((u) => busy.has(u.id)).length }, { key: 'no', name: 'Clear', n: here.filter((u) => !busy.has(u.id)).length }];

  // Arrow keys walk the building: along a floor, or up and down between floors.
  const onKey = (e: React.KeyboardEvent) => {
    const cells = [...(grid.current?.querySelectorAll<HTMLButtonElement>('[data-room]') ?? [])];
    const from = cells.indexOf(document.activeElement as HTMLButtonElement);
    if (from < 0) return;
    let to = -1;
    if (e.key === 'ArrowRight') to = from + 1;
    if (e.key === 'ArrowLeft') to = from - 1;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const up = e.key === 'ArrowUp';
      const level = Number(cells[from].dataset.floor) + (up ? 1 : -1);
      const row = cells.filter((c) => Number(c.dataset.floor) === level);
      const column = cells.filter((c) => c.dataset.floor === cells[from].dataset.floor).indexOf(cells[from]);
      to = cells.indexOf(row[Math.min(column, row.length - 1)]);
    }
    if (to < 0 || to >= cells.length) return;
    e.preventDefault();
    e.stopPropagation();
    cells[to].focus();
  };

  return (
    <div className="pb pb-units">
      <div className="pb-row">
        <Segments label="Building" value={building} options={BUILDING_OPTIONS} onChange={(b) => api.select(panel.id, { building: b, floor: DIR.floors[b][0], roomId: null })} />
        <Segments label="Colour rooms by" value={shade} options={[{ id: 'beds', name: 'Beds' }, { id: 'model', name: '3D' }, { id: 'work', name: 'Work' }]} onChange={setShade} />
      </div>
      <div className="units-floors" ref={grid} onKeyDown={onKey}>
        {levels.map((level) => (
          <div key={level} className="units-floor" data-on={level === panel.focus.floor ? '' : undefined}>
            <button type="button" className="units-level" aria-label={`${BUILDING_NAMES[building]} floor ${level}`} aria-pressed={level === panel.focus.floor} onClick={() => api.select(panel.id, { building, floor: level, roomId: null })}>{level}</button>
            <div className="units-cells" role="group" aria-label={`Floor ${level} rooms`} style={{ '--across': across } as React.CSSProperties}>
              {here.filter((u) => u.floor === level).map((u) => (
                <button
                  key={u.id}
                  type="button"
                  data-room={u.id}
                  data-floor={level}
                  data-tone={tone(u)}
                  data-dim={panel.beds && shade === 'beds' && u.beds !== panel.beds ? '' : undefined}
                  tabIndex={u.id === stop ? 0 : -1}
                  aria-pressed={u.id === panel.focus.roomId}
                  aria-label={`${u.number}, ${u.layoutName}${u.estimate ? ', estimated 3D model' : u.hasModel ? ', 3D model' : ''}${busy.has(u.id) ? ', open work' : ''}`}
                  title={`${u.number} · ${u.layoutName}`}
                  onClick={() => api.select(panel.id, focusOf(u))}
                >
                  {u.number.slice(-2)}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="units-key">
        {counts.map((c) => {
          const beds = 'beds' in c ? (c.beds as number) : undefined;
          return beds
            ? <button key={c.key} type="button" aria-pressed={panel.beds === beds} onClick={() => api.patch(panel.id, { beds: panel.beds === beds ? undefined : beds })}><i data-tone={c.key} />{c.name}<b>{c.n}</b></button>
            : <span key={c.key}><i data-tone={c.key} />{c.name}<b>{c.n}</b></span>;
        })}
      </div>
    </div>
  );
}

/* ---------- one room ---------- */
export function Picture({ unit }: { unit: Unit }) {
  const src = imageOf(unit);
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  if (src && !bad) return <img className="room-pic" src={src} alt={`${unit.number} from above, furnished`} onError={() => setBad(true)} draggable={false} />;
  return <div className="room-pic room-drawn"><Spaces spaces={unit.layout.spaces} label={`${unit.number} spaces drawn to scale`} /></div>;
}

function Room({ panel, api }: BodyProps) {
  const u = unitOf(panel);
  const work = useWork();
  const { roster, selectedSet } = useResidentOutreach();
  if (!u) return <Empty>Pick a room in any wired panel and its card fills in here.</Empty>;
  const open = work.filter((t) => t.status !== 'done' && unitForTask(t)?.id === u.id).length;
  const roomResidents = filterResidents(roster, { roomId: u.id });
  const roomIds = roomResidents.map((r) => r.id);
  return (
    <div className="pb pb-room">
      <Picture unit={u} />
      <div className="room-name"><h4>{u.number}</h4><span>{BUILDING_NAMES[u.building]}, floor {u.floor}</span></div>
      <dl>
        <div><dt>Layout</dt><dd>{u.layoutName}</dd></div>
        <div><dt>Beds</dt><dd>{u.beds}</dd></div>
        <div><dt>Baths</dt><dd>{u.baths}</dd></div>
        <div><dt>3D</dt><dd>{u.estimate ? 'Estimate' : u.hasModel ? 'On file' : 'Not yet'}</dd></div>
        <div><dt>Open work</dt><dd>{open || 'None'}</dd></div>
      </dl>
      {roomResidents.length > 0 && (
        <div className="rounded-xl border border-black/10 bg-white/75 p-2.5 text-[12px] space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <strong>Residents (Hypothetical)</strong>
            <span className="text-[11px] text-[#6e6e73]">{roomResidents.length} bed{roomResidents.length === 1 ? '' : 's'}</span>
          </div>
          {roomResidents.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={selectedSet.has(r.id)}
              onClick={() => residentStore.toggleResident(r.id)}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-black/10 bg-white px-2 py-1.5 text-left"
            >
              <span className="min-w-0">
                <span className="block font-semibold text-[#1d1d1f]">{r.name} · {r.bedLabel}</span>
                <span className="block truncate text-[11px] text-[#515154]">{r.email} · {r.phone}</span>
              </span>
              {selectedSet.has(r.id) && <Check size={13} aria-hidden="true" />}
            </button>
          ))}
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            <button type="button" className="ops-btn is-sm is-primary" onClick={() => residentStore.openComposer('email', { seedIds: roomIds, building: u.building, floor: u.floor, roomId: u.id })}>
              <Mail size={12} aria-hidden="true" /> Email room
            </button>
            <button type="button" className="ops-btn is-sm" onClick={() => residentStore.openComposer('sms', { seedIds: roomIds, building: u.building, floor: u.floor, roomId: u.id })}>
              <MessageSquare size={12} aria-hidden="true" /> Text room
            </button>
          </div>
        </div>
      )}
      {u.estimate && <p className="pb-warn">This layout is estimated from the plan and needs a check on site.</p>}
      {u.fieldCheck && <p className="pb-warn">Floor 5 layouts still need a check on site.</p>}
      <div className="pb-actions">
        {u.hasModel && <button type="button" onClick={() => api.spawn(panel.id, { kind: 'web', tabs: [towerHash({ building: u.building, floor: u.floor, view: 'room', roomId: u.id })] })}><Footprints size={14} aria-hidden="true" /> Look inside</button>}
        <button type="button" onClick={() => api.spawn(panel.id, { kind: 'sizes' })}><Ruler size={14} aria-hidden="true" /> Sizes</button>
        <button type="button" onClick={() => api.spawn(panel.id, { kind: 'compare', pin: u.id })}><Pin size={14} aria-hidden="true" /> Compare</button>
      </div>
    </div>
  );
}

/* ---------- drawn to scale ---------- */
interface Placed extends Space { x: number; y: number }
/** Rows of spaces at one scale. Position on the page is not position in the room. */
function shelve(spaces: Space[], width: number): { boxes: Placed[]; w: number; h: number } {
  const gap = 10;
  let x = 0; let y = 0; let row = 0; let w = 0;
  const boxes = [...spaces].sort((a, b) => b.lengthIn * b.widthIn - a.lengthIn * a.widthIn).map((s) => {
    if (x > 0 && x + s.lengthIn > width) { x = 0; y += row + gap; row = 0; }
    const placed = { ...s, x, y };
    x += s.lengthIn + gap;
    row = Math.max(row, s.widthIn);
    w = Math.max(w, x - gap);
    return placed;
  });
  return { boxes, w, h: y + row };
}
function Spaces({ spaces, label, on, onPick, children }: { spaces: Space[]; label: string; on?: string; onPick?: (code: string) => void; children?: (box: Placed) => React.ReactNode }) {
  const { boxes, w, h } = useMemo(() => [330, 420, 520, 640].map((width) => shelve(spaces, width)).sort((a, b) => Math.abs(a.w / a.h - 1.25) - Math.abs(b.w / b.h - 1.25))[0], [spaces]);
  return (
    <svg viewBox={`-4 -4 ${w + 8} ${h + 8}`} className="spaces" role={onPick ? 'group' : 'img'} aria-label={label}>
      {boxes.map((b) => (
        <g
          key={b.code}
          data-on={b.code === on ? '' : undefined}
          {...(onPick ? {
            role: 'button', tabIndex: 0, 'aria-pressed': b.code === on, 'aria-label': `${b.label}, ${feet(b.lengthIn)} by ${feet(b.widthIn)}`,
            onClick: () => onPick(b.code),
            onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(b.code); } },
          } : {})}
        >
          <rect x={b.x} y={b.y} width={b.lengthIn} height={b.widthIn} rx={2} />
          {b.code === on && children?.(b)}
          <text x={b.x + 7} y={b.y + 16}>{b.label.length * 6 > b.lengthIn - 8 ? `${b.label.slice(0, Math.max(3, Math.floor((b.lengthIn - 18) / 6)))}…` : b.label}</text>
          <text x={b.x + 7} y={b.y + b.widthIn - 8} className="dim">{feet(b.lengthIn)} × {feet(b.widthIn)}</text>
        </g>
      ))}
    </svg>
  );
}

const sourceLine = (u: Unit) => (u.layout.measuredIn === u.number
  ? `Recorded in ${u.number} itself. Position on the page is not the floor plan.`
  : `From the record for this layout (${u.layoutName}), not taped in ${u.number}. Check on site before ordering.`);

function Sizes({ panel }: BodyProps) {
  const u = unitOf(panel);
  const [code, setCode] = useState('COMMON');
  const [pieceId, setPieceId] = useState('');
  if (!u) return <Empty>Pick a room in any wired panel to see its spaces drawn to scale.</Empty>;
  const spaces = u.layout.spaces;
  const space = spaces.find((s) => s.code === code) ?? spaces[0];
  const pieces = DIR.furniture.filter((f) => f.scope === 'all' || f.scope === u.building);
  const piece = pieces.find((f) => f.id === pieceId);
  const fit = piece ? fitPiece(space, piece) : null;
  return (
    <div className="pb pb-sizes">
      <Spaces spaces={spaces} on={space.code} onPick={setCode} label={`Spaces in ${u.number}, one scale`}>
        {(b) => piece && fit && <rect className="piece" x={b.x + 3} y={b.y + 24} width={fit.turned ? piece.depthIn : piece.widthIn} height={Math.min(b.widthIn - 26, fit.turned ? piece.widthIn : piece.depthIn)} rx={3} />}
      </Spaces>
      <label className="pb-field">Try furniture in {space.label}
        <select value={piece ? pieceId : ''} onChange={(e) => setPieceId(e.target.value)}>
          <option value="">Pick a piece</option>
          {pieces.map((f) => <option key={f.id} value={f.id}>{f.name.replace(/^Sand /, '')} ({f.widthIn} × {f.depthIn} in)</option>)}
        </select>
      </label>
      {piece && <p className="sizes-fit" role="status">{fit ? <>Fits{fit.turned ? ', turned sideways' : ''}. Leaves <b>{feet(fit.along)}</b> along the length and <b>{feet(fit.across)}</b> across.</> : <>Does not fit flat in {space.label}.</>}</p>}
      <p className="pb-source">{sourceLine(u)}</p>
    </div>
  );
}

/* ---------- two rooms ---------- */
function Compare({ panel, api }: BodyProps) {
  const right = unitOf(panel);
  const left = panel.pin ? DIR.byId.get(panel.pin) : undefined;
  if (!left) return <Empty>{right ? <>Hold one room still, then pick another.<button type="button" className="pb-main" onClick={() => api.patch(panel.id, { pin: right.id })}><Pin size={14} aria-hidden="true" /> Hold {right.number}</button></> : 'Pick a room first.'}</Empty>;
  if (!right || right.id === left.id) return <Empty><b className="pb-big">{left.number} is held.</b>Pick another room in any wired panel to set it beside this one.</Empty>;
  const big = (u: Unit) => [...u.layout.spaces].sort((a, b) => b.lengthIn * b.widthIn - a.lengthIn * a.widthIn)[0];
  const a = big(left); const b = big(right);
  const w = Math.max(a.lengthIn, b.lengthIn); const h = Math.max(a.widthIn, b.widthIn);
  const rows: Array<[string, string | number, string | number]> = [
    ['Layout', left.layoutName, right.layoutName],
    ['Beds', left.beds, right.beds],
    ['Baths', left.baths, right.baths],
    ['Spaces', left.layout.spaces.length, right.layout.spaces.length],
    ['Largest', `${feet(a.lengthIn)} × ${feet(a.widthIn)}`, `${feet(b.lengthIn)} × ${feet(b.widthIn)}`],
    ['3D', left.estimate ? 'Estimate' : left.hasModel ? 'On file' : 'Not yet', right.estimate ? 'Estimate' : right.hasModel ? 'On file' : 'Not yet'],
  ];
  return (
    <div className="pb pb-compare">
      <table>
        <thead><tr><td /><th scope="col" data-side="a">{left.number}<small>{BUILDING_NAMES[left.building]}, held</small></th><th scope="col" data-side="b">{right.number}<small>{BUILDING_NAMES[right.building]}</small></th></tr></thead>
        <tbody>{rows.map(([name, l, r]) => <tr key={name} data-diff={l !== r ? '' : undefined}><th scope="row">{name}</th><td>{l}</td><td>{r}</td></tr>)}</tbody>
      </table>
      <figure>
        <svg viewBox={`-3 -3 ${w + 6} ${h + 6}`} role="img" aria-label={`Largest space in each room, one scale: ${left.number} ${feet(a.lengthIn)} by ${feet(a.widthIn)}, ${right.number} ${feet(b.lengthIn)} by ${feet(b.widthIn)}`}>
          <rect data-side="a" width={a.lengthIn} height={a.widthIn} rx={2} />
          <rect data-side="b" width={b.lengthIn} height={b.widthIn} rx={2} />
        </svg>
        <figcaption>Largest space in each, laid over the other at one scale. Sizes are by layout record.</figcaption>
      </figure>
      <div className="pb-actions"><button type="button" onClick={() => api.patch(panel.id, { pin: right.id })}><Pin size={14} aria-hidden="true" /> Hold {right.number} instead</button></div>
    </div>
  );
}

/* ---------- work ---------- */
export function SampleNote() {
  return useSample() ? <p className="pb-sample">Sample day, made-up jobs. <button type="button" onClick={() => workStore.setSample(false)}>Use my own</button></p> : null;
}

function Work({ panel, api }: BodyProps) {
  const tasks = useWork();
  const u = unitOf(panel);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState('');
  const [category, setCategory] = useState<MaintenanceCategory>('Plumbing');
  const [priority, setPriority] = useState<MaintenancePriority>('medium');
  const [copied, setCopied] = useState('');
  const { groups, subject, body } = dispatchSummary(tasks);
  const canLog = u && u.building !== 'sand';
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!u || u.building === 'sand') return;
    const now = new Date().toISOString();
    const task: MaintenanceTask = { id: newTaskId(), roomId: u.number, building: u.building, floor: u.floor, category, priority, status: 'open', note: note.trim(), createdAt: now, updatedAt: now };
    workStore.log(task);
    setNote('');
    setAdding(false);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${subject}\n\n${body}`); setCopied('Copied'); } catch { setCopied('Copy was blocked'); }
    window.setTimeout(() => setCopied(''), 1800);
  };
  return (
    <div className="pb pb-work">
      {adding && u ? (
        <form onSubmit={save} className="work-form">
          <strong>New job for {u.number}</strong>
          <label className="pb-field">What is wrong<input autoFocus value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Sink drips" required /></label>
          <div className="work-two">
            <label className="pb-field">Type<select value={category} onChange={(e) => setCategory(e.target.value as MaintenanceCategory)}>{MAINTENANCE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="pb-field">Priority<select value={priority} onChange={(e) => setPriority(e.target.value as MaintenancePriority)}>{MAINTENANCE_PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}</select></label>
          </div>
          <div className="pb-actions"><button type="submit" className="pb-main">Save job</button><button type="button" onClick={() => setAdding(false)}>Cancel</button></div>
        </form>
      ) : (
        <div className="pb-actions">
          <button type="button" className="pb-main" disabled={!canLog} onClick={() => setAdding(true)}><Plus size={14} aria-hidden="true" /> {canLog ? `Log a job for ${u.number}` : 'Log a job'}</button>
          {groups.length > 0 && <button type="button" onClick={() => void copy()} aria-live="polite"><Copy size={14} aria-hidden="true" /> {copied || 'Copy for email'}</button>}
        </div>
      )}
      {!canLog && !adding && <p className="pb-source">{u ? 'Jobs can be logged for Sail and Surf. Sand is not on the maintenance map yet.' : 'Pick a Sail or Surf room to log a job for it.'}</p>}
      {!groups.length && <Empty>Nothing open on this device.<button type="button" onClick={() => workStore.setSample(true)}>See a sample day</button></Empty>}
      {groups.map((g) => (
        <section key={g.trade} className="work-group">
          <h5>{g.trade}<span>{g.tasks.length}</span></h5>
          <ul>{g.tasks.map((t) => <Job key={t.id} task={t} on={unitForTask(t)?.id === panel.focus.roomId} onGo={(focus) => api.select(panel.id, focus)} />)}</ul>
        </section>
      ))}
    </div>
  );
}

function Job({ task, on, onGo }: { task: MaintenanceTask; on: boolean; onGo: (f: Focus) => void }) {
  const u = unitForTask(task);
  return (
    <li className="job" data-on={on ? '' : undefined}>
      <button type="button" className="job-tick" aria-label={`Mark done: ${task.roomId}, ${task.note || task.category}`} onClick={() => workStore.update((t) => setTaskStatus(t, task.id, 'done'))}><Check size={14} /></button>
      <button type="button" className="job-go" disabled={!u} onClick={() => u && onGo(focusOf(u))}>
        <b>{task.roomId}</b><span>{task.note || task.category}</span><i data-priority={task.priority}>{PRIORITY_LABEL[task.priority]}</i>
      </button>
    </li>
  );
}

function Brief({ panel, api }: BodyProps) {
  const tasks = useWork();
  const open = tasks.filter((t) => t.status !== 'done').sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority]);
  const totals = taskTotals(tasks);
  const now = new Date();
  const hello = now.getHours() < 12 ? 'Good morning.' : now.getHours() < 18 ? 'Good afternoon.' : 'Good evening.';
  const missing = BUILDING_IDS.map((b) => ({ b, n: DIR.units.filter((u) => u.building === b && !u.hasModel).length })).filter((m) => m.n).sort((a, b) => a.n - b.n)[0];
  const firsts = open.slice(0, 3);
  return (
    <div className="pb pb-brief">
      <div className="brief-say">
        <p className="brief-lead">{hello} <em>{open.length ? `${firsts.length === 1 ? 'One thing' : firsts.length === 2 ? 'Two things' : 'Three things'} first.` : 'Nothing is waiting.'}</em></p>
        <p className="brief-more">
          {open.length
            ? `${plural(totals.open + totals.doing, 'job')} open in ${plural(totals.rooms, 'room')}, ${totals.high || 'none'} high priority. Roughly ${estimateCompletion(tasks, 1).label} to clear.`
            : 'No jobs are logged on this device.'}
          {missing && ` ${plural(missing.n, `${BUILDING_NAMES[missing.b as JourneyBuilding]} room`)} still ${missing.n === 1 ? 'needs' : 'need'} a 3D model.`}
        </p>
        <div className="pb-actions">
          {open.length > 0
            ? <button type="button" className="pb-main" onClick={() => api.spawn(panel.id, { kind: 'rounds' })}><Footprints size={14} aria-hidden="true" /> Plan my rounds</button>
            : <button type="button" className="pb-main" onClick={() => workStore.setSample(true)}>See a sample day</button>}
          <button type="button" onClick={() => api.spawn(panel.id, { kind: 'work' })}>{open.length ? 'All open work' : 'Log a job'}</button>
        </div>
      </div>
      {firsts.length > 0 && <ul className="brief-list">{firsts.map((t) => <Job key={t.id} task={t} on={unitForTask(t)?.id === panel.focus.roomId} onGo={(f) => api.select(panel.id, f)} />)}</ul>}
    </div>
  );
}

function Rounds({ panel, api }: BodyProps) {
  const tasks = useWork();
  const { building } = panel.focus;
  const jobs = tasks.filter((t) => t.status !== 'done' && t.building === building);
  // Settled when the walk starts: a job logged on the way must not swap the list.
  const everyRoom = (panel.stops ?? (jobs.length ? 'open' : 'all')) === 'all';
  useEffect(() => { if (!panel.stops) api.patch(panel.id, { stops: jobs.length ? 'open' : 'all' }); }, [api, jobs.length, panel.id, panel.stops]);
  const stops = DIR.units
    .filter((u) => u.building === building && (everyRoom || jobs.some((t) => unitForTask(t)?.id === u.id)))
    .sort((a, b) => b.floor - a.floor || a.number.localeCompare(b.number));
  const ticked = new Set(panel.ticked ?? []);
  const next = stops.find((u) => !ticked.has(u.id));
  const done = stops.filter((u) => ticked.has(u.id)).length;
  const current = stops.find((u) => u.id === panel.focus.roomId && !ticked.has(u.id));
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // Scroll the list only; scrollIntoView would also drag the whole pad.
    const row = list.current?.querySelector<HTMLElement>('[data-on]');
    if (row && list.current) list.current.scrollTop = row.offsetTop - list.current.clientHeight / 3;
  }, [panel.focus.roomId]);
  const step = () => {
    if (!current) { if (next) api.select(panel.id, focusOf(next)); return; }
    const after = stops.slice(stops.indexOf(current) + 1).concat(stops).find((u) => u.id !== current.id && !ticked.has(u.id));
    api.patch(panel.id, { ticked: [...ticked, current.id] });
    if (after) api.select(panel.id, focusOf(after));
  };
  return (
    <div className="pb pb-rounds">
      <div className="pb-row">
        <Segments label="Building" value={building} options={BUILDING_OPTIONS} onChange={(b) => api.select(panel.id, { building: b, floor: DIR.floors[b][0], roomId: null })} />
        {(jobs.length > 0 || !everyRoom) && <Segments<'open' | 'all'> label="Stops" value={everyRoom ? 'all' : 'open'} options={[{ id: 'open', name: 'Open work' }, { id: 'all', name: 'Every room' }]} onChange={(v) => api.patch(panel.id, { stops: v })} />}
      </div>
      <div className="rounds-bar" role="progressbar" aria-label="Stops done" aria-valuemin={0} aria-valuemax={stops.length} aria-valuenow={done}><i style={{ width: `${(stops.length ? done / stops.length : 0) * 100}%` }} /></div>
      {!stops.length && <Empty>No open work in {BUILDING_NAMES[building]}.</Empty>}
      <ol ref={list} hidden={!stops.length}>
        {stops.map((u, i) => (
          <li key={u.id} data-on={u.id === panel.focus.roomId ? '' : undefined} data-done={ticked.has(u.id) ? '' : undefined}>
            {(i === 0 || stops[i - 1].floor !== u.floor) && <h5>Floor {u.floor}</h5>}
            <label><input type="checkbox" checked={ticked.has(u.id)} aria-label={`${u.number} done`} onChange={(e) => (e.target.checked && u === current ? step() : api.patch(panel.id, { ticked: e.target.checked ? [...ticked, u.id] : [...ticked].filter((t) => t !== u.id) }))} /></label>
            <button type="button" onClick={() => api.select(panel.id, focusOf(u))}><b>{u.number}</b><span>{jobs.find((t) => unitForTask(t)?.id === u.id)?.note || u.layoutName}</span></button>
          </li>
        ))}
      </ol>
      <div className="pb-actions">
        <button type="button" className="pb-main" disabled={!next} onClick={step}>{current ? `Done with ${current.number}, next stop` : next ? `${done ? 'Go to' : 'Start at'} ${next.number}` : stops.length ? 'All stops done' : 'No stops'} {next && <ArrowRight size={14} aria-hidden="true" />}</button>
        <span className="pb-count">{done} of {stops.length}</span>
        {done > 0 && <button type="button" onClick={() => api.patch(panel.id, { ticked: [] })}>Clear</button>}
      </div>
    </div>
  );
}

/* ---------- plan, beds, note, ask, web ---------- */
function Plan({ panel, api }: BodyProps) {
  const { building, floor } = panel.focus;
  const tasks = useWork();
  const sheet = TOUR_FLOORS.find((f) => f.building === building && f.level === floor);
  const markers = useMemo(() => {
    const all = roomMarkers(tasks);
    return Object.fromEntries((sheet ? sheet.units : []).flatMap((i) => { const m = all[roomKey(building, floor, i.id)]; return m ? [[i.id, m]] : []; }));
  }, [tasks, sheet, building, floor]);
  return (
    <div className="pb pb-plan">
      <div className="pb-row">
        <Segments label="Building" value={building} options={BUILDING_OPTIONS} onChange={(b) => api.select(panel.id, { building: b, floor: DIR.floors[b][0], roomId: null })} />
        <Segments label="Floor" value={floor} options={DIR.floors[building].map((f) => ({ id: f, name: String(f) }))} onChange={(f) => api.select(panel.id, { building, floor: f, roomId: null })} />
      </div>
      {sheet
        ? <div className="plan-sheet"><FloorMap floor={sheet} selectedId={panel.focus.roomId?.split('-')[1] ?? null} progress={{}} modelDone={(i) => Boolean(DIR.byNumber.get(i.id)?.hasModel)} markers={markers} onSelect={(id) => { const u = DIR.byNumber.get(id); if (u) api.select(panel.id, focusOf(u)); }} /></div>
        : <Empty>There is no architect sheet for Sand on this site.<button type="button" onClick={() => api.spawn(panel.id, { kind: 'units' })}>Show Sand by floor instead</button></Empty>}
    </div>
  );
}

function Beds({ panel, api }: BodyProps) {
  const rows = BUILDING_IDS.map((b) => ({ b, floors: [...DIR.floors[b]].reverse().map((f) => {
    const on = DIR.units.filter((u) => u.building === b && u.floor === f);
    return { f, total: on.reduce((n, u) => n + u.beds, 0), parts: [4, 2, 1].map((n) => ({ n, beds: on.filter((u) => u.beds === n).length * n })).filter((p) => p.beds) };
  }) }));
  const most = Math.max(...rows.flatMap((r) => r.floors.map((f) => f.total)));
  return (
    <div className="pb pb-beds">
      {rows.map(({ b, floors }) => (
        <section key={b}>
          <h5>{BUILDING_NAMES[b]}<span>{floors.reduce((n, f) => n + f.total, 0)} beds</span></h5>
          {floors.map(({ f, total, parts }) => (
            <button key={f} type="button" aria-pressed={panel.focus.building === b && panel.focus.floor === f} aria-label={`${BUILDING_NAMES[b]} floor ${f}: ${total} beds. ${parts.map((p) => `${p.beds} in ${p.n}-bed rooms`).join(', ')}`} onClick={() => api.select(panel.id, { building: b, floor: f, roomId: null })}>
              <small>{f}</small>
              <span className="beds-bar">{parts.map((p) => <i key={p.n} data-tone={`b${p.n}`} style={{ width: `${(p.beds / most) * 100}%` }} />)}</span>
              <b>{total}</b>
            </button>
          ))}
        </section>
      ))}
      <div className="units-key">{[4, 2, 1].map((n) => <span key={n}><i data-tone={`b${n}`} />In {n}-bed rooms</span>)}</div>
    </div>
  );
}

function Furniture({ panel, api }: BodyProps) {
  return <FurnitureBody focus={panel.focus} onFocus={(f) => api.select(panel.id, f)} />;
}

function ContactsPanelBody({ panel, api }: BodyProps) {
  const ops = useOps();
  const [filter, setFilter] = useState('');
  const list = ops.contacts.filter((c) => !filter.trim() || `${c.name} ${c.role} ${c.building}`.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <div className="pb">
      <div className="pb-row">
        <input className="ops-input flex-1 min-w-0" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter contacts" aria-label="Filter contacts" />
      </div>
      <p className="pb-source">Drag a contact onto a Projects panel, or drag this panel onto Projects, to assign.</p>
      <div className="pb-ops-list">
        {list.map((c) => (
          <div
            key={c.id}
            className="pb-ops-row"
            draggable
            data-selected={panel.contactId === c.id ? '' : undefined}
            onClick={() => api.patch(panel.id, { contactId: c.id })}
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-vv-contact', c.id);
              opsStore.setDraggedContact(c.id);
              api.patch(panel.id, { contactId: c.id });
            }}
            onDragEnd={() => opsStore.setDraggedContact(null)}
          >
            <div className="min-w-0">
              <div className="font-semibold truncate">{c.name}</div>
              <div className="text-[12px] text-[#5c5c61]">{c.role}</div>
            </div>
            <select
              className="ops-select min-h-[28px] text-[11.5px] max-w-[116px]"
              value=""
              aria-label={`Assign ${c.name} to project`}
              onChange={(e) => { if (e.target.value) opsStore.update((s) => assignContactToProject(s, e.target.value, c.id)); }}
            >
              <option value="">Assign…</option>
              {ops.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        ))}
        {!list.length && <p className="pb-source">No contacts yet. Add them in Operations → Contacts.</p>}
      </div>
      <a href="#/ops/contacts" target="_top" className="underline text-[13px]">Open full Contacts</a>
    </div>
  );
}

function ProjectsPanelBody() {
  const ops = useOps();
  const [overId, setOverId] = useState<string | null>(null);
  return (
    <div className="pb">
      <p className="pb-source">Drop a contact card or a Contacts panel onto any project to assign them.</p>
      <div className="pb-ops-list">
        {ops.projects.map((p) => (
          <div
            key={p.id}
            className={`pb-ops-drop${overId === p.id ? ' is-over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setOverId(p.id); }}
            onDragLeave={() => setOverId(null)}
            onDrop={(e) => {
              e.preventDefault();
              setOverId(null);
              const cid = e.dataTransfer.getData('application/x-vv-contact') || ops.draggedContactId;
              if (cid) {
                opsStore.update((s) => assignContactToProject(s, p.id, cid));
                opsStore.setDraggedContact(null);
              }
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <strong className="text-[13.5px]">{p.name}</strong>
              <span className="ops-badge">{p.tasks.length} tasks</span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {p.contactIds.map((cid) => {
                const c = ops.contacts.find((x) => x.id === cid);
                return c ? <span key={cid} className="ops-badge is-purple">{c.name}</span> : null;
              })}
              {!p.contactIds.length && <span className="text-[12px] text-[#6e6e73]">No contacts assigned</span>}
            </div>
          </div>
        ))}
        {!ops.projects.length && <p className="pb-source">No projects yet. Open Operations → Projects.</p>}
      </div>
      <a href="#/ops/projects" target="_top" className="underline text-[13px]">Open full Projects</a>
    </div>
  );
}

function ShiftsPanelBody() {
  const ops = useOps();
  const today = ops.shifts.filter((s) => s.dayOffset === 0).sort((a, b) => a.startHour - b.startHour);
  return (
    <div className="pb">
      <div className="pb-ops-list">
        {today.map((s) => (
          <div key={s.id} className="pb-ops-row">
            <div className="min-w-0">
              <div className="font-semibold truncate">{s.personName}</div>
              <div className="text-[12px] text-[#5c5c61]">{s.role} · {formatHour(s.startHour)}–{formatHour(s.endHour)}</div>
            </div>
            <span className={`ops-badge ${s.status === 'active' ? 'is-green' : s.status === 'break' ? 'is-orange' : s.status === 'swapping' ? 'is-purple' : ''}`}>{s.status}</span>
          </div>
        ))}
        {!today.length && <p className="pb-source">No shifts scheduled today.</p>}
      </div>
      <a href="#/ops/shifts" target="_top" className="underline text-[13px]">Open full Shifts schedule</a>
    </div>
  );
}

function CommsPanelBody() {
  const ops = useOps();
  const [channelId, setChannelId] = useState(ops.channels[4]?.id ?? ops.channels[0]?.id ?? 'ch-ra');
  const [text, setText] = useState('');
  const msgs = ops.messages.filter((m) => m.channelId === channelId).slice(-4);
  return (
    <div className="pb">
      <select className="ops-select" value={channelId} onChange={(e) => setChannelId(e.target.value)} aria-label="Chat channel">
        {ops.channels.map((ch) => <option key={ch.id} value={ch.id}>{ch.name}</option>)}
      </select>
      <div className="pb-ops-list">
        {msgs.map((m) => (
          <div key={m.id} className="pb-ops-row" style={{ display: 'block' }}>
            <div className="font-semibold text-[12px]">{m.author} · {m.role}</div>
            <p className="text-[12.5px] leading-snug">{m.body}</p>
          </div>
        ))}
      </div>
      <form className="flex gap-1.5" onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        opsStore.update((s) => sendCommsMessage(s, { channelId, author: 'Maya Lin', role: 'Resident Assistant', body: text.trim() }));
        setText('');
      }}>
        <input className="ops-input flex-1 min-w-0" value={text} onChange={(e) => setText(e.target.value)} placeholder="Quick update…" aria-label="Message" />
        <button type="submit" className="pb-main" disabled={!text.trim()}>Send</button>
      </form>
      <a href="#/ops/comms" target="_top" className="underline text-[13px]">Open full Teamchat & demo</a>
    </div>
  );
}

function InventoryPanelBody() {
  const ops = useOps();
  const low = lowStockItems(ops.inventory);
  return (
    <div className="pb">
      <p className="pb-source">{ops.inventory.length} SKUs tracked · {low.length} below minimum.</p>
      <div className="pb-ops-list">
        {ops.inventory.slice(0, 6).map((it) => (
          <div key={it.sku} className="pb-ops-row">
            <div className="min-w-0">
              <div className="font-semibold truncate">{it.name}</div>
              <div className="text-[12px] text-[#5c5c61]">{it.location} · Bin {it.bin}</div>
            </div>
            <span className={`ops-badge ${it.onHand <= it.minStock ? 'is-red' : 'is-green'} tabular-nums`}>{it.onHand}</span>
          </div>
        ))}
      </div>
      <a href="#/ops/inventory" target="_top" className="underline text-[13px]">Open Inventory & reorder</a>
    </div>
  );
}

function Cameras({ panel, api }: BodyProps) {
  useCameras();
  const all = cameraStore.all();
  const near = cameraFor(all, panel.focus.building, panel.focus.floor);
  const here = all.filter((c) => c.building === panel.focus.building && c.floor === panel.focus.floor);
  const wanted = panel.cams?.flatMap((id) => cameraStore.find(id) ?? []) ?? [];
  const count = (panel.cams?.length ?? 1) > 1 ? 4 : 1;
  // Places not chosen yet show other views of the floor in the selection.
  const spare = [near, ...here, ...all].filter((c, i, list) => list.findIndex((o) => o.id === c.id) === i && !wanted.some((w) => w.id === c.id));
  const shown = [...wanted, ...spare].slice(0, count);
  const set = (list: Camera[]) => api.patch(panel.id, { cams: list.map((c) => c.id) });
  const playing = usePlaying();
  return (
    <div className="pb pb-cams nodrag">
      <div className="pb-cams-head">
        <div className="cam-sizes" role="group" aria-label="Pictures at once">
          {[1, 4].map((n) => <button key={n} type="button" aria-pressed={count === n} aria-label={n === 1 ? 'One picture' : 'Four pictures'} onClick={() => set([...shown, ...spare.filter((s) => !shown.includes(s))].slice(0, n))}>{n}</button>)}
        </div>
        <button type="button" className="cam-button" onClick={() => engine.play(!playing)}>{playing ? 'Pause' : 'Play'}</button>
        {panel.cams && <button type="button" className="cam-button" onClick={() => api.patch(panel.id, { cams: undefined })}>Follow selection</button>}
      </div>
      <div className="pb-cams-grid" data-count={count}>
        {shown.map((c, i) => (
          <div key={i} className="pb-cam">
            <Feed camera={c} plain />
            <select aria-label={`Camera ${i + 1}`} value={c.id} onChange={(e) => { const next = cameraStore.find(e.target.value); if (next) set(shown.map((s, k) => (k === i ? next : s))); }}>
              {all.some((o) => o.mine) && <optgroup label="My cameras">{all.filter((o) => o.mine).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>}
              {(['surf', 'sail', 'sand'] as const).map((b) => <optgroup key={b} label={BUILDING_NAMES[b]}>{all.filter((o) => !o.mine && o.building === b).map((o) => <option key={o.id} value={o.id}>{o.name}{o.guess ? ' (a guess)' : ''}</option>)}</optgroup>)}
            </select>
          </div>
        ))}
      </div>
      <a href="#/cameras" target="_top">Open the camera wall</a>
    </div>
  );
}

const TRY = ['2203', 'Compare 2203 and 1102', 'How many 4-bed rooms on Surf floor 3?', 'Plan my rounds'];
function Ask({ panel, api }: BodyProps) {
  const [text, setText] = useState(panel.text ?? '');
  const send = () => { if (text.trim()) api.ask(panel.id, text); };
  return (
    <form className="pb pb-ask" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <textarea autoFocus aria-label="What do you want to see?" placeholder="What do you want to see?" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
      <div className="ask-try">{TRY.map((t) => <button key={t} type="button" onClick={() => { setText(t); api.ask(panel.id, t); }}>{t}</button>)}</div>
      <button type="submit" className="pb-main" disabled={!text.trim()}>Generate</button>
    </form>
  );
}
function Note({ panel, api }: BodyProps) {
  return <textarea className="pb-note" aria-label="Note" placeholder="Write anything. It stays on this device." value={panel.text ?? ''} maxLength={2000} onChange={(e) => api.patch(panel.id, { text: e.target.value })} />;
}
function Web({ panel, api }: BodyProps) {
  const tabs = panel.tabs ?? [];
  const tab = panel.tab ?? 0;
  return (
    <WebBox
      id={panel.id}
      tabs={tabs}
      tab={tab}
      // A new address in the same tab is a move, so wired panels follow it.
      onTabs={(next, at) => (next.length === tabs.length && at === tab ? api.route(panel.id, next[at]) : api.tabs(panel.id, next, at))}
      onRoute={(hash) => api.route(panel.id, hash)}
    />
  );
}

const BODIES = { web: Web, units: Units, room: Room, sizes: Sizes, compare: Compare, work: Work, rounds: Rounds, brief: Brief, plan: Plan, beds: Beds, furniture: Furniture, contacts: ContactsPanelBody, projects: ProjectsPanelBody, shifts: ShiftsPanelBody, comms: CommsPanelBody, inventory: InventoryPanelBody, cameras: Cameras, note: Note, ask: Ask };
/** Dragging changes only x and y, which the body never reads, so it is not redrawn then. */
export const PanelBody = memo(function PanelBody({ panel, api }: BodyProps) {
  const Body = BODIES[panel.kind];
  return <Body panel={panel} api={api} />;
}, (a, b) => {
  if (a.api !== b.api) return false;
  const { x: _ax, y: _ay, w: _aw, h: _ah, link: _al, ...left } = a.panel;
  const { x: _bx, y: _by, w: _bw, h: _bh, link: _bl, ...right } = b.panel;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]) as Set<keyof typeof left>;
  return [...keys].every((k) => left[k] === right[k]);
});
