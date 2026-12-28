// Where every room stands inside the see-through building.
//
// Sail and Surf come from the 2019 architect sheets: room tag positions are in
// src/data/tour3dPlan.ts, and the hall lines, room fronts and floor outlines
// below were read off sheets A02-01 to A02-05 at the same scale (feet, from the
// level 3 origin). Sand has no architect sheet, so its U comes from the map outline
// and aerial photo, and its rooms are set out around it by number (see SAND below).
//
// Pure module: no three.js and no DOM, so node tests can check it.
// World axes are metres: +x is plan right, +z is plan down, y is up.
import { TOUR_FLOORS, type TourItem } from '../data/tour3dPlan.ts';
import { planCommons, rect, sandCommons, type FloorCommons } from './commons.ts';
import type { JourneyBuilding, JourneyRoom } from '../lib/journey.ts';

export type Side = '+x' | '-x' | '+z' | '-z';
export type Point = [number, number];

export interface TowerModelPart { vertices: number; indices: number; v: number[]; i: number[] }
export interface TowerModelType {
  building: string;
  rooms: string[];
  min: number[];
  max: number[];
  door: number[] | null;
  /** Built from the plan only, not from a scan or tape. */
  estimate?: boolean;
  /** Drawn from another type's mesh, flipped left to right. */
  mirrored?: boolean;
  solid: TowerModelPart;
  walls: TowerModelPart;
}
export interface TowerManifest { files: Record<string, { path: string; bytes: number; v: string }>; types: Record<string, TowerModelType> }

/**
 * model:   this room's own GLB, baked small.
 * estimate: drawn from the architect plan and nobody has checked it on site yet. Shown in red.
 * typical: no model of this room, but the plans give it the same 4-bed drawing
 *          (A04-13) as a modelled Sail room, so that one is shown as a pale stand-in.
 * empty:   nothing on file; drawn as an empty glass box.
 */
export type RoomSource = 'model' | 'estimate' | 'typical' | 'empty';

export interface PlacedRoom {
  id: string;
  number: string;
  source: RoomSource;
  /** Key into the model manifest; absent for empty rooms. */
  type?: string;
  /** Middle of the room's footprint. */
  x: number;
  z: number;
  /** Rotation of the model about y, and where its own origin lands. */
  yaw: number;
  originX: number;
  originZ: number;
  /** Footprint along world x and z. */
  width: number;
  depth: number;
  /** Direction from the room to its hall. */
  front: Point;
  /** Middle of the doorway, on the hall side of the room. */
  door: Point;
}

export interface Station {
  roomId: string;
  /** Distance along the walk, metres. */
  s: number;
  /** Which way a visitor is walking when they reach this door, and which side the room is on. */
  heading: number;
  side: 1 | -1;
}

/** Rooms and halls, plus the shared places and where a visitor can walk (FloorCommons). */
export interface FloorLayout extends FloorCommons {
  level: number;
  rooms: PlacedRoom[];
  /** Outer edge and any courtyard. */
  outline: Point[];
  holes: Point[][];
  /** Hall centre lines, for the floor finish, ribs and lights. */
  halls: [Point, Point][];
  /** The route past every door in number order. */
  walk: Point[];
  stations: Station[];
}

export interface BuildingLayout {
  building: JourneyBuilding;
  /** false for Sand: its shape is from the map, and its room positions are worked out, not read off a sheet. */
  fromPlan: boolean;
  hallWidth: number;
  /** Lift position, when the plans show one. */
  lift?: Point;
  /** The parking deck inside Sail's U, floor by floor. */
  garage?: Point[];
  floors: FloorLayout[];
  /** Where the outside view starts, in radians, when the usual angle would hide the building's shape. */
  outside?: { azimuth: number; elevation: number; back: number };
  /** Half the overall size, for framing. */
  halfWidth: number;
  halfDepth: number;
}

const FT = 0.3048;
const UNIT: Record<Side, Point> = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };

