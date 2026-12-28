// The directory pad's state. Pure functions only: the store wraps them.
// A wire joins two panels, and wired panels share one selection, so picking a
// room in any of them moves the rest.
import { readTowerRoute, towerHash, type JourneyBuilding, type JourneyRoom } from '../lib/journey.ts';

export const MAX_PANELS = 9;
export const PAD_STORAGE = 'vv3d-pad-v1';
export const PANEL_KINDS = ['web', 'units', 'room', 'sizes', 'compare', 'work', 'rounds', 'brief', 'plan', 'beds', 'furniture', 'contacts', 'projects', 'shifts', 'comms', 'inventory', 'cameras', 'note', 'ask'] as const;
export type PanelKind = (typeof PANEL_KINDS)[number];

export interface Focus { building: JourneyBuilding; floor: number; roomId: string | null }
export interface Panel {
  id: string;
  kind: PanelKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The panel this one is wired to. */
  link: string | null;
  focus: Focus;
  /** web: the pages open as tabs, and which one shows. */
  tabs?: string[];
  tab?: number;
  /** note text, or the request typed in an ask panel. */
  text?: string;
  /** compare: the room held still while the other side follows the selection. */
  pin?: string;
  /** units: only light up rooms with this many beds. */
  beds?: number;
  /** units: what the colours mean. */
  shade?: 'beds' | 'model' | 'work';
  /** rounds: which stops the walk was started with. */
  stops?: 'open' | 'all';
  /** rounds: stops already ticked. */
  ticked?: string[];
  /** contacts: the focal contact selected for moving/assigning to a project. */
  contactId?: string;
  /** cameras: which views show, one or four. None yet means they follow the selection. */
  cams?: string[];
}
export interface PadState { panels: Panel[] }
export type PanelSpec = Partial<Omit<Panel, 'id' | 'kind'>> & { kind: PanelKind };

export const PANEL_INFO: Record<PanelKind, { title: string; hint: string; w: number; h: number }> = {
  web: { title: 'Browser', hint: 'The tower, or any page of this site', w: 640, h: 520 },
  units: { title: 'Every room', hint: 'One building, floor by floor', w: 830, h: 340 },
  room: { title: 'Room', hint: 'Picture, beds, baths and layout', w: 330, h: 480 },
  sizes: { title: 'Sizes', hint: 'Each space drawn to scale, with furniture', w: 460, h: 480 },
  compare: { title: 'Compare', hint: 'Two rooms side by side', w: 460, h: 430 },
  work: { title: 'Work', hint: 'What needs fixing, by trade', w: 400, h: 440 },
  rounds: { title: 'Rounds', hint: 'A walking list, top floor down', w: 340, h: 460 },
  brief: { title: 'Morning brief', hint: 'What to do first today', w: 640, h: 300 },
  plan: { title: 'Floor plan', hint: 'Sail and Surf floors from the architect sheets', w: 620, h: 500 },
  beds: { title: 'Beds by floor', hint: 'How the 987 beds are spread', w: 460, h: 380 },
  furniture: { title: 'Furniture', hint: 'Beds, desks, chairs and more, by floor', w: 460, h: 420 },
  contacts: { title: 'Contacts', hint: 'Drag onto a Projects panel to assign', w: 360, h: 420 },
  projects: { title: 'Projects', hint: 'Drop contacts here to assign them', w: 410, h: 440 },
  shifts: { title: 'Shifts', hint: 'Today’s RA, OA and Mentor schedule', w: 380, h: 380 },
  comms: { title: 'Teamchat', hint: 'Quick floor & team messages', w: 400, h: 400 },
  inventory: { title: 'Inventory', hint: 'Supply stock & low-stock alerts', w: 400, h: 380 },
  cameras: { title: 'Cameras', hint: 'Simulated views of halls, lobbies and outside', w: 560, h: 480 },
  note: { title: 'Note', hint: 'Your own words, kept on this device', w: 280, h: 220 },
  ask: { title: 'Ask', hint: 'Type what you want to see', w: 340, h: 210 },
};
export const START_FOCUS: Focus = { building: 'sail', floor: 2, roomId: 'sail-2203' };
export const TOWER_HOME = '#/tower/sail';

export const isFull = (state: PadState) => state.panels.length >= MAX_PANELS;
export const sameFocus = (a: Focus, b: Focus) => a.building === b.building && a.floor === b.floor && a.roomId === b.roomId;

/** Every panel reachable over wires, in either direction, the start included. */
export function wired(state: PadState, id: string): Set<string> {
  const seen = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const next = queue.pop() as string;
    if (seen.has(next)) continue;
    seen.add(next);
    for (const p of state.panels) {
      if (p.id === next && p.link) queue.push(p.link);
      if (p.link === next) queue.push(p.id);
    }
  }
  return seen;
}

