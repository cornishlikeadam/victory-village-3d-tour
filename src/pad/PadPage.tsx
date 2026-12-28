// The Full Directory pad: up to nine live panels on one board, wired together.
// Wide screens get the free board; phones get the same panels one at a time.
import { Following } from '../cameras/Follow';
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useGlide } from '../lib/glide';
import { IncidentPad } from './IncidentPad';
import {
  Background, BaseEdge, ConnectionMode, Handle, NodeResizer, Position, ReactFlow, ReactFlowProvider, ViewportPortal, getBezierPath, useReactFlow,
  type Edge, type EdgeProps, type Node, type NodeChange, type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Armchair, BarChart3, BedDouble, CalendarClock, Check, Cctv, Columns2, FolderKanban, Footprints, Globe, LayoutGrid, Link2, Loader2, Map as MapIcon, Maximize, MessageSquare, MessageSquareText,
  MousePointer2, Package, PictureInPicture2, Plus, RotateCcw, Ruler, StickyNote, Sunrise, Undo2, Unplug, Users, Wrench, X, type LucideIcon,
} from 'lucide-react';
import { assignContactToProject, opsStore } from '../ops/store';
import { BUILDING_NAMES } from '../lib/journey';
import { PanelBody, SampleNote, imageOf, type PanelApi } from './bodies';
import { DIR, PAGES, ROOMS } from './data';
import { pageTitle } from './catalog';
import { planRequest, type Plan, type PlanStep } from './planner';
import { popStore } from './pop';
import { Reveal } from './Reveal';
import {
  MAX_PANELS, PANEL_INFO, START_FOCUS, activeHash, addPanel, isClear, isFull, openingSpecs, patchPanel, removePanel, selectFocus, showTab, tidy, unwire, webMoved, wirePanels, wired,
  type Panel, type PanelKind, type PanelSpec, type PadState,
} from './state';
import { padStore, takeArrived, usePad, useSample, workStore } from './store';
import './pad.css';

const ICON: Record<PanelKind, LucideIcon> = {
  web: Globe, units: LayoutGrid, room: BedDouble, sizes: Ruler, compare: Columns2, work: Wrench, rounds: Footprints, brief: Sunrise, plan: MapIcon, beds: BarChart3, furniture: Armchair, contacts: Users, projects: FolderKanban, shifts: CalendarClock, comms: MessageSquare, inventory: Package, cameras: Cctv, note: StickyNote, ask: MessageSquareText,
};
const ADDABLE: PanelKind[] = ['web', 'cameras', 'units', 'room', 'sizes', 'compare', 'rounds', 'work', 'brief', 'plan', 'beds', 'furniture', 'contacts', 'projects', 'shifts', 'comms', 'inventory', 'note', 'ask'];
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise((r) => { window.setTimeout(r, calm() ? 0 : ms); });

export function panelTitle(p: Panel): string {
  const room = p.focus.roomId ? DIR.byId.get(p.focus.roomId)?.number : undefined;
  const pinned = p.pin ? DIR.byId.get(p.pin)?.number : undefined;
  if (p.kind === 'web') return pageTitle(activeHash(p), PAGES, ROOMS);
  if (p.kind === 'units') return `Every room in ${BUILDING_NAMES[p.focus.building]}`;
  if (p.kind === 'room') return room ? `Room ${room}` : 'Room';
  if (p.kind === 'sizes') return room ? `Sizes for ${room}` : 'Sizes';
  if (p.kind === 'compare') return pinned && room && pinned !== room ? `${pinned} beside ${room}` : 'Compare';
  if (p.kind === 'rounds') return `Rounds in ${BUILDING_NAMES[p.focus.building]}`;
  if (p.kind === 'plan') return `${BUILDING_NAMES[p.focus.building]} floor ${p.focus.floor}`;
  return PANEL_INFO[p.kind].title;
}

interface Run { request: string; answer: string; steps: Array<{ label: string; done: boolean }>; busy: boolean; trouble: boolean }
interface Shared {
  api: PanelApi;
  fresh: Record<string, number>;
  settle: (id: string) => void;
  close: (id: string) => void;
  askFrom: (id: string) => void;
  popOut: (p: Panel) => void;
  unlink: (id: string) => void;
  join: (id: string, to: string) => void;
  active: string | null;
  setActive: (id: string) => void;
}
const PadContext = createContext<Shared | null>(null);
const useShared = () => useContext(PadContext) as Shared;