/* ---------- read off the sheets, in feet from the level 3 origin ---------- */

/** Room front (toward the hall) and distance from its number tag to that front wall, by the last two digits. */
type Front = [Side, number];
const SAIL_FRONTS: Record<string, Front> = {
  '01': ['+x', 11.4], '02': ['+x', 11.4], '03': ['+x', 11.4], '04': ['-z', 12.5],
  '05': ['+z', 13], '06': ['+z', 13], '07': ['+z', 13], '08': ['+z', 13], '09': ['+z', 13], '10': ['+z', 13], '11': ['+z', 13],
  '12': ['-x', 11.9], '13': ['-x', 11.9], '14': ['-x', 11.9], '15': ['-x', 11.9],
};
const SURF_FRONTS: Record<string, Front> = {
  '01': ['-x', 11.9], '02': ['+x', 11.5], '03': ['-x', 11.9], '04': ['+x', 11.5], '05': ['-x', 11.9],
  '06': ['+z', 9.7], '07': ['-z', 14.5], '08': ['+z', 9.7], '09': ['-z', 14.5], '10': ['+z', 9.7], '11': ['-z', 14.5],
  '12': ['+z', 9.7], '13': ['-z', 14.5], '14': ['+z', 9.7], '15': ['-z', 14.5],
  '17': ['+x', 11.9], '18': ['-x', 11.9], '19': ['+x', 12.1], '20': ['-x', 11.9], '21': ['+x', 12.1], '23': ['+x', 11.9],
  '24': ['-z', 12.1], '25': ['+z', 11.5], '26': ['-z', 12.1], '27': ['+z', 11.5], '28': ['-z', 12.1], '29': ['+z', 11.5],
  '30': ['-z', 12.1], '31': ['+z', 11.5], '33': ['+z', 11.5],
};
/** Footprint of each plan type: along the hall, then away from it. */
const PLAN_SIZE: [RegExp, Point][] = [
  [/^4 BED ADA/, [35.5, 27]], [/^4 BED/, [33.5, 26]], [/PENT/, [33.5, 19]], [/^2 BED/, [22, 25]], [/^STUDIO/, [22, 24]],
];

interface Hall { id: string; from: Point; to: Point }
/** Where the drawn hall runs on a floor, when a lobby or the outside takes its place for part of the way. Doors still follow `halls`. */
type HallLines = Record<number, [Point, Point][]>;
interface PlanShape { lines: HallLines; fronts: Record<string, Front>; halls: Hall[]; hallOf: (suffix: string) => string; lift: Point; outline: Point[]; topOutline?: Point[]; holes: Point[][]; garage?: Point[] }

