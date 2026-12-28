import { useSyncExternalStore } from 'react';
import { makeStore } from '../sun/makeStore.ts';
import { isFixture } from './pieces.ts';
import {
  decodeLayout, encodeLayout, fitLayout, moveOf, recordStep, sameLayout, stepMove, tidyMove, undoStep, withMove,
  type Footprint, type Layout, type Move, type Plan,
} from './layout.ts';

export interface ArrangePiece extends Footprint { label: string; kind: string; /** Part of the kitchen or bathroom: moves only when everything is unlocked. */ builtIn?: true }
export interface ArrangePlan extends Plan { pieces: ArrangePiece[] }
export interface ArrangeState {
  /** Undefined until the scene has read a room. */
  room?: string;
  plan?: ArrangePlan;
  /** Kitchens and bathrooms can be picked up too. Kept from room to room until the page closes. */
  unlocked: boolean;
  /** What to draw now, including a drag that has not ended. */
  layout: Layout;
  past: Layout[];
  selected?: string;
  /** The layout before the drag in progress. */
  before?: Layout;
  /** The layout on screen came from a link and has not been changed or saved here. */
  fromLink: boolean;
  /** The last save did not reach this device's storage; the layout lasts until the page closes. */
  unsaved: boolean;
}

const KEY = 'vv3d-arrange:';
/** `homes` is where each moved piece stood in the model, in cm, so a redrawn model drops only the pieces that changed. */
interface Saved { layout: string; homes: Record<string, [number, number]>; link?: string }
const HOME_SHIFT = 5;

/** The open room's two plans. Once something built in has moved, the room is judged by the second, locked or not. */
export interface Plans { plan: ArrangePlan; openPlan: ArrangePlan }
let plans: Plans | undefined;
const planFor = (from: Plans, unlocked: boolean, layout: Layout) => (unlocked || Object.keys(layout).some(isFixture) ? from.openPlan : from.plan);

/** Layouts that could not be written, so changing rooms does not lose them. */
const held = new Map<string, string>();
/** The link the open room was given. Kept with the save, so a reload shows the visitor's own changes to it. */
let link: string | undefined;

const empty = (): ArrangeState => ({ unlocked: false, room: undefined, plan: undefined, layout: {}, past: [], selected: undefined, before: undefined, fromLink: false, unsaved: false });
export const arrangeStore = makeStore<ArrangeState>(empty());
export const useArrange = () => useSyncExternalStore(arrangeStore.subscribe, arrangeStore.get);

const homeOf = (piece: Footprint): [number, number] => [Math.round(piece.x * 100), Math.round(piece.z * 100)];

function read(room: string, from: Plans, unlocked: boolean): { layout: Layout; link?: string } {
  try {
    let text = held.get(room) ?? null;
    if (text === null) text = localStorage.getItem(KEY + room);
    const saved = JSON.parse(text ?? 'null') as Partial<Saved> | null;
    if (!saved || typeof saved !== 'object') return { layout: {} };
    const homes: Record<string, unknown> = saved.homes && typeof saved.homes === 'object' ? saved.homes : {};
    const wanted = decodeLayout(saved.layout), plan = planFor(from, unlocked, wanted);
    const pieces = plan.pieces.filter((piece) => {
      const was = homes[piece.id];
      return Array.isArray(was) && homeOf(piece).every((n, i) => Math.abs(n - Number(was[i])) <= HOME_SHIFT);
    });
    return { layout: fitLayout(wanted, { ...plan, pieces }), link: typeof saved.link === 'string' ? saved.link : undefined };
  } catch {
    return { layout: {} };
  }
}

function save() {
  const { room, plan, layout } = arrangeStore.get();
  if (!room || !plan) return;
  const homes = Object.fromEntries(plan.pieces.filter((piece) => layout[piece.id]).map((piece) => [piece.id, homeOf(piece)]));
  const text = JSON.stringify({ layout: encodeLayout(layout), homes, link } satisfies Saved);
  try {
    if (Object.keys(layout).length || link) localStorage.setItem(KEY + room, text);
    else localStorage.removeItem(KEY + room);
    held.delete(room);
    arrangeStore.set({ unsaved: false });
  } catch {
    held.set(room, text);
    arrangeStore.set({ unsaved: true });
  }
}

/**
 * Show a room. Safe to call again for the same room: undo steps are kept if its pieces are unchanged.
 * `linked` is the layout in the address, if any. It is shown without replacing what is saved
 * here until something is moved, and undo goes back to the saved layout.
 */