/** Move the keyboard to a panel after the button that was pressed has gone. */
const focusPanel = (id: string) => window.setTimeout(() => document.querySelector<HTMLElement>(`.panel[data-panel="${id}"]`)?.focus({ preventScroll: true }), 60);

/** Joining by menu: the same as dragging a wire, for keyboards and phones. */
function JoinMenu({ panel, title }: { panel: Panel; title: string }) {
  const { join } = useShared();
  // A string, so dragging a panel does not redraw every other one.
  const others = useSyncExternalStore(padStore.subscribe, () => {
    const s = padStore.get();
    const group = wired(s, panel.id);
    return JSON.stringify(s.panels.filter((p) => !group.has(p.id)).map((p) => [p.id, panelTitle(p)]));
  });
  const list = JSON.parse(others) as Array<[string, string]>;
  if (!list.length) return null;
  return (
    <label className="pad-icon join" title="Wire to another panel">
      <Link2 size={15} aria-hidden="true" />
      <select aria-label={`Wire ${title} to another panel`} value="" onChange={(e) => join(panel.id, e.target.value)}>
        <option value="" disabled>Wire to</option>
        {list.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
}

/* ---------- one panel, the same on both screens ---------- */
function PanelCard({ panel, mobile = false, linkedTo }: { panel: Panel; mobile?: boolean; linkedTo?: string }) {
  const s = useShared();
  const Icon = ICON[panel.kind];
  const seed = s.fresh[panel.id];
  const title = panelTitle(panel);
  return (
    <section className="panel nokey" data-panel={panel.id} tabIndex={-1} data-kind={panel.kind} data-active={s.active === panel.id ? '' : undefined} aria-label={title} onPointerDownCapture={() => s.setActive(panel.id)}>
      <header className="panel-head">
        <Icon size={15} aria-hidden="true" />
        <div className="panel-name">
          <h3>{title}</h3>
          {mobile && linkedTo && <span className="panel-linked"><Link2 size={12} aria-hidden="true" /> {linkedTo}</span>}
        </div>
        <span className="panel-tools nodrag">
          {mobile && <button type="button" className="pad-icon" aria-label={`Ask something from ${title}`} onClick={() => s.askFrom(panel.id)}><Plus size={16} /></button>}
          <JoinMenu panel={panel} title={title} />
          {panel.link && <button type="button" className="pad-icon" aria-label={`Unwire ${title} so it keeps its own room`} title="Unwire" onClick={() => s.unlink(panel.id)}><Unplug size={15} /></button>}
          {panel.kind === 'web' && <button type="button" className="pad-icon" aria-label={`Pop ${title} out into the small box`} title="Pop out" onClick={() => s.popOut(panel)}><PictureInPicture2 size={15} /></button>}
          <button type="button" className="pad-icon" aria-label={`Close ${title}`} title="Close" onClick={() => s.close(panel.id)}><X size={16} /></button>
        </span>
      </header>
      <div className="panel-body nodrag nowheel nopan">
        <PanelBody panel={panel} api={s.api} />
        {seed !== undefined && <Reveal key={seed} seed={seed} image={panel.kind === 'room' || panel.kind === 'web' ? imageOf(DIR.byId.get(panel.focus.roomId ?? '')) : null} onDone={() => s.settle(panel.id)} />}
      </div>
    </section>
  );
}

/* ---------- the free board ---------- */
type PanelNode = Node<{ panel: Panel }, 'panel'>;
const SIDES = [[Position.Left, 'l'], [Position.Right, 'r'], [Position.Top, 't'], [Position.Bottom, 'b']] as const;
const BoardPanel = memo(function BoardPanel({ data: { panel }, selected }: NodeProps<PanelNode>) {
  const s = useShared();
  return (
    <>
      <NodeResizer isVisible={selected || s.active === panel.id} minWidth={240} minHeight={170} maxWidth={1600} maxHeight={1200} />
      {SIDES.map(([side, id]) => <Handle key={id} id={id} type="source" position={side} className="port" aria-label={`Wire from ${panelTitle(panel)}`} />)}
      <button type="button" className="port-add nodrag nopan" aria-label={`Add a wired panel to ${panelTitle(panel)}`} title="Add a wired panel" onClick={() => s.askFrom(panel.id)}><Plus size={15} /></button>
      <PanelCard panel={panel} />
    </>
  );
}, (a, b) => a.data.panel === b.data.panel && a.selected === b.selected);

function Wire({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<{ focus: string }>>) {
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  return (
    <g className="wire">
      <path d={path} className="wire-glow" />
      <BaseEdge path={path} />
      {/* A new selection runs down the wire once. */}
      <path key={data?.focus} d={path} pathLength={1} className="wire-run" />
    </g>
  );
}
const NODE_TYPES = { panel: BoardPanel };
const EDGE_TYPES = { wire: Wire };

function sidesFor(a: Panel, b: Panel): [string, string] {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  const apartX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const apartY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  return apartX >= apartY ? (dx > 0 ? ['r', 'l'] : ['l', 'r']) : dy > 0 ? ['b', 't'] : ['t', 'b'];
}

const nodeCache = new WeakMap<Panel, PanelNode>();
function nodeFor(panel: Panel): PanelNode {
  let node = nodeCache.get(panel);
  if (!node) {
    node = { id: panel.id, type: 'panel', position: { x: panel.x, y: panel.y }, width: panel.w, height: panel.h, measured: { width: panel.w, height: panel.h }, dragHandle: '.panel-head', data: { panel }, ariaLabel: `${panelTitle(panel)} panel` };
    nodeCache.set(panel, node);
  }
  return node;
}

interface Cursor { x: number; y: number; label: string }
function Board({ pad, cursor, fitTick, nearTick, focusTick, onNotice }: { pad: PadState; cursor: Cursor | null; fitTick: number; nearTick: number; focusTick: { id: string; n: number } | null; onNotice: (msg: string) => void }) {
  const flow = useReactFlow();
  const wrap = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const { active, setActive } = useShared();
  const near = useRef(active);
  near.current = active;
  const [picked, setPicked] = useState<string | null>(null);
  const nodes = useMemo(() => pad.panels.map((p) => (p.id === picked ? { ...nodeFor(p), selected: true } : nodeFor(p))), [pad.panels, picked]);
  const edges = useMemo<Edge[]>(() => pad.panels.flatMap((p) => {
    const from = pad.panels.find((q) => q.id === p.link);
    if (!from) return [];
    const [sourceHandle, targetHandle] = sidesFor(from, p);
    return [{ id: `${from.id}-${p.id}`, source: from.id, target: p.id, sourceHandle, targetHandle, type: 'wire', focusable: false, selectable: false, data: { focus: `${p.focus.building}${p.focus.floor}${p.focus.roomId}` } }];
  }), [pad.panels]);

  const show = useCallback((boxes: Panel[], ms: number, keep?: Panel) => {
    const el = wrap.current;
    if (!el || !boxes.length) return;
    const x = Math.min(...boxes.map((b) => b.x)); const y = Math.min(...boxes.map((b) => b.y));
    const w = Math.max(...boxes.map((b) => b.x + b.w)) - x; const h = Math.max(...boxes.map((b) => b.y + b.h)) - y;
    // Keep clear of the bar above and the dock below.
    const foot = el.parentElement?.querySelector<HTMLElement>('.pad-foot')?.offsetHeight ?? 90;
    const inset = { x: 34, top: 62, bottom: foot + 22 };
    const room = { w: el.clientWidth - inset.x * 2, h: el.clientHeight - inset.top - inset.bottom };
    const whole = Math.max(0.25, Math.min(1.15, room.w / w, room.h / h));
    // A crowded board would shrink past reading size, so stay close to the newest
    // panel instead and let its neighbours fill the rest. See all shows everything.
    const zoom = keep ? Math.max(whole, 0.62) : whole;
    const place = (from: number, size: number, space: number, mid: number) => {
      const spare = space - size * zoom;
      return spare >= 0 ? spare / 2 - from * zoom : Math.min(-from * zoom, Math.max(spare - from * zoom, space / 2 - mid * zoom));
    };
    void flow.setViewport({
      zoom,
      x: inset.x + place(x, w, room.w, keep ? keep.x + keep.w / 2 : 0),
      y: inset.top + place(y, h, room.h, keep ? keep.y + keep.h / 2 : 0),
    }, { duration: calm() ? 0 : ms });
  }, [flow]);

  const latest = useRef(pad);
  latest.current = pad;
  useEffect(() => {
    // The opening board arrives panel by panel, so frame where it will end up.
    const opening = padStore.isNew() || !latest.current.panels.length ? openingSpecs().reduce((s, o) => addPanel(s, o).state, { panels: [] } as PadState).panels : null;
    show(opening ?? latest.current.panels, fitTick ? 520 : 0);
  }, [fitTick, show]);
  useEffect(() => {
    if (nearTick) show(latest.current.panels, 520, latest.current.panels.find((p) => p.id === near.current));
  }, [nearTick, show]);
  useEffect(() => {
    if (!focusTick) return;
    const one = latest.current.panels.find((p) => p.id === focusTick.id);
    if (one) show([one], 480);
  }, [focusTick, show]);

  const onNodesChange = (changes: NodeChange<PanelNode>[]) => {
    for (const c of changes) if (c.type === 'select') setPicked((now) => (c.selected ? c.id : now === c.id ? null : now));
    padStore.update((s) => changes.reduce((state, c) => {
      if (c.type === 'position' && c.position) return patchPanel(state, c.id, { x: c.position.x, y: c.position.y });
      if (c.type === 'dimensions' && c.resizing && c.dimensions) return patchPanel(state, c.id, { w: c.dimensions.width, h: c.dimensions.height });
      return state;
    }, s));
  };

  return (
    <div className="board" ref={wrap} data-dragging={dragging ? '' : undefined}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodesChange={onNodesChange}
        onConnect={(c) => padStore.update((s) => wirePanels(s, c.source, c.target, ROOMS), true)}
        onConnectStart={() => setDragging(true)}
        onConnectEnd={() => setDragging(false)}
        onMoveStart={(e) => { if (e) setDragging(true); }}
        onMoveEnd={() => setDragging(false)}
        onNodeDragStart={(_, n) => { setDragging(true); setActive(n.id); }}
        onNodeDragStop={(_, n) => {
          setDragging(false);
          const moved = padStore.get().panels.find((p) => p.id === n.id);
          if (!moved || moved.kind !== 'contacts') return;
          const margin = 28;
          const target = padStore.get().panels.find((p) => p.kind === 'projects'
            && moved.x < p.x + p.w + margin && moved.x + moved.w + margin > p.x
            && moved.y < p.y + p.h + margin && moved.y + moved.h + margin > p.y);
          if (!target) return;
          const ops = opsStore.get();
          const contact = ops.contacts.find((c) => c.id === moved.contactId) ?? ops.contacts[0];
          const project = ops.projects[0];
          if (contact && project) {
            opsStore.update((s) => assignContactToProject(s, project.id, contact.id));
            onNotice(`Assigned ${contact.name} to ${project.name}.`);
          }
        }}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={46}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        zoomOnDoubleClick={false}
        panOnScroll
        minZoom={0.25}
        maxZoom={1.8}
        attributionPosition="top-right"
        aria-label="Directory pad"
        ariaLabelConfig={{ 'node.a11yDescription.default': 'Press Enter to pick this panel up, then use the arrow keys to move it. Escape puts it down.', 'node.a11yDescription.keyboardDisabled': 'Press Enter to pick this panel up, then use the arrow keys to move it. Escape puts it down.' }}
      >
        <Background gap={28} size={1.2} color="rgba(0,0,0,.14)" />
        {cursor && (
          <ViewportPortal>
            <div className="agent" style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }} aria-hidden="true"><MousePointer2 size={26} /><span>{cursor.label}</span></div>
          </ViewportPortal>
        )}
      </ReactFlow>
    </div>
  );
}

/* ---------- phones: one panel at a time ---------- */
function Deck({ pad, at, onAt }: { pad: PadState; at: string | null; onAt: (id: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const settled = useRef<string | null>(null);
  useEffect(() => {
    if (!at || at === settled.current) return;
    settled.current = at;
    const card = row.current?.querySelector<HTMLElement>(`[data-card="${at}"]`);
    if (card && row.current) row.current.scrollTo({ left: card.offsetLeft - (row.current.clientWidth - card.offsetWidth) / 2, behavior: calm() ? 'auto' : 'smooth' });
  }, [at, pad.panels.length]);
  const timer = useRef(0);
  const onScroll = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const el = row.current;
      if (!el) return;
      const mid = el.scrollLeft + el.clientWidth / 2;
      const cards = [...el.querySelectorAll<HTMLElement>('[data-card]')];
      const near = cards.sort((a, b) => Math.abs(a.offsetLeft + a.offsetWidth / 2 - mid) - Math.abs(b.offsetLeft + b.offsetWidth / 2 - mid))[0];
      if (near?.dataset.card && near.dataset.card !== at) { settled.current = near.dataset.card; onAt(near.dataset.card); }
    }, 110);
  };
  const index = pad.panels.findIndex((p) => p.id === at);
  return (
    <div className="deck" ref={row} onScroll={onScroll} role="group" aria-label="Panels, swipe between them">
      {pad.panels.map((p, i) => {
        const up = pad.panels.find((q) => q.id === p.link);
        return (
          <div key={p.id} data-card={p.id} className="deck-card" {...(i !== index ? { inert: '' } : {})}>
            {/* Only the card in view and its neighbours are built, so one 3D page runs at a time. */}
            {(p.kind === 'web' ? i === index : Math.abs(i - index) <= 1)
              ? <PanelCard panel={p} mobile linkedTo={up ? panelTitle(up) : undefined} />
              : <section className="panel panel-wait"><header className="panel-head"><h3>{panelTitle(p)}</h3></header></section>}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- the page ---------- */
export function PadPage() {
  const read = () => new URLSearchParams(window.location.hash.split('?')[1]).get('tab') === 'incident';
  const [incident, setIncident] = useState(read);
  const views = useGlide<HTMLElement>();
  useEffect(() => {
    const sync = () => setIncident(read());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  return <>
    <nav ref={views} className="pad-views glide" aria-label="Directory views">
      <a href="#/pad" aria-current={!incident ? 'page' : undefined}>Directory pad</a>
      <a href="#/pad?tab=incident" aria-current={incident ? 'page' : undefined}>Incident wire</a>
    </nav>
    {incident ? <IncidentPad /> : <ReactFlowProvider><Pad /></ReactFlowProvider>}
    <Following onWire={incident} />
  </>;
}

function Pad() {
  const pad = usePad();
  const sample = useSample();
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 759px)').matches);
  const [fresh, setFresh] = useState<Record<string, number>>({});
  const [run, setRun] = useState<Run | null>(null);
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [say, setSay] = useState('');
  const [fitTick, setFitTick] = useState(0);
  const [focusTick, setFocusTick] = useState<{ id: string; n: number } | null>(null);
  const runId = useRef(0);
  const fit = useCallback(() => setFitTick((n) => n + 1), []);
  const [nearTick, setNearTick] = useState(0);
  const follow = useCallback(() => setNearTick((n) => n + 1), []);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 759px)');
    const sync = () => setMobile(mq.matches);
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    document.title = 'Directory pad · Victory Village';
    return () => { document.title = 'Victory Village · 3D Tour'; };
  }, []);
  // A box put here from the pop-out: go to it, whether the pad was open or not.
  useEffect(() => {
    const id = takeArrived();
    if (!id) return;
    setActive(id);
    follow();
    focusPanel(id);
  }, [pad.panels, follow]);
  useEffect(() => { if (!pad.panels.some((p) => p.id === active)) setActive(pad.panels[0]?.id ?? null); }, [pad.panels, active]);
  // Leaving the page stops a run where it is.
  useEffect(() => () => { runId.current += 1; }, []);

  const reveal = useCallback((id: string) => { if (!calm()) setFresh((f) => ({ ...f, [id]: Math.random() * 100 })); }, []);
  const settle = useCallback((id: string) => setFresh((f) => { const { [id]: _done, ...rest } = f; return rest; }), []);
  const full = useCallback(() => setSay(`All ${MAX_PANELS} places are taken. Close a panel to add another.`), []);

  /** Add one panel, or say why not. */
  const spawn = useCallback((spec: PanelSpec, near?: string | null): string | null => {
    let made: string | null = null;
    padStore.update((s) => { const r = addPanel(s, spec, near); made = r.id; return r.state; }, true);
    if (!made) { full(); return null; }
    setSay('');
    reveal(made);
    setActive(made);
    follow();
    if (spec.kind !== 'ask') focusPanel(made);
    return made;
  }, [follow, full, reveal]);

  // The opening board is laid out one panel at a time. Leaving early, or asking
  // for something before it is done, drops in the rest at once.
  const opening = useRef<{ left: PanelSpec[]; timer: number } | null>(null);
  const finishOpening = useCallback(() => {
    const now = opening.current;
    if (!now) return;
    window.clearTimeout(now.timer);
    opening.current = null;
    if (now.left.length) padStore.update((s) => now.left.reduce((state, spec) => addPanel(state, spec).state, s));
    padStore.hold(false);
  }, []);
  const open = useCallback(() => {
    finishOpening();
    const now = { left: openingSpecs(), timer: 0 };
    opening.current = now;
    padStore.hold(true);
    const next = () => {
      const spec = now.left.shift();
      if (!spec) { opening.current = null; padStore.hold(false); setActive('p1'); return; }
      let id: string | null = null;
      padStore.update((s) => { const made = addPanel(s, spec); id = made.id; return made.state; });
      if (id) reveal(id);
      now.timer = window.setTimeout(next, calm() ? 0 : 260);
    };
    next();
  }, [finishOpening, reveal]);
  useEffect(() => {
    const start = window.setTimeout(() => { if (padStore.isNew()) open(); }, 0);
    return () => { window.clearTimeout(start); finishOpening(); };
  }, [open, finishOpening]);

  /** Work through a plan one panel at a time, showing each step as it lands. */
  const perform = useCallback(async (request: string, plan: Plan, from: string | null) => {
    finishOpening();
    const mine = (runId.current += 1);
    const live = () => mine === runId.current;
    setSay('');
    setCursor(null);
    setRun({ request, answer: plan.answer, busy: plan.steps.length > 0, trouble: !plan.understood, steps: plan.steps.map((s) => ({ label: s.label, done: false })) });
    if (!plan.steps.length) return;
    let anchor = from ?? activeRef.current;
    const asking = from ? padStore.get().panels.find((p) => p.id === from && p.kind === 'ask') : undefined;
    const many = (step: PlanStep) => new Set(plan.steps.filter((s) => s.spec.kind === step.spec.kind).map((s) => s.spec.focus?.roomId)).size > 1;
    let missed = 0;
    let first = true;
    for (const [i, step] of plan.steps.entries()) {
      const before = padStore.get();
      const near = before.panels.find((p) => p.id === anchor);
      setCursor({ x: near ? near.x + near.w * 0.6 : 0, y: near ? near.y + near.h * 0.5 : 0, label: step.label });
      await wait(420);
      if (!live()) return;
      let landed: string | null = null;
      const group = anchor ? wired(before, anchor) : new Set<string>();
      const same = asking || many(step) ? undefined : before.panels.find((p) => p.kind === step.spec.kind && p.kind !== 'note' && (anchor ? group.has(p.id) : true));
      if (same) {
        // A panel of this kind is already here: turn it to the new subject.
        landed = same.id;
        padStore.update((s) => {
          let next = step.spec.focus ? selectFocus(s, same.id, step.spec.focus, ROOMS) : s;
          if (step.spec.kind === 'web' && step.spec.tabs) next = webMoved(next, same.id, step.spec.tabs[0], ROOMS);
          if (step.spec.kind === 'units') next = patchPanel(next, same.id, { beds: step.spec.beds });
          // The picture follows the floor that was asked for, not the cameras picked before.
          if (step.spec.kind === 'cameras') next = patchPanel(next, same.id, { cams: step.spec.cams });
          if (step.spec.pin) next = patchPanel(next, same.id, { pin: step.spec.pin });
          return next;
        }, first);
      } else {
        padStore.update((s) => {
          const swap = first && asking;
          const base = swap ? removePanel(s, asking.id) : s;
          const info = PANEL_INFO[step.spec.kind];
          const spot = swap && isClear(base, { x: asking.x, y: asking.y, w: info.w, h: info.h }) ? { x: asking.x, y: asking.y } : {};
          const link = many(step) && i > 0 ? null : swap ? asking.link : anchor;
          const r = addPanel(base, { ...step.spec, ...spot, link }, anchor);
          landed = r.id;
          if (!r.id) return s;
          // A wire means one shared selection, so the rest follow the new subject.
          return link && step.spec.focus ? selectFocus(r.state, r.id, step.spec.focus, ROOMS) : r.state;
        }, first);
      }
      first = false;
      if (!landed) { missed += 1; continue; }
      const id: string = landed;
      reveal(id);
      setActive(id);
      if (from) focusPanel(id);
      anchor = id;
      const box = padStore.get().panels.find((p) => p.id === id);
      if (box) setCursor({ x: box.x + 60, y: box.y + 70, label: step.label });
      follow();
      setRun((r) => r && { ...r, steps: r.steps.map((s, n) => (n === i ? { ...s, done: true } : s)) });
      await wait(520);
      if (!live()) return;
    }
    setCursor(null);
    const noRoom = `The pad holds ${MAX_PANELS} panels and they are all taken. Close one and ask again.`;
    setRun((r) => r && { ...r, busy: false, trouble: missed > 0, answer: !missed ? r.answer : missed === plan.steps.length ? noRoom : `${r.answer} Not everything fit. ${noRoom}` });
    // The answer is shorter than the steps were, so frame the board again above it.
    requestAnimationFrame(follow);
  }, [finishOpening, follow, reveal]);

  const ask = useCallback((request: string, from: string | null) => {
    const at = padStore.get().panels.find((p) => p.id === (from ?? activeRef.current))?.focus ?? START_FOCUS;
    void perform(request.trim(), planRequest(request, at, DIR, { jobs: workStore.get().filter((t) => t.status !== 'done'), sample: workStore.isSample() }), from);
  }, [perform]);

  const api = useMemo<PanelApi>(() => ({
    select: (id, focus) => padStore.update((s) => selectFocus(s, id, focus, ROOMS)),
    patch: (id, patch) => padStore.update((s) => patchPanel(s, id, patch)),
    route: (id, hash) => padStore.update((s) => webMoved(s, id, hash, ROOMS)),
    tabs: (id, tabs, tab) => padStore.update((s) => showTab(s, id, tabs, tab, ROOMS)),
    spawn: (id, spec) => { spawn({ ...spec, link: id }, id); },
    ask: (id, request) => ask(request, id),
  }), [ask, spawn]);

  const shared = useMemo<Shared>(() => ({
    api, fresh, settle, active,
    // Going back to a panel means the last answer has been read.
    setActive: (id) => { setActive(id); setRun((r) => (r?.busy ? r : null)); setSay(''); },
    close: (id) => {
      const list = padStore.get().panels;
      const at = list.findIndex((p) => p.id === id);
      const next = list[at + 1] ?? list[at - 1];
      padStore.update((s) => removePanel(s, id), true);
      if (next) { setActive(next.id); focusPanel(next.id); }
      else document.querySelector<HTMLElement>('[data-add]')?.focus();
    },
    unlink: (id) => { padStore.update((s) => unwire(s, id), true); focusPanel(id); },
    join: (id, to) => { padStore.update((s) => wirePanels(s, to, id, ROOMS), true); focusPanel(id); },
    askFrom: (id) => { spawn({ kind: 'ask', link: id }, id); },
    popOut: (p) => { popStore.set({ open: true, tabs: p.tabs ?? [activeHash(p)], tab: p.tab ?? 0 }); padStore.update((s) => removePanel(s, p.id), true); },
  }), [api, fresh, settle, active, spawn]);

  /** Stop whatever is still being laid out. */
  const stop = () => {
    runId.current += 1;
    if (opening.current) { window.clearTimeout(opening.current.timer); opening.current = null; padStore.hold(false); }
    setRun(null);
    setCursor(null);
  };
  const startOver = () => {
    finishOpening();
    stop();
    padStore.update(() => ({ panels: [] }), true);
    fit();
    open();
  };
  const go = (id: string) => { shared.setActive(id); if (!mobile) setFocusTick((t) => ({ id, n: (t?.n ?? 0) + 1 })); };
  const doneSteps = run?.steps.filter((s) => s.done).length ?? 0;

  return (
    <PadContext.Provider value={shared}>
      <main className="pad" data-busy={run?.busy ? '' : undefined} data-mobile={mobile ? '' : undefined}>
        <div className="pad-bar">
          <h2>Directory pad</h2>
          <span className="pad-count" aria-live="polite">{pad.panels.length} of {MAX_PANELS}</span>
          {sample && <SampleNote />}
          <span className="pad-bar-tools">
            <button type="button" disabled={!padStore.canUndo()} onClick={() => { stop(); padStore.undo(); fit(); }} aria-label="Undo"><Undo2 size={15} /><span>Undo</span></button>
            {!mobile && <button type="button" onClick={() => { padStore.update(tidy, true); fit(); }}><LayoutGrid size={15} aria-hidden="true" /><span>Tidy</span></button>}
            {!mobile && <button type="button" onClick={fit}><Maximize size={15} aria-hidden="true" /><span>See all</span></button>}
            <button type="button" onClick={startOver} aria-label="Start over"><RotateCcw size={15} /><span>Start over</span></button>
            <button type="button" data-pop-open onClick={() => popStore.set({ open: true })} aria-label="Pop out the tower"><PictureInPicture2 size={15} /><span>Pop out tower</span></button>
          </span>
        </div>

        {mobile ? <Deck pad={pad} at={active} onAt={shared.setActive} /> : <Board pad={pad} cursor={cursor} fitTick={fitTick} nearTick={nearTick} focusTick={focusTick} onNotice={setSay} />}
        {!pad.panels.length && !padStore.isNew() && (
          <div className="pad-blank"><p>An empty pad.</p><span>Ask for something below, or add a panel with the plus.</span></div>
        )}

        <div className="pad-foot">
          {run && (
            <div className="run" data-trouble={run.trouble ? '' : undefined}>
              <div className="run-head">
                <p className="run-ask">{run.request}</p>
                <button type="button" className="pad-icon" aria-label="Dismiss" onClick={() => setRun(null)}><X size={15} /></button>
              </div>
              {run.busy && (
                <ol className="run-steps" aria-label={`Progress ${doneSteps} of ${run.steps.length}`}>
                  {run.steps.map((s, i) => <li key={i} data-done={s.done ? '' : undefined}>{s.done ? <Check size={13} aria-hidden="true" /> : i === doneSteps ? <Loader2 size={13} className="pad-spin" aria-hidden="true" /> : <i aria-hidden="true" />}{s.label}</li>)}
                </ol>
              )}
              {!run.busy && <p className="run-answer" role="status">{run.answer}</p>}
            </div>
          )}
          {say && <p className="pad-say" role="status">{say}</p>}
          {adding && <AddMenu onClose={() => setAdding(false)} onAdd={(kind) => { setAdding(false); spawn({ kind, link: kind === 'note' ? null : active }, active); }} full={isFull(pad)} />}
          <div className="dock">
            <div className="dock-panels" role="group" aria-label="Panels on the pad">
              {pad.panels.map((p) => {
                const Icon = ICON[p.kind];
                const pic = p.kind === 'room' ? imageOf(DIR.byId.get(p.focus.roomId ?? '')) : null;
                return <button key={p.id} type="button" aria-label={`Go to ${panelTitle(p)}`} title={panelTitle(p)} aria-current={p.id === active ? 'true' : undefined} onClick={() => go(p.id)}><Icon size={17} aria-hidden="true" />{pic && <span style={{ backgroundImage: `url("${pic}")` }} />}</button>;
              })}
              <button type="button" className="dock-add" aria-label="Add a panel" aria-expanded={adding} data-add onClick={() => setAdding((a) => !a)}><Plus size={18} /></button>
            </div>
            <form className="dock-ask" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; ask(text, null); setText(''); }}>
              <input aria-label="Ask the directory" placeholder={mobile ? 'Ask: 2203, rounds, Surf floor 3' : 'Ask for a room, a floor, sizes, rounds, or two rooms to compare'} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} />
              <button type="submit" disabled={!text.trim() || run?.busy}>Generate</button>
            </form>
          </div>
          <p className="pad-fine">Answers are looked up in the hall records on this site. No outside AI model is connected.</p>
        </div>
      </main>
    </PadContext.Provider>
  );
}

function AddMenu({ onAdd, onClose, full }: { onAdd: (k: PanelKind) => void; onClose: () => void; full: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector('button')?.focus();
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Element) && !(e.target as Element).closest('[data-add]')) onClose(); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [onClose]);
  return (
    <div className="add" ref={box} role="group" aria-label="Add a panel" onKeyDown={(e) => { if (e.key === 'Escape') { onClose(); document.querySelector<HTMLElement>('[data-add]')?.focus(); } }}>
      {full && <p>All {MAX_PANELS} places are taken. Close a panel first.</p>}
      {ADDABLE.map((kind) => {
        const Icon = ICON[kind];
        return <button key={kind} type="button" disabled={full} onClick={() => onAdd(kind)}><Icon size={17} aria-hidden="true" /><span><b>{PANEL_INFO[kind].title}</b><small>{PANEL_INFO[kind].hint}</small></span></button>;
      })}
    </div>
  );
}