const PLAN: Record<'sail' | 'surf', PlanShape> = {
  sail: {
    fronts: SAIL_FRONTS,
    halls: [
      { id: 'west', from: [46.8, 170], to: [46.8, 29.1] },
      { id: 'north', from: [-12, 29.1], to: [249, 29.1] },
      { id: 'east', from: [249, 29.1], to: [249, 154] },
    ],
    lines: {
      1: [[[46.8, 29.1], [46.8, 46]], [[22, 29.1], [249, 29.1]], [[249, 29.1], [249, 154]]],
      5: [[[46.8, 168], [46.8, 29.1]], [[22, 29.1], [249, 29.1]], [[249, 29.1], [249, 154]]],
    },
    hallOf: (n) => (Number(n) <= 3 ? 'west' : Number(n) <= 11 ? 'north' : 'east'),
    lift: [35, 32.6],
    outline: [
      [-12.3, 0], [7.6, 0], [7.6, -4.4], [77.3, -4.4], [77.3, -0.8], [180.3, -0.8], [180.3, -4.4], [260, -4.4], [260, 0], [278.9, 0], [278.9, 12],
      [283.2, 12], [283.2, 50.5], [278.2, 50.5], [278.2, 103.1], [283.2, 103.1], [283.2, 152.4], [278.9, 152.4], [278.9, 168], [262.3, 168], [262.3, 172.1],
      [236.1, 172.1], [236.1, 157.1], [52.4, 157.1], [52.4, 172.1], [18.4, 172.1], [18.4, 59.7], [-16.5, 59.7], [-16.5, 21.1], [-12.3, 21.1],
    ],
    // Level 5 is set back: the corner rooms and the deeper bays stop at level 4.
    topOutline: [
      [18.4, 5], [278.2, 5], [278.2, 168], [262.3, 168], [262.3, 172.1], [236.1, 172.1], [236.1, 157.1], [52.4, 157.1], [52.4, 172.1], [18.4, 172.1],
    ],
    holes: [],
    garage: [[52.4, 33], [243.5, 33], [243.5, 157.1], [52.4, 157.1]],
  },
  surf: {
    fronts: SURF_FRONTS,
    halls: [
      { id: 'east', from: [195.1, 19.6], to: [195.1, 128.6] },
      { id: 'south', from: [195.1, 128.6], to: [19.1, 128.6] },
      { id: 'west', from: [19.1, 128.6], to: [19.1, 19.6] },
      { id: 'north', from: [19.1, 19.6], to: [195.1, 19.6] },
    ],
    // On level 1 the covered passage and the west lobby cut the halls.
    lines: { 1: [[[195.1, 88.4], [195.1, 128.6]], [[195.1, 128.6], [19.1, 128.6]], [[19.1, 128.6], [19.1, 77]], [[19.1, 36.5], [19.1, 19.6]], [[19.1, 19.6], [195.1, 19.6]]] },
    hallOf: (n) => (Number(n) <= 5 ? 'east' : Number(n) <= 15 ? 'south' : Number(n) <= 23 ? 'west' : 'north'),
    lift: [185.2, 26],
    outline: [
      [-10.5, -9.5], [18.2, -9.5], [18.2, -13.5], [88.1, -13.5], [88.1, -10], [157.1, -10], [157.1, -13.5], [204.2, -13.5], [204.2, -9.2], [221, -9.2], [221, 12],
      [225, 12], [225, 137.7], [224.4, 158], [190.9, 158], [190.9, 154.2], [19.8, 154.2], [19.8, 157.3], [7.5, 157.3], [7.5, 153.6], [-10.5, 153.6], [-10.5, 137.7],
      [-13.6, 137.7], [-13.6, 89.3], [-9.8, 89.3], [-9.8, 36], [-13.6, 36], [-13.6, 6.9], [-10.5, 6.9],
    ],
    holes: [[[46.8, 41], [54.7, 41], [54.7, 48.6], [158, 48.6], [158, 41], [167.2, 41], [167.2, 108.6], [158, 108.6], [158, 101.9], [54.7, 101.9], [54.7, 108.6], [46.8, 108.6]]],
  },
};

/* ---------- helpers ---------- */

const suffix = (number: string) => number.slice(-2);
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const round = (v: number) => Math.round(v * 1e4) / 1e4;

/** The side of a model that holds its front door. Models without a door node were built with it on +z. */
export function modelFront(type: Pick<TowerModelType, 'min' | 'max' | 'door'>): Side {
  if (!type.door) return '+z';
  const [x, z] = type.door;
  const gaps: [Side, number][] = [['-x', x - type.min[0]], ['+x', type.max[0] - x], ['-z', z - type.min[2]], ['+z', type.max[2] - z]];
  return gaps.sort((a, b) => a[1] - b[1])[0][0];
}

const angle = ([x, z]: Point) => Math.atan2(x, z);
/** three.js rotation.y convention: +z turns toward +x. */
const turn = ([x, z]: Point, yaw: number): Point => [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];