export function openRoom(room: string, from: Plans, linked?: Layout) {
  cancelDrag();
  const now = arrangeStore.get(), { unlocked } = now;
  const plan = planFor(from, unlocked, { ...linked, ...(now.room === room ? now.layout : {}) });
  const fitted = linked && fitLayout(linked, plan);
  const nextLink = fitted && encodeLayout(fitted) || undefined;
  const same = now.room === room && now.plan?.pieces.length === plan.pieces.length
    && now.plan.pieces.every((piece, i) => piece.id === plan.pieces[i].id && String(homeOf(piece)) === String(homeOf(plan.pieces[i])));
  if (same && (!nextLink || nextLink === link)) { plans = from; arrangeStore.set({ plan }); return; }
  plans = from;
  const saved = read(room, from, unlocked);
  const useLink = Boolean(fitted && nextLink && nextLink !== saved.link);
  link = nextLink ?? saved.link;
  const layout = useLink ? fitted! : saved.layout;
  arrangeStore.set({
    ...empty(), room, unlocked, plan: planFor(from, unlocked, layout), layout,
    past: useLink && !sameLayout(fitted!, saved.layout) ? [saved.layout] : [],
    fromLink: useLink,
    unsaved: held.has(room),
  });
}

/** Whether a piece may be picked up now. */
export const isLoose = (piece: ArrangePiece, { unlocked }: Pick<ArrangeState, 'unlocked'>) => unlocked || !piece.builtIn;

export function selectPiece(id?: string) {
  const { plan, unlocked } = arrangeStore.get();
  arrangeStore.set({ selected: plan?.pieces.some((piece) => piece.id === id && isLoose(piece, { unlocked })) ? id : undefined });
}

/** Let kitchens and bathrooms move as well, or hold them where they stand now. Nothing is put back. */
export function setUnlocked(unlocked: boolean) {
  cancelDrag();
  const { layout, selected } = arrangeStore.get();
  arrangeStore.set({ unlocked, plan: plans && planFor(plans, unlocked, layout), selected: !unlocked && selected && isFixture(selected) ? undefined : selected });
}

const replan = (layout: Layout) => (plans ? planFor(plans, arrangeStore.get().unlocked, layout) : arrangeStore.get().plan);

function commit(next: Layout) {
  const { layout, before, past } = arrangeStore.get();
  const history = { past, present: before ?? layout };
  const step = recordStep(history, next);
  arrangeStore.set({ layout: step.present, past: step.past, before: undefined, plan: replan(step.present), ...(step !== history && { fromLink: false }) });
  if (step !== history) save();
}

function moved(id: string, move: Move): Layout | undefined {
  const { plan, layout } = arrangeStore.get();
  const piece = plan?.pieces.find((p) => p.id === id);
  if (!plan || !piece || !isLoose(piece, arrangeStore.get()) || ![move.dx, move.dz, move.turn].every(Number.isFinite)) return undefined;
  return withMove(layout, id, stepMove(plan, piece, moveOf(layout, id), move));
}

/** Follow a finger or mouse. Nothing is saved, and it is no undo step, until `endDrag`. */
export function dragPiece(id: string, move: Move) {
  const { layout, before } = arrangeStore.get();
  const next = moved(id, move);
  if (next) arrangeStore.set({ layout: next, before: before ?? layout, selected: id });
}
/** Keep the drag as one undo step and save it. */
export function endDrag() {
  const { before, layout } = arrangeStore.get();
  if (before) commit(tidyLayout(layout));
}
/** Put the piece back where the drag began. */
export function cancelDrag() {
  const { before } = arrangeStore.get();
  if (before) arrangeStore.set({ layout: before, before: undefined });
}
/** One finished move, for buttons and arrow keys. */
export function placePiece(id: string, move: Move) {
  const next = moved(id, move);
  if (next) commit(tidyLayout(next));
}

export function undoMove() {
  cancelDrag();
  const { past, layout } = arrangeStore.get();
  if (!past.length) return;
  const step = undoStep({ past, present: layout });
  arrangeStore.set({ layout: step.present, past: step.past, fromLink: false, plan: replan(step.present) });
  save();
}
/** Everything back as modelled. Undo brings the layout back. */
export function resetRoom() {
  cancelDrag();
  commit({});
}

function tidyLayout(layout: Layout): Layout {
  let next: Layout = {};
  for (const id of Object.keys(layout)) next = withMove(next, id, tidyMove(moveOf(layout, id)));
  return next;
}
