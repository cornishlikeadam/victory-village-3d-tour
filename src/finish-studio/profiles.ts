// Turns a GLB's material names into the list of surfaces a visitor can restyle.
// Pure module: the JSON is passed in, so node tests and other sites can supply
// their own profile file. The bundled one is loaded in profileRegistry.ts.
import type { AllowedFinishes, LampId, ViewId } from './state.ts';

export type SurfaceKind = 'wall' | 'wood-floor' | 'bath-floor' | 'tile' | 'shower' | 'counter' | 'joinery' | 'glass';
export type Swatch = [hex: string, name: string];
/** real: the model calls this surface tile. preview: it is not tile, so a pattern is opt-in and labelled. */
export type TileMode = 'real' | 'preview';

export interface SlotDefinition {
  id: string;
  label: string;
  surface: SurfaceKind;
  swatches: Swatch[];
  /** "rig": the light rig owns it and the panel shows no control. */
  control?: 'rig';
}

export interface ProfileFamily {
  id: string;
  label: string;
  all: string[];
  none?: string[];
  slots: Record<string, string[]>;
  details?: Record<string, string>;
  /** Slots whose meshes stand in the shower, used to find the bathrooms. Default: shower. */
  showerSlots?: string[];
}

export interface ProfileOverride {
  signature: string;
  rooms: string[];
  reason: string;
  slots?: Record<string, string[]>;
  ignore?: string[];
  details?: Record<string, string>;
}

export interface TileRule { mode: TileMode; scale?: number; real?: string; source?: string }

export interface FinishProfiles {
  version: number;
  slots: SlotDefinition[];
  grouts: Swatch[];
  families: ProfileFamily[];
  overrides: ProfileOverride[];
  /** Keyed by material name ("$comment" is allowed). */
  tile: Record<string, TileRule | string>;
  baseColors: Record<string, { hex: string; source: string }>;
  heuristics: { slot: string | null; match: string; tile?: string }[];
  /** Names that must land in a slot or be deliberately ignored. */
  critical: string;
}

export interface ResolvedSlot extends SlotDefinition {
  /** Material names present in this model, in a stable order. */
  materials: string[];
  /** What the surface is in this model, in plain words. */
  detail: string;
  tile: TileMode | null;
  /** The real material behind a "preview" tile surface. */
  tileReal?: string;
  tileScale: number;
}

export interface ResolvedProfile {
  id: string;
  label: string;
  signature: string;
  slots: ResolvedSlot[];
  showerSlots: string[];
  /** Furniture, metalwork and similar: known, and left alone on purpose. */
  ignored: string[];
  /** Wall, floor, counter or tile names nothing could place. Coverage requires this to be empty. */
  unresolved: string[];
  /** Other names nothing recognised. Harmless, but listed so nothing is hidden. */
  unknown: string[];
}

/** FNV-1a over the sorted unique names: the same material set always gives the same id. */
export function materialSignature(names: Iterable<string>): string {
  let hash = 0x811c9dc5;
  for (const char of [...new Set(names)].sort().join('|')) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** "Mat_Floor_BathTile.001" -> "mat floor bath tile" */
export const readableName = (name: string) =>
  name.replace(/\.\d+$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-.]+/g, ' ').toLowerCase().trim();

export interface MaterialGuess { slot: string | null; tile: TileMode | null }

/** What the name alone suggests; undefined when no rule matches. */
export function guessMaterial(profiles: FinishProfiles, name: string): MaterialGuess | undefined {
  const text = readableName(name);
  for (const rule of profiles.heuristics) {
    if (!new RegExp(rule.match, 'i').test(text)) continue;
    if (rule.slot === 'tile') return { slot: 'tile', tile: 'real' };
    if (rule.slot === 'shower') return { slot: 'shower', tile: 'preview' };
    return { slot: rule.slot, tile: rule.tile && new RegExp(rule.tile, 'i').test(text) ? 'real' : null };
  }
  return undefined;
}

const tileRule = (profiles: FinishProfiles, name: string): TileRule | undefined => {
  const rule = profiles.tile[name];
  return rule && typeof rule === 'object' ? rule : undefined;
};