/** Stand a model with its door side against a front wall. `at` is the middle of that wall. */
function placeModel(type: TowerModelType, at: Point, front: Side) {
  const own = modelFront(type);
  const yaw = angle(UNIT[front]) - angle(UNIT[own]);
  const middle: Point = [(type.min[0] + type.max[0]) / 2, (type.min[2] + type.max[2]) / 2];
  const size: Point = [type.max[0] - type.min[0], type.max[2] - type.min[2]];
  const quarter = Math.abs(Math.sin(yaw)) > 0.5;
  const [width, depth] = quarter ? [size[1], size[0]] : size;
  const [fx, fz] = UNIT[front];
  const x = at[0] - fx * (width / 2);
  const z = at[1] - fz * (depth / 2);
  const shift = turn(middle, yaw);
  const originX = x - shift[0];
  const originZ = z - shift[1];
  let door: Point = [at[0], at[1]];
  if (type.door) {
    const d = turn([type.door[0], type.door[1]], yaw);
    door = fx ? [at[0], originZ + d[1]] : [originX + d[0], at[1]];
  }
  return { x, z, yaw, originX, originZ, width, depth, front: UNIT[front], door };
}

function placeEmpty(size: Point, at: Point, front: Side) {
  const [fx, fz] = UNIT[front];
  const [width, depth] = fx ? [size[1], size[0]] : size;
  return { x: at[0] - fx * (width / 2), z: at[1] - fz * (depth / 2), yaw: 0, originX: 0, originZ: 0, width, depth, front: UNIT[front], door: [at[0], at[1]] as Point };
}

const boxOf = ({ x, z, width, depth }: PlacedRoom) => rect(x - width / 2, z - depth / 2, x + width / 2, z + depth / 2);
const headingOf = (from: Point, to: Point) => angle([to[0] - from[0], to[1] - from[1]]);
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Join the doors in number order into one walk that keeps to the halls. */
function buildWalk(rooms: PlacedRoom[], hallFor: (room: PlacedRoom) => Hall): { walk: Point[]; stations: Station[] } {
  const project = (room: PlacedRoom): Point => {
    const hall = hallFor(room);
    const alongX = Math.abs(hall.to[0] - hall.from[0]) > Math.abs(hall.to[1] - hall.from[1]);
    return alongX ? [room.door[0], hall.from[1]] : [hall.from[0], room.door[1]];
  };
  const walk: Point[] = [];
  const stops: { room: PlacedRoom; at: Point; s: number; hall: Hall }[] = [];
  let s = 0;
  const go = (to: Point) => {
    if (walk.length) s += distance(walk[walk.length - 1], to);
    walk.push(to);
  };
  rooms.forEach((room, i) => {
    const at = project(room);
    const hall = hallFor(room);
    const last = stops[i - 1];
    if (last && last.hall !== hall) {
      // Halls meet at a right angle, so the corner takes one coordinate from each.
      const lastAlongX = Math.abs(last.hall.to[0] - last.hall.from[0]) > Math.abs(last.hall.to[1] - last.hall.from[1]);
      go(lastAlongX ? [hall.from[0], last.at[1]] : [last.at[0], hall.from[1]]);
    }
    go(at);
    stops.push({ room, at, s, hall });
  });
  const stations = stops.map(({ room, at, s: along, hall }, i): Station => {
    const next = stops[i + 1];
    const before = stops[i - 1];
    // Walk the way the next door on this hall lies; at the end of a hall, keep going the way we came.
    const apart = (a: Point, b: Point) => distance(a, b) > 0.75;
    const target = next && next.hall === hall && apart(at, next.at) ? next.at : undefined;
    const origin = before && before.hall === hall && apart(at, before.at) ? before.at : undefined;
    const heading = origin ? headingOf(origin, at) : target ? headingOf(at, target) : headingOf(hall.from, hall.to);
    // Positive side = the room is on the visitor's left.
    const [hx, hz] = [Math.sin(heading), Math.cos(heading)];
    const cross = hx * -room.front[1] - hz * -room.front[0];
    return { roomId: room.id, s: round(along), heading: round(heading), side: cross < 0 ? 1 : -1 };
  });
  return { walk: walk.map(([x, z]) => [round(x), round(z)]), stations };
}

