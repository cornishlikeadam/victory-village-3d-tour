// Which nodes of an open room are furniture a visitor may move. The rules read the
// names the model builders gave each root node, so anything unrecognised stays put:
// doors, walls, windows, bath fixtures, kitchens and closet shelves.
//
// Nothing here moves a node. Some rooms hang under a mirrored parent, and some
// pieces are mirrored themselves, so a move in metres on the floor has to be made
// in world space, not by adding to `position`.
import type * as THREE from 'three';
import type { JourneyBuilding } from '../../lib/journey.ts';

/** What itemise.ts calls the kitchen and bathroom things it separates. */
export const FIXTURE = 'Fixture_';
export const isFixture = (id: string) => id.startsWith(FIXTURE);

export interface Piece {
  /** The node's name in the model file. Stable for a given GLB. */
  id: string;
  label: string;
  kind: string;
  /** Move these together. Each carries its own parts, such as a bed's mattress. */
  nodes: THREE.Object3D[];
}

/** Name in the file, in lower case: [kind, plain label]. */
const KINDS = new Map<string, [kind: string, label: string]>(Object.entries({
  bed: ['bed', 'Bed'],
  chair: ['chair', 'Chair'],
  diningchair: ['chair', 'Dining chair'],
  barstool: ['stool', 'Bar stool'],
  stool: ['stool', 'Stool'],
  desk: ['desk', 'Desk'],
  dresser: ['dresser', 'Dresser'],
  wardrobe: ['wardrobe', 'Wardrobe'],
  nightstand: ['nightstand', 'Nightstand'],
  sofa: ['sofa', 'Sofa'],
  loveseat: ['loveseat', 'Loveseat'],
  armchair: ['armchair', 'Armchair'],
  coffee: ['coffee-table', 'Coffee table'],
  coffeetable: ['coffee-table', 'Coffee table'],
  side: ['side-table', 'Side table'],
  sidetable: ['side-table', 'Side table'],
  table: ['table', 'Table'],
  diningtable: ['table', 'Dining table'],
  bistro: ['table', 'Bistro table'],
  bistrotable: ['table', 'Bistro table'],
  media: ['media-stand', 'Media stand'],
  mediastand: ['media-stand', 'Media stand'],
}));

/** Built in, so only movable once everything is unlocked. */
const FIXTURES = new Map<string, string>(Object.entries({
  Fridge: 'Fridge', Stove: 'Stove', Microwave: 'Microwave', Dishwasher: 'Dishwasher', KitchenSink: 'Kitchen sink', KitchenCounter: 'Kitchen counter',
  WallCabinet: 'Wall cabinet', Cabinet: 'Cabinet', LowTable: 'Low table', Vanity: 'Bathroom vanity', Mirror: 'Mirror', Toilet: 'Toilet', Shower: 'Shower', ClosetShelf: 'Closet shelf',
}));

/** Captures the kind, then what tells one piece from the next. */
const RULES: Record<JourneyBuilding, RegExp> = {
  // Bed_Room_C, Bed_RoomA, Desk_2, Sofa_Living, DiningTable_Common
  sand: /^([A-Z][A-Za-z]*)_(\w+)$/,
  // SailBed_1
  sail: /^Sail([A-Z][A-Za-z]*)_(\d+)$/,
  // Piece_Bed_1. The exporter only gives this name to movable furniture.
  surf: /^Piece_([A-Z][A-Za-z]*)_(\d+)$/,
};

/** The name in the file. three.js strips dots and numbers repeats in `name`, but keeps the original here. */
const fileName = (node: THREE.Object3D): string => (typeof node.userData.name === 'string' ? node.userData.name : node.name);

const spaced = (word: string) => word.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();

function read(name: string, building: JourneyBuilding): { kind: string; label: string; room?: string } | null {
  if (isFixture(name)) {
    const kind = name.split('_')[1];
    return { kind, label: FIXTURES.get(kind) ?? spaced(kind) };
  }
  const match = RULES[building].exec(name);
  if (!match) return null;
  const known = KINDS.get(match[1].toLowerCase());
  if (!known) {
    if (building !== 'surf') return null;
    const plain = spaced(match[1]);
    return { kind: plain.replace(/ /g, '-'), label: plain[0].toUpperCase() + plain.slice(1) };
  }
  return { kind: known[0], label: known[1], room: /^Room_?([A-Z])$/.exec(match[2])?.[1] };
}

/** The movable furniture under a prepared room, in file order. Whatever is not returned is fixed. */
export function findPieces(root: THREE.Object3D, building: JourneyBuilding): Piece[] {
  const found: { node: THREE.Object3D; name: string; kind: string; label: string; room?: string }[] = [];
  const visit = (node: THREE.Object3D) => {
    const name = fileName(node);
    const piece = read(name, building);
    // Stop here: a piece's own parts are named after it and travel with it.
    if (piece) found.push({ node, name, ...piece });
    else node.children.forEach(visit);
  };
  root.children.forEach(visit);

  const heading = (item: { label: string; room?: string }) => (item.room ? `${item.label}, room ${item.room}` : item.label);
  const totals = new Map<string, number>();
  for (const item of found) totals.set(heading(item), (totals.get(heading(item)) ?? 0) + 1);
  const counted = new Map<string, number>();
  const ids = new Map<string, number>();
  return found.map((item) => {
    const title = heading(item);
    const nth = (counted.get(title) ?? 0) + 1;
    counted.set(title, nth);
    const repeat = (ids.get(item.name) ?? 0) + 1;
    ids.set(item.name, repeat);
    return {
      id: repeat === 1 ? item.name : `${item.name}~${repeat}`,
      label: totals.get(title)! > 1 ? `${title} ${nth}` : title,
      kind: item.kind,
      nodes: [item.node],
    };
  });
}

/**
 * Loose parts that Sail_2112 and Sail_2115 leave at the model's origin: one copy each of a
 * chair leg, a desk rail and so on, two metres long and belonging to no piece.
 * They are not walls or furniture, so leave them out when working out what blocks a piece.
 */
export function findStrays(root: THREE.Object3D): THREE.Object3D[] {
  return root.children.filter((node) => {
    if (typeof node.userData.name === 'string' || !(node as THREE.Mesh).isMesh) return false;
    const { position: p, quaternion: q, scale: s } = node;
    return p.x === 0 && p.y === 0 && p.z === 0 && Math.abs(q.w) === 1 && s.x === 1 && s.y === 1 && s.z === 1;
  });
}