export function resolveProfile(profiles: FinishProfiles, materialNames: Iterable<string>): ResolvedProfile {
  const names = [...new Set(materialNames)].sort();
  const present = new Set(names);
  const signature = materialSignature(names);
  const override = profiles.overrides.find((o) => o.signature === signature);
  const family = profiles.families.find((f) => f.all.every((n) => present.has(n)) && !(f.none ?? []).some((n) => present.has(n)));
  const slotOf = (map: Record<string, string[]> | undefined, name: string) =>
    map && Object.keys(map).find((id) => map[id].includes(name));
  const critical = new RegExp(profiles.critical, 'i');

  const bySlot = new Map<string, string[]>();
  const tileModes = new Map<string, TileMode>();
  const ignored: string[] = [];
  const unresolved: string[] = [];
  const unknown: string[] = [];
  for (const name of names) {
    const guess = guessMaterial(profiles, name);
    const slot = slotOf(override?.slots, name)
      ?? (override?.ignore?.includes(name) ? null : slotOf(family?.slots, name) ?? guess?.slot);
    if (slot) {
      bySlot.set(slot, [...(bySlot.get(slot) ?? []), name]);
      const mode = tileRule(profiles, name)?.mode ?? guess?.tile;
      if (mode) tileModes.set(name, mode);
    } else if (slot === null) ignored.push(name);
    else (critical.test(readableName(name)) ? unresolved : unknown).push(name);
  }

  const slots: ResolvedSlot[] = [];
  for (const definition of profiles.slots) {
    const materials = bySlot.get(definition.id);
    if (!materials) continue;
    const tiled = materials.filter((n) => tileModes.has(n));
    const rule = tiled.map((n) => tileRule(profiles, n)).find(Boolean);
    slots.push({
      ...definition,
      materials,
      detail: override?.details?.[definition.id] ?? family?.details?.[definition.id] ?? '',
      // One non-tile material makes the whole slot a preview, so the label can never overclaim.
      tile: tiled.length === 0 ? null : tiled.some((n) => tileModes.get(n) === 'preview') ? 'preview' : 'real',
      tileReal: rule?.real,
      tileScale: rule?.scale ?? 1,
    });
  }
  return {
    id: family?.id ?? 'heuristic',
    label: family?.label ?? 'Matched by material name',
    // With no family and no shower material, a tiled wall is the best clue to the bathroom.
    showerSlots: family?.showerSlots ?? [bySlot.has('shower') ? 'shower' : 'tile'],
    signature, slots, ignored, unresolved, unknown,
  };
}

export const panelSlots = (profile: ResolvedProfile) => profile.slots.filter((s) => s.control !== 'rig');

export const allowedFinishes = (profile: ResolvedProfile, lamps: LampId[], views: ViewId[]): AllowedFinishes => ({
  slots: Object.fromEntries(panelSlots(profile).map((s) => [s.id, { tile: s.tile !== null }])),
  lamps,
  views,
});

/** Structural check for a profile file. Returns one sentence per problem. */
export function validateProfiles(profiles: FinishProfiles): string[] {
  const errors: string[] = [];
  const ids = new Set(profiles.slots.map((s) => s.id));
  if (ids.size !== profiles.slots.length) errors.push('Slot ids must be unique.');
  const hex = /^#[0-9a-f]{6}$/;
  for (const slot of profiles.slots) {
    if (['light', 'lamps', 'view'].includes(slot.id)) errors.push(`Slot id "${slot.id}" is reserved for the link format.`);
    for (const [value, name] of slot.swatches) if (!hex.test(value) || !name) errors.push(`${slot.id}: swatch ${value} needs a lower-case #rrggbb value and a name.`);
  }
  for (const [value, name] of profiles.grouts) if (!hex.test(value) || !name) errors.push(`grout ${value} needs a lower-case #rrggbb value and a name.`);
  for (const [name, base] of Object.entries(profiles.baseColors)) if (!hex.test(base.hex) || !base.source) errors.push(`baseColors.${name} needs a colour and the source it came from.`);
  for (const owner of [...profiles.families, ...profiles.overrides]) {
    const label = 'id' in owner ? owner.id : owner.rooms.join(', ');
    const seen = new Map<string, string>();
    for (const [slot, materials] of Object.entries(owner.slots ?? {})) {
      if (!ids.has(slot)) errors.push(`${label}: unknown slot "${slot}".`);
      for (const name of materials) {
        if (seen.has(name)) errors.push(`${label}: ${name} is claimed by both ${seen.get(name)} and ${slot}.`);
        seen.set(name, slot);
      }
    }
    for (const slot of Object.keys(owner.details ?? {})) if (!ids.has(slot)) errors.push(`${label}: detail for unknown slot "${slot}".`);
  }
  for (const rule of profiles.heuristics) if (rule.slot !== null && !ids.has(rule.slot)) errors.push(`heuristic points at unknown slot "${rule.slot}".`);
  return errors;
}