/* ---------- Sail and Surf, from the plans ---------- */

function planBuilding(building: 'sail' | 'surf', roster: JourneyRoom[], manifest: TowerManifest): BuildingLayout {
  const shape = PLAN[building];
  const floors = TOUR_FLOORS.filter((f) => f.building === building);
  const reference = floors.find((f) => f.level === 3)!;
  const bySuffix = new Map(reference.units.map((u) => [suffix(u.id), u]));
  const xs = shape.outline.map((p) => p[0]);
  const zs = shape.outline.map((p) => p[1]);
  const middle: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
  const world = ([x, y]: Point): Point => [round((x - middle[0]) * FT), round((y - middle[1]) * FT)];
  const halls = shape.halls.map((h) => ({ ...h, from: world(h.from), to: world(h.to) }));
  const typeOf = new Map(Object.entries(manifest.types).flatMap(([id, t]) => t.rooms.map((r) => [r, id] as const)));
  // The most repeated Sail model is the plain 4-bed that the plans draw once for both buildings.
  const plain = Object.entries(manifest.types).filter(([, t]) => t.building === 'sail').sort((a, b) => b[1].rooms.length - a[1].rooms.length)[0]?.[0];

  return {
    building, fromPlan: true, hallWidth: 7 * FT, lift: world(shape.lift), garage: shape.garage?.map(world),
    halfWidth: ((Math.max(...xs) - Math.min(...xs)) / 2) * FT, halfDepth: ((Math.max(...zs) - Math.min(...zs)) / 2) * FT,
    floors: floors.map((floor) => {
      // Each sheet counts feet from its own first tag; line the floors up by the rooms that repeat.
      const pairs = floor.units.flatMap((u) => { const r = bySuffix.get(suffix(u.id)); return r && r.planType === u.planType ? [[r.ftX - u.ftX, r.ftY - u.ftY]] : []; });
      const [dx, dy] = [median(pairs.map((p) => p[0])), median(pairs.map((p) => p[1]))];
      const units = new Map<string, TourItem>(floor.units.map((u) => [u.id, u]));
      const rooms = roster.filter((r) => r.building === building && r.floor === floor.level).flatMap((room): PlacedRoom[] => {
        const unit = units.get(room.roomNumber);
        const front = shape.fronts[suffix(room.roomNumber)];
        if (!unit || !front) return [];
        const [side, gap] = front;
        const at = world([unit.ftX + dx + UNIT[side][0] * gap, unit.ftY + dy + UNIT[side][1] * gap]);
        const own = typeOf.get(room.roomNumber);
        const type = own ?? (building === 'surf' && unit.planType === '4 BED' ? plain : undefined);
        const placed = type
          ? placeModel(manifest.types[type], at, side)
          : placeEmpty((PLAN_SIZE.find(([match]) => match.test(unit.planType ?? ''))?.[1] ?? [30, 25]).map((v) => v * FT) as Point, at, side);
        return [{ id: room.id, number: room.roomNumber, source: own ? (manifest.types[own].estimate ? 'estimate' : 'model') : type ? 'typical' : 'empty', type, ...placed }];
      });
      const hallFor = (room: PlacedRoom) => halls.find((h) => h.id === shape.hallOf(suffix(room.number)))!;
      const outline = ((floor.level === 5 && shape.topOutline) || shape.outline).map(world);
      const lines = shape.lines[floor.level]?.map(([a, b]): [Point, Point] => [world(a), world(b)]) ?? halls.map((h): [Point, Point] => [h.from, h.to]);
      return {
        level: floor.level, rooms, outline, holes: shape.holes.map((h) => h.map(world)), halls: lines,
        ...buildWalk(rooms, hallFor), ...planCommons(building, floor.level, world, lines, 7 * FT, outline, rooms.map(boxOf)),
      };
    }),
  };
}

