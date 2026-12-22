// Finish state: what a visitor has chosen, and how it travels in a link.
// Pure module (no three.js, no DOM, no JSON import) so node tests and any host
// app can use it directly.
//
// An empty state means "as modelled". Every slot entry is an override, so a
// shared link only carries what was actually changed.

export type FinishLevel = 'matte' | 'satin' | 'gloss';
export type TilePattern = 'square' | 'subway' | 'vertical' | 'hex' | 'herringbone';
export type LightRigId = 'morning' | 'noon' | 'cloudy' | 'sunset' | 'dusk' | 'night';
export type LampId = 'vanity' | 'bath' | 'main';
export type ViewId = 'room' | 'bath' | 'kitchen';

export interface SlotStyle {
  /** Six-digit colour with a leading #. Absent = the modelled colour. */
  hex?: string;
  finish?: FinishLevel;
  /** Tile layout. Absent = no tile map on this surface. */
  pattern?: TilePattern;
  /** Grout colour, only meaningful with a pattern. */
  grout?: string;
}

export interface FinishState {
  slots: Record<string, SlotStyle>;
  light: LightRigId;
  lamps: LampId[];
  view: ViewId;
}

export const FINISH_LEVELS: FinishLevel[] = ['matte', 'satin', 'gloss'];
export const TILE_PATTERN_IDS: TilePattern[] = ['square', 'subway', 'vertical', 'hex', 'herringbone'];
export const LIGHT_RIG_IDS: LightRigId[] = ['morning', 'noon', 'cloudy', 'sunset', 'dusk', 'night'];
export const LAMP_IDS: LampId[] = ['vanity', 'bath', 'main'];
export const VIEW_IDS: ViewId[] = ['room', 'bath', 'kitchen'];
export const DEFAULT_LIGHT: LightRigId = 'noon';
export const DEFAULT_GROUT = '#cfc8bb';

const RESERVED = new Set(['light', 'lamps', 'view']);
const SLOT_ID = /^[a-z][a-z0-9-]{0,31}$/;
const HEX6 = /^[0-9a-f]{6}$/;

const includes = <T extends string>(list: readonly T[], value: string): value is T => (list as readonly string[]).includes(value);

export function initialFinishState(): FinishState {
  return { slots: {}, light: DEFAULT_LIGHT, lamps: [], view: 'room' };
}

/** Lower-case #rrggbb, or undefined for anything else. */
export function cleanHex(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const raw = value.trim().toLowerCase().replace(/^#/, '');
  return HEX6.test(raw) ? `#${raw}` : undefined;
}

const isEmptyStyle = (style: SlotStyle) => !style.hex && !style.finish && !style.pattern && !style.grout;

/** Merge a patch into one slot. A key set to undefined goes back to "as modelled". */
export function setSlotStyle(state: FinishState, slotId: string, patch: Partial<SlotStyle>): FinishState {
  const next: SlotStyle = { ...state.slots[slotId], ...patch };
  // Grout has nothing to sit between without a pattern.
  if (!next.pattern) delete next.grout;
  for (const key of Object.keys(next) as (keyof SlotStyle)[]) if (next[key] === undefined) delete next[key];
  const slots = { ...state.slots };
  if (isEmptyStyle(next)) delete slots[slotId];
  else slots[slotId] = next;
  return { ...state, slots };
}

export const hasFinishChanges = (state: FinishState) => Object.keys(state.slots).length > 0;

/** The same light, lamps and camera with every surface back to "as modelled". */
export const originalFinishes = (state: FinishState): FinishState => ({ ...state, slots: {} });

export const toggleLamp = (state: FinishState, lamp: LampId): FinishState => ({
  ...state,
  lamps: LAMP_IDS.filter((id) => (id === lamp ? !state.lamps.includes(id) : state.lamps.includes(id))),
});

export interface AllowedFinishes {
  /** slot id -> whether that slot may carry a tile pattern. */
  slots: Record<string, { tile: boolean }>;
  lamps: LampId[];
  views: ViewId[];
}

/** Drop anything this room cannot show (a link made for a different room, or a hand-edited one). */
export function fitFinishState(state: FinishState, allowed: AllowedFinishes): FinishState {
  let next: FinishState = {
    slots: {},
    light: state.light,
    lamps: state.lamps.filter((id) => allowed.lamps.includes(id)),
    view: allowed.views.includes(state.view) ? state.view : 'room',
  };
  for (const [id, style] of Object.entries(state.slots)) {
    const slot = allowed.slots[id];
    if (!slot) continue;
    next = setSlotStyle(next, id, slot.tile ? style : { hex: style.hex, finish: style.finish });
  }
  return next;
}

/**
 * Readable query string, e.g.
 *   light=sunset&lamps=vanity.main&view=bath&walls=b7c0ad.matte&tile=bcd2d8.gloss.hex.g-5d5a55
 * An untouched state encodes to an empty string.
 */
export function encodeFinishState(state: FinishState): string {
  const parts: string[] = [];
  if (state.light !== DEFAULT_LIGHT) parts.push(`light=${state.light}`);
  if (state.lamps.length) parts.push(`lamps=${state.lamps.join('.')}`);
  if (state.view !== 'room') parts.push(`view=${state.view}`);
  for (const id of Object.keys(state.slots).sort()) {
    const style = state.slots[id];
    const tokens = [style.hex?.slice(1), style.finish, style.pattern, style.grout ? `g-${style.grout.slice(1)}` : undefined].filter(Boolean);
    if (tokens.length) parts.push(`${id}=${tokens.join('.')}`);
  }
  return parts.join('&');
}

/** Strict decoder: unknown keys and malformed values are ignored, never thrown. */
export function decodeFinishState(query: string): FinishState {
  let state = initialFinishState();
  for (const part of query.replace(/^\?/, '').split('&')) {
    const eq = part.indexOf('=');
    if (eq < 1) continue;
    const key = part.slice(0, eq);
    const tokens = part.slice(eq + 1).toLowerCase().split('.').filter(Boolean);
    if (key === 'light') { if (includes(LIGHT_RIG_IDS, tokens[0] ?? '')) state.light = tokens[0] as LightRigId; continue; }
    if (key === 'lamps') { state.lamps = LAMP_IDS.filter((id) => tokens.includes(id)); continue; }
    if (key === 'view') { if (includes(VIEW_IDS, tokens[0] ?? '')) state.view = tokens[0] as ViewId; continue; }
    if (RESERVED.has(key) || !SLOT_ID.test(key)) continue;
    const style: SlotStyle = {};
    for (const token of tokens) {
      if (HEX6.test(token)) style.hex = `#${token}`;
      else if (includes(FINISH_LEVELS, token)) style.finish = token;
      else if (includes(TILE_PATTERN_IDS, token)) style.pattern = token;
      else if (token.startsWith('g-') && HEX6.test(token.slice(2))) style.grout = `#${token.slice(2)}`;
    }
    state = setSlotStyle(state, key, style);
  }
  return state;
}

/** Split `#/route?query` so a host router can keep its own path untouched. */
export function splitHash(hash: string): { path: string; query: string } {
  const at = hash.indexOf('?');
  return at < 0 ? { path: hash, query: '' } : { path: hash.slice(0, at), query: hash.slice(at + 1) };
}

export function hashWithFinish(hash: string, state: FinishState): string {
  const query = encodeFinishState(state);
  const { path } = splitHash(hash);
  return query ? `${path}?${query}` : path;
}