export const activeHash = (p: Panel) => p.tabs?.[p.tab ?? 0] ?? TOWER_HOME;

/** What a page of the tower is looking at, or null for pages without a selection. */
export function focusFromHash(hash: string, rooms: JourneyRoom[], previous: Focus): Focus | null {
  const route = readTowerRoute(hash, rooms);
  if (!route) return null;
  const { building, floor, roomId } = route;
  // The outside view names no floor, so it only changes the building.
  if (route.view === 'building' && building === previous.building) return previous;
  if (!roomId && building === previous.building && floor === previous.floor) return previous;
  return { building, floor, roomId: roomId ?? null };
}

export const hashForFocus = (focus: Focus) => towerHash({ building: focus.building, floor: focus.floor, view: focus.roomId ? 'hall' : 'floor', roomId: focus.roomId ?? undefined });

function followFocus(panel: Panel, focus: Focus, rooms: JourneyRoom[]): Panel {
  if (panel.kind !== 'web') return sameFocus(panel.focus, focus) ? panel : { ...panel, focus };
  const tabs = panel.tabs ?? [activeHash(panel)];
  // Only a tower page moves with the selection. When another page is in front,
  // the first tower tab behind it moves, so it is right when it comes back.
  const front = panel.tab ?? 0;
  const at = readTowerRoute(tabs[front], rooms) ? front : tabs.findIndex((t) => readTowerRoute(t, rooms));
  const route = at < 0 ? null : readTowerRoute(tabs[at], rooms);
  const there = !route || (route.building === focus.building && route.floor === focus.floor && (route.roomId ?? null) === focus.roomId);
  if (there) return sameFocus(panel.focus, focus) ? panel : { ...panel, focus };
  return { ...panel, focus, tabs: tabs.map((t, i) => (i === at ? hashForFocus(focus) : t)) };
}

/** Select something in one panel; everything wired to it follows. */
export function selectFocus(state: PadState, id: string, focus: Focus, rooms: JourneyRoom[]): PadState {
  const group = wired(state, id);
  return { panels: state.panels.map((p) => (group.has(p.id) ? followFocus(p, focus, rooms) : p)) };
}

/** A browser box reported the page it is on. Its own tab is left alone. */
export function webMoved(state: PadState, id: string, hash: string, rooms: JourneyRoom[]): PadState {
  const panel = state.panels.find((p) => p.id === id);
  if (!panel || activeHash(panel) === hash) return state;
  const tabs = [...(panel.tabs ?? [hash])];
  tabs[panel.tab ?? 0] = hash;
  const focus = focusFromHash(hash, rooms, panel.focus) ?? panel.focus;
  const moved = { panels: state.panels.map((p) => (p.id === id ? { ...p, tabs, focus } : p)) };
  if (sameFocus(focus, panel.focus)) return moved;
  const group = wired(state, id);
  return { panels: moved.panels.map((p) => (p.id !== id && group.has(p.id) ? followFocus(p, focus, rooms) : p)) };
}

/** Bring another tab to the front, or open or close one. Wired panels follow what it shows. */
export function showTab(state: PadState, id: string, tabs: string[], tab: number, rooms: JourneyRoom[]): PadState {
  const panel = state.panels.find((p) => p.id === id);
  if (!panel) return state;
  const focus = focusFromHash(tabs[tab] ?? TOWER_HOME, rooms, panel.focus) ?? panel.focus;
  const next = patchPanel(state, id, { tabs, tab, focus });
  if (sameFocus(focus, panel.focus)) return next;
  const group = wired(state, id);
  return { panels: next.panels.map((p) => (p.id !== id && group.has(p.id) ? followFocus(p, focus, rooms) : p)) };
}

/** Undo puts panels, places and wires back, but never throws away words or ticks. */
export function restore(earlier: PadState, now: PadState): PadState {
  return { panels: earlier.panels.map((p) => {
    const live = now.panels.find((q) => q.id === p.id && q.kind === p.kind);
    return live ? { ...p, text: live.text, ticked: live.ticked, stops: live.stops } : p;
  }) };
}

const GAP = 40;
const hits = (a: { x: number; y: number; w: number; h: number }, b: Panel) =>
  a.x < b.x + b.w + GAP / 2 && a.x + a.w + GAP / 2 > b.x && a.y < b.y + b.h + GAP / 2 && a.y + a.h + GAP / 2 > b.y;