/* ---------- Sand, from the map ---------- */

// Metres, with +x running east along Victory Drive and +z running south.
// The U is OpenStreetMap way 846268639, checked against the aerial photo: closed on
// the west, open on the east, short arm on Victory Drive, long arm meeting the garage.
// Rooms go around it by number: 01 at the tip of the north arm, down the west side,
// then back east. Odd doors are on the street side and even doors face the courtyard.
// The site photos' own GPS and compass agree for 01, 02, 03, 06, 09, 12, 13, 19 and 27, and the
// scanned room widths fill each side to within about a metre. The west side is drawn 2.4 m
// longer than the map, because each scanned room carries both of its party walls.
// Exact doors, stairs and lifts have not been measured.
const SAND_HALL = 2.4;
const SAND_EMPTY: Point = [5, 8];
const SAND_OUTLINE: Point[] = [
  [-40.2, -37.8], [14.7, -37.8], [14.7, -18.8], [-19.9, -18.8], [-19.9, 0], [41.4, 0], [41.4, 18.6], [-40.2, 18.6],
  [-40.2, -1.2], [-38.5, -1.2], [-38.5, -18], [-40.2, -18],
];
const SAND_HALLS: Hall[] = [
  { id: 'tip', from: [3.9, -32], to: [3.9, -20] },
  { id: 'north', from: [3.9, -28.5], to: [-29.2, -28.5] },
  { id: 'west', from: [-29.2, -30], to: [-29.2, 11] },
  { id: 'south', from: [-29.2, 9.3], to: [41.2, 9.3] },
];
/** One run of rooms along a hall: which way they face, the line their front walls stand on, and where each one starts and ends. */
interface SandRun { hall: string; front: Side; line: number; slots: Record<string, [number, number]> }
const SAND_RUNS: SandRun[] = [
  { hall: 'tip', front: '-x', line: 5.1, slots: { '01': [-37.6, -25.1] } },
  { hall: 'tip', front: '-x', line: 6.6, slots: { '02': [-25.1, -19] } },
  { hall: 'north', front: '+z', line: -29.7, slots: { '03': [-9.9, 2.7], '05': [-22.5, -9.9], '07': [-28.4, -22.5] } },
  { hall: 'north', front: '-z', line: -27.3, slots: { '04': [-9.9, 2.7], '06': [-22.5, -9.9] } },
  { hall: 'west', front: '+x', line: -30.4, slots: { '09': [-37.6, -25.1], '11': [-25.1, -18], '13': [-18, -12.1], '15': [-12.1, -7.1], '17': [-7.1, -1.2], '19': [-1.2, 5.9], '21': [5.9, 18.4] } },
  { hall: 'west', front: '-x', line: -28, slots: { '12': [-18.6, -12.7], '14': [-12.7, -7.9], '16': [-7.9, -2] } },
  { hall: 'south', front: '-z', line: 10.5, slots: { '23': [-29.4, -24.3], '25': [-24.3, -18.4], '27': [-18.4, -5.8], '29': [-5.8, 6.8], '31': [6.8, 19.4], '33': [19.4, 32], '35': [32, 35.3], '37': [35.3, 41.2] } },
  { hall: 'south', front: '+z', line: 8.1, slots: { '26': [-21.8, -9.2], '28': [-9.2, 3.4], '30': [3.4, 16], '32': [16, 28.6], '34': [28.6, 41.2] } },
];

