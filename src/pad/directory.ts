// Hall facts for the pad, joined once: the Suite's unit record (directory.json),
// the room roster and the registered 3D files. Pure: data comes in as arguments.
import type { JourneyBuilding, JourneyRoom } from '../lib/journey.ts';

export interface Space { code: string; label: string; lengthIn: number; widthIn: number }
export interface Layout { building: JourneyBuilding; beds: number; baths: number; spaces: Space[]; measuredIn: string | null }
export interface Piece { id: string; scope: string; category: string; name: string; widthIn: number; depthIn: number; heightIn: number }
export interface DirectoryFile {
  buildings: Record<string, { name: string; address: string; floors: number; style: string }>;
  layouts: Record<string, Layout>;
  rooms: Record<string, string>;
  furniture: Piece[];
}
export interface PackFile { dir: string; dollhouseFile: string; glbFile: string; v: string; estimate?: boolean }
export interface Unit {
  id: string;
  number: string;
  building: JourneyBuilding;
  floor: number;
  beds: number;
  baths: number;
  layoutKey: string;
  layoutName: string;
  layout: Layout;
  hasModel: boolean;
  /** The model was drawn from the plan and is not confirmed on site. */
  estimate: boolean;
  fieldCheck: boolean;
  image: string | null;
}
export interface Directory {
  units: Unit[];
  byId: Map<string, Unit>;
  byNumber: Map<string, Unit>;
  floors: Record<JourneyBuilding, number[]>;
  furniture: Piece[];
}

export const BUILDING_IDS: JourneyBuilding[] = ['sand', 'sail', 'surf'];

export function layoutName(key: string, layout: Layout): string {
  if (/STUDIO/.test(key)) return 'Studio';
  const beds = `${layout.beds}-bed`;
  if (/CORNER/.test(key)) return `${beds} corner apartment`;
  if (/SUITE/.test(key)) return `${beds} suite`;
  return `${beds} apartment`;
}

export function makeDirectory(file: DirectoryFile, roster: JourneyRoom[], packs: Record<string, PackFile>): Directory {
  const units: Unit[] = [];
  for (const room of roster) {
    const key = file.rooms[room.id];
    const layout = file.layouts[key];
    if (!layout) continue;
    const pack = packs[room.roomNumber];
    units.push({
      id: room.id,
      number: room.roomNumber,
      building: room.building,
      floor: room.floor,
      beds: layout.beds,
      baths: layout.baths,
      layoutKey: key,
      layoutName: layoutName(key, layout),
      layout,
      hasModel: Boolean(pack?.glbFile),
      estimate: Boolean(pack?.estimate),
      fieldCheck: room.requiresFieldCheck,
      image: pack?.dollhouseFile ? `${pack.dir}/${pack.dollhouseFile}?${pack.v}` : null,
    });
  }
  const floors = { sand: [], sail: [], surf: [] } as Record<JourneyBuilding, number[]>;
  for (const unit of units) if (!floors[unit.building].includes(unit.floor)) floors[unit.building].push(unit.floor);
  for (const id of BUILDING_IDS) floors[id].sort((a, b) => a - b);
  return {
    units,
    byId: new Map(units.map((u) => [u.id, u])),
    byNumber: new Map(units.map((u) => [u.number, u])),
    floors,
    furniture: file.furniture,
  };
}

/** Inches as a person reads them: 197 → 16′ 5″. */
export function feet(inches: number): string {
  const whole = Math.floor(inches / 12);
  const rest = Math.round((inches - whole * 12) * 2) / 2;
  return rest ? `${whole}′ ${rest}″` : `${whole}′`;
}

/** Does a piece fit flat on the floor, turned only if it must be, and how much is left over? */
export function fitPiece(space: Pick<Space, 'lengthIn' | 'widthIn'>, piece: Pick<Piece, 'widthIn' | 'depthIn'>) {
  const straight = { along: space.lengthIn - piece.widthIn, across: space.widthIn - piece.depthIn, turned: false };
  const turned = { along: space.lengthIn - piece.depthIn, across: space.widthIn - piece.widthIn, turned: true };
  return [straight, turned].find((f) => f.along >= 0 && f.across >= 0) ?? null;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