/** The free spot closest to a panel: beside it first, then around the rest. */
export function freeSpot(state: PadState, w: number, h: number, nearId?: string | null): { x: number; y: number } {
  if (!state.panels.length) return { x: 0, y: 0 };
  const near = state.panels.find((p) => p.id === nearId) ?? state.panels[state.panels.length - 1];
  const spots: Array<{ x: number; y: number }> = [];
  for (const p of state.panels) {
    spots.push({ x: p.x + p.w + GAP, y: p.y }, { x: p.x, y: p.y + p.h + GAP }, { x: p.x - w - GAP, y: p.y }, { x: p.x, y: p.y - h - GAP });
  }
  const cx = near.x + near.w / 2;
  const cy = near.y + near.h / 2;
  // Screens are wide, so going down costs more than going across.
  // The board is shown whole, so a spot that stretches it shrinks every panel.
  const span = (boxes: Array<{ x: number; y: number; w: number; h: number }>) => Math.max(
    (Math.max(...boxes.map((b) => b.x + b.w)) - Math.min(...boxes.map((b) => b.x))) / 1.9,
    Math.max(...boxes.map((b) => b.y + b.h)) - Math.min(...boxes.map((b) => b.y)),
  );
  const cost = (s: { x: number; y: number }) => 3 * span([...state.panels, { ...s, w, h }]) + Math.abs(s.x + w / 2 - cx) + 1.35 * Math.abs(s.y + h / 2 - cy) + (s.x + w / 2 < cx ? 60 : 0);
  const free = spots.filter((s) => !state.panels.some((p) => hits({ ...s, w, h }, p))).sort((a, b) => cost(a) - cost(b));
  return free[0] ?? { x: Math.max(...state.panels.map((p) => p.x + p.w)) + GAP, y: near.y };
}

export function newPanelId(state: PadState): string {
  let n = state.panels.length + 1;
  while (state.panels.some((p) => p.id === `p${n}`)) n += 1;
  return `p${n}`;
}

/** Add a panel. Returns the same state, and no id, when all nine places are taken. */
export function addPanel(state: PadState, spec: PanelSpec, nearId?: string | null): { state: PadState; id: string | null } {
  if (isFull(state)) return { state, id: null };
  const info = PANEL_INFO[spec.kind];
  const w = spec.w ?? info.w;
  const h = spec.h ?? info.h;
  const link = spec.link && state.panels.some((p) => p.id === spec.link) ? spec.link : null;
  const spot = spec.x !== undefined && spec.y !== undefined ? { x: spec.x, y: spec.y } : freeSpot(state, w, h, nearId ?? link);
  const from = state.panels.find((p) => p.id === (link ?? nearId));
  const focus = spec.focus ?? from?.focus ?? START_FOCUS;
  const id = newPanelId(state);
  const panel: Panel = { ...spec, id, w, h, ...spot, link, focus };
  if (spec.kind === 'web') { panel.tabs = spec.tabs?.length ? spec.tabs : [hashForFocus(focus)]; panel.tab = spec.tab ?? 0; }
  return { state: { panels: [...state.panels, panel] }, id };
}

export function patchPanel(state: PadState, id: string, patch: Partial<Panel>): PadState {
  return { panels: state.panels.map((p) => (p.id === id ? { ...p, ...patch, id: p.id } : p)) };
}

/** Close a panel. Panels wired to it are wired on to whatever it hung from. */
export function removePanel(state: PadState, id: string): PadState {
  const gone = state.panels.find((p) => p.id === id);
  if (!gone) return state;
  const heir = gone.link ?? state.panels.find((p) => p.link === id)?.id ?? null;
  return {
    panels: state.panels.filter((p) => p.id !== id).map((p) => (p.link === id ? { ...p, link: p.id === heir ? null : heir } : p)),
  };
}

/** Wire one panel to another. Refused when they are already joined. */
export function wirePanels(state: PadState, from: string, to: string, rooms: JourneyRoom[]): PadState {
  const source = state.panels.find((p) => p.id === from);
  const target = state.panels.find((p) => p.id === to);
  if (!source || !target || wired(state, from).has(to)) return state;
  // Each panel hangs from one other, so turn the target's own chain round first.
  const flip = new Map<string, string | null>();
  let child = target;
  let parent: string | null = from;
  while (true) {
    flip.set(child.id, parent);
    const above = state.panels.find((p) => p.id === child.link);
    if (!above) break;
    parent = child.id;
    child = above;
  }
  const next = { panels: state.panels.map((p) => (flip.has(p.id) ? { ...p, link: flip.get(p.id) ?? null } : p)) };
  return selectFocus(next, from, source.focus, rooms);
}
export const unwire = (state: PadState, id: string): PadState => patchPanel(state, id, { link: null });

/** The board a first visit opens on. Listed in the order the panels arrive. */
export function openingSpecs(): PanelSpec[] {
  return [
    { kind: 'web', x: 0, y: 0, w: 640, h: 540, tabs: [TOWER_HOME, '#/map'], tab: 0, focus: START_FOCUS },
    { kind: 'units', x: 700, y: 0, w: 850, h: 350, link: 'p1', focus: START_FOCUS },
    { kind: 'room', x: 700, y: 400, w: 330, h: 490, link: 'p2', focus: START_FOCUS },
    { kind: 'sizes', x: 1090, y: 400, w: 460, h: 490, link: 'p3', focus: START_FOCUS },
    { kind: 'brief', x: 0, y: 590, w: 640, h: 300, link: 'p1', focus: START_FOCUS },
  ];
}