function sandBuilding(roster: JourneyRoom[], manifest: TowerManifest): BuildingLayout {
  const typeOf = new Map(Object.entries(manifest.types).flatMap(([id, t]) => t.rooms.map((r) => [r, id] as const)));
  const sand = roster.filter((r) => r.building === 'sand');
  const xs = SAND_OUTLINE.map((p) => p[0]);
  const zs = SAND_OUTLINE.map((p) => p[1]);
  const middle: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
  const world = ([x, z]: Point): Point => [round(x - middle[0]), round(z - middle[1])];
  const halls = SAND_HALLS.map((h) => ({ ...h, from: world(h.from), to: world(h.to) }));
  const runOf = (number: string) => SAND_RUNS.find((run) => suffix(number) in run.slots);
  return {
    building: 'sand', fromPlan: false, hallWidth: SAND_HALL,
    // High, and round toward the open end, so the courtyard shows.
    outside: { azimuth: 1.12, elevation: 0.66, back: 1.24 },
    halfWidth: (Math.max(...xs) - Math.min(...xs)) / 2, halfDepth: (Math.max(...zs) - Math.min(...zs)) / 2,
    floors: [...new Set(sand.map((r) => r.floor))].sort((a, b) => a - b).map((level) => {
      const rooms = sand.filter((r) => r.floor === level).sort((a, b) => Number(a.roomNumber) - Number(b.roomNumber)).flatMap((room): PlacedRoom[] => {
        const run = runOf(room.roomNumber);
        if (!run) return [];
        const [from, to] = run.slots[suffix(room.roomNumber)];
        const along = (from + to) / 2;
        const at = world(run.front.endsWith('x') ? [run.line, along] : [along, run.line]);
        const type = typeOf.get(room.roomNumber);
        const placed = type ? placeModel(manifest.types[type], at, run.front) : placeEmpty(SAND_EMPTY, at, run.front);
        return [{ id: room.id, number: room.roomNumber, source: type ? 'model' : 'empty', type, ...placed }];
      });
      const hallFor = (room: PlacedRoom) => halls.find((h) => h.id === runOf(room.number)!.hall)!;
      const lines = halls.map((h): [Point, Point] => [h.from, h.to]);
      const outline = SAND_OUTLINE.map(world);
      return { level, rooms, outline, holes: [], halls: lines, ...buildWalk(rooms, hallFor), ...sandCommons(level, world, lines, SAND_HALL, outline, rooms.map(boxOf)) };
    }),
  };
}

export function buildLayout(building: JourneyBuilding, roster: JourneyRoom[], manifest: TowerManifest): BuildingLayout {
  return building === 'sand' ? sandBuilding(roster, manifest) : planBuilding(building, roster, manifest);
}

/** Position on the walk at distance `s`. */
export function walkPoint(walk: Point[], s: number): Point {
  let left = Math.max(0, s);
  for (let i = 1; i < walk.length; i++) {
    const step = distance(walk[i - 1], walk[i]);
    if (left <= step && step > 0) {
      const t = left / step;
      return [walk[i - 1][0] + (walk[i][0] - walk[i - 1][0]) * t, walk[i - 1][1] + (walk[i][1] - walk[i - 1][1]) * t];
    }
    left -= step;
  }
  return walk[walk.length - 1] ?? [0, 0];
}

/** Walk position and heading for a fractional stop number (1.5 = halfway between the second and third doors). */
export function walkPose(floor: FloorLayout, stop: number): { at: Point; heading: number; side: number; nearest: number } {
  const last = floor.stations.length - 1;
  const value = Math.max(0, Math.min(last, Number.isFinite(stop) ? stop : 0));
  const from = Math.min(Math.floor(value), Math.max(0, last - 1));
  const a = floor.stations[from];
  const b = floor.stations[Math.min(from + 1, last)];
  const t = value - from;
  const ease = t * t * (3 - 2 * t);
  let delta = b.heading - a.heading;
  delta = Math.atan2(Math.sin(delta), Math.cos(delta));
  return {
    at: walkPoint(floor.walk, a.s + (b.s - a.s) * ease),
    heading: a.heading + delta * ease,
    side: a.side + (b.side - a.side) * ease,
    nearest: Math.round(value),
  };
}