/** Line the panels up in rows, at whichever row width shows them largest. */
export function tidy(state: PadState): PadState {
  const lay = (maxW: number) => {
    let x = 0; let y = 0; let row = 0; let wide = 0;
    const panels = state.panels.map((p) => {
      if (x > 0 && x + p.w > maxW) { x = 0; y += row + GAP; row = 0; }
      const placed = { ...p, x, y };
      x += p.w + GAP;
      wide = Math.max(wide, x - GAP);
      row = Math.max(row, p.h);
      return placed;
    });
    return { panels, size: Math.max(wide / 1.9, y + row) };
  };
  const tries = [1000, 1300, 1600, 1900, 2200, 2500, 2900].map(lay);
  return { panels: tries.reduce((best, t) => (t.size < best.size ? t : best)).panels };
}

const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
export const isSiteHash = (v: unknown): v is string => typeof v === 'string' && /^#\/[\w/?=&.,%~-]{0,300}$/.test(v) && !/^#\/pad\b/.test(v);

/** Saved boards are read defensively: anything that does not check out is dropped. */
export function readPad(raw: unknown, rooms: JourneyRoom[]): PadState | null {
  const list = (raw as { panels?: unknown } | null)?.panels;
  if (!Array.isArray(list)) return null;
  const known = new Set(rooms.map((r) => r.id));
  const panels: Panel[] = [];
  for (const item of list) {
    if (panels.length >= MAX_PANELS) break;
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (typeof p.id !== 'string' || !/^p\d+$/.test(p.id) || panels.some((q) => q.id === p.id)) continue;
    if (!PANEL_KINDS.includes(p.kind as PanelKind)) continue;
    const kind = p.kind as PanelKind;
    const f = (p.focus ?? {}) as Record<string, unknown>;
    const room = typeof f.roomId === 'string' ? rooms.find((r) => r.id === f.roomId) : undefined;
    const focus: Focus = room
      ? { building: room.building, floor: room.floor, roomId: room.id }
      : rooms.some((r) => r.building === f.building && r.floor === f.floor)
        ? { building: f.building as JourneyBuilding, floor: f.floor as number, roomId: null }
        : START_FOCUS;
    const panel: Panel = {
      id: p.id,
      kind,
      x: num(p.x, -20000, 20000, 0),
      y: num(p.y, -20000, 20000, 0),
      w: num(p.w, 220, 1600, PANEL_INFO[kind].w),
      h: num(p.h, 160, 1200, PANEL_INFO[kind].h),
      link: typeof p.link === 'string' ? p.link : null,
      focus,
    };
    if (kind === 'web') {
      const tabs = Array.isArray(p.tabs) ? p.tabs.filter(isSiteHash).slice(0, 6) : [];
      panel.tabs = tabs.length ? tabs : [hashForFocus(focus)];
      panel.tab = Math.floor(num(p.tab, 0, panel.tabs.length - 1, 0));
    }
    if (typeof p.text === 'string') panel.text = p.text.slice(0, 2000);
    if (typeof p.pin === 'string' && known.has(p.pin)) panel.pin = p.pin;
    if (typeof p.beds === 'number' && [1, 2, 4].includes(p.beds)) panel.beds = p.beds;
    if (p.shade === 'model' || p.shade === 'work') panel.shade = p.shade;
    if (p.stops === 'open' || p.stops === 'all') panel.stops = p.stops;
    if (typeof p.contactId === 'string' && p.contactId.length <= 80) panel.contactId = p.contactId;
    if (kind === 'cameras' && Array.isArray(p.cams)) {
      const cams = p.cams.filter((id): id is string => typeof id === 'string' && /^[a-z0-9-]{3,60}$/.test(id)).slice(0, 4);
      if (cams.length) panel.cams = cams;
    }
    if (Array.isArray(p.ticked)) panel.ticked = p.ticked.filter((id): id is string => typeof id === 'string' && known.has(id));
    panels.push(panel);
  }
  // A wire must lead to a panel that is still here, and never back round to itself.
  for (const p of panels) {
    const seen = new Set([p.id]);
    let at: string | null = p.link;
    while (at) {
      const up: Panel | undefined = panels.find((q) => q.id === at);
      if (!up || seen.has(at)) { p.link = null; break; }
      seen.add(at);
      at = up.link;
    }
  }
  return { panels };
}

/** True when a rectangle would not touch any panel except the one named. */
export const isClear = (state: PadState, box: { x: number; y: number; w: number; h: number }, except?: string) => !state.panels.some((p) => p.id !== except && hits(box, p));
