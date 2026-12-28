// Ties the placement rules to the model on screen: reads where each piece stands, works out
// what is in its way, and puts moved pieces where the layout says.
import * as THREE from 'three';
import type { JourneyBuilding } from '../../lib/journey.ts';
import { WALL, buildGrid, type RoomGrid, type RoomMesh } from '../fit/grid.ts';
import { frontDoor, roomMeshes } from '../fit/roomMeshes.ts';
import { boxesFromCells, moveOf, placeFootprint, type Bounds, type Footprint, type Layout } from './layout.ts';
import { findPieces, findStrays, isFixture, type Piece } from './pieces.ts';
import type { ArrangePiece, ArrangePlan } from './store.ts';

export interface ArrangedRoom {
  /** Loose furniture moves; kitchens and bathrooms are in the way, like walls. */
  plan: ArrangePlan;
  /** Everything but the building itself moves. Worked out when first asked for. */
  openPlan: ArrangePlan;
  /** Loose furniture first, then the built-in things. */
  pieces: Piece[];
  floorY: number;
  /** Move the furniture to match. Pieces the layout does not list stand where they were modelled. */
  apply(layout: Layout): void;
  /** Put the model back exactly as it was loaded. */
  restore(): void;
}

const UP = new THREE.Vector3(0, 1, 0);

/** The smallest rectangle around a piece, square either to the room or to the piece itself. */
function footprintOf(id: string, meshes: RoomMesh[], ownAngle: number, floorY: number): Footprint | null {
  let best: Footprint | null = null;
  for (const angle of new Set([0, ownAngle])) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, low = Infinity, high = -Infinity;
    for (const { positions: p } of meshes) for (let i = 0; i < p.length; i += 3) {
      const a = p[i] * cos - p[i + 2] * sin, b = p[i] * sin + p[i + 2] * cos;
      if (a < a0) a0 = a;
      if (a > a1) a1 = a;
      if (b < b0) b0 = b;
      if (b > b1) b1 = b;
      if (p[i + 1] < low) low = p[i + 1];
      if (p[i + 1] > high) high = p[i + 1];
    }
    if (a0 > a1) return null;
    const a = (a0 + a1) / 2, b = (b0 + b1) / 2, hx = (a1 - a0) / 2, hz = (b1 - b0) / 2;
    if (best && hx * hz >= best.hx * best.hz * 0.98) continue;
    best = { id, x: a * cos + b * sin, z: b * cos - a * sin, hx, hz, angle, low: Math.max(0, low - floorY), high: high - floorY };
  }
  return best;
}

/** Everything built in, as upright boxes. Things hung on a wall only count from their own height up. */
function fixedBoxes(grid: RoomGrid): Footprint[] {
  const lowest = new Int16Array(grid.nx * grid.nz).fill(-1);
  for (let c = 0; c < lowest.length; c++) for (let k = 0; k < grid.ny; k++) if (grid.boxes[c * grid.ny + k]) { lowest[c] = k; break; }
  return [...new Set(lowest)].filter((k) => k >= 0).sort((a, b) => a - b)
    .flatMap((k) => boxesFromCells(grid, (c) => lowest[c] === k, `fixed-${k}`).map((box) => ({ ...box, low: k * grid.cell })));
}

/** The floor, closing the hairline gaps between floor pieces. What stands on it does not matter here. */
function floorTest({ nx, nz, x0, z0, cell, floor, boxes, ny }: RoomGrid) {
  const on = new Uint8Array(nx * nz);
  for (let c = 0; c < on.length; c++) {
    if (!floor[c] && !boxes[c * ny]) continue;
    const i = c % nx, j = Math.floor(c / nx);
    for (let b = Math.max(0, j - 1); b <= Math.min(nz - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) on[b * nx + a] = 1;
  }
  return (x: number, z: number) => {
    const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell);
    return i >= 0 && j >= 0 && i < nx && j < nz && on[j * nx + i] === 1;
  };
}

/** The floor often runs on through the front door. A stub this narrow and this short is a doorway, not part of the room. */
const DOORWAY = 1.3, STUB = 0.5;
/** The open floor between the outer walls, without doorways. */
function floorBounds({ nx, nz, ny, x0, z0, cell, floor, boxes }: RoomGrid): Bounds {
  const across = new Array<number>(nx).fill(0), along = new Array<number>(nz).fill(0);
  for (let c = 0; c < floor.length; c++) {
    if (!floor[c] || boxes.subarray(c * ny, (c + 1) * ny).some((box) => box & WALL)) continue;
    across[c % nx]++;
    along[Math.floor(c / nx)]++;
  }
  const start = (counts: number[]) => {
    const open = Math.max(0, counts.findIndex((n) => n > 0)), wide = counts.findIndex((n) => n * cell >= DOORWAY);
    return (wide - open) * cell <= STUB ? Math.max(open, wide) : open;
  };
  const ends = (counts: number[]) => [start(counts), counts.length - start([...counts].reverse())];
  const [i0, i1] = ends(across), [j0, j1] = ends(along);
  return { minX: x0 + i0 * cell, maxX: x0 + i1 * cell, minZ: z0 + j0 * cell, maxZ: z0 + j1 * cell };
}

function readRoom(root: THREE.Object3D, building: JourneyBuilding): ArrangedRoom {
  root.updateMatrixWorld(true);
  const all = findPieces(root, building);
  const found = all.filter(({ id }) => !isFixture(id)), builtIn = all.filter(({ id }) => isFixture(id));
  const movable = new Set(found.flatMap((piece) => piece.nodes)), built = new Set(builtIn.flatMap((piece) => piece.nodes));
  const strays = new Set(findStrays(root));
  const fixed: RoomMesh[] = [], shell: RoomMesh[] = [];
  const collect = (node: THREE.Object3D, isBuilt = false) => {
    if (movable.has(node) || strays.has(node)) return;
    const inside = isBuilt || built.has(node);
    if ((node as THREE.Mesh).isMesh) {
      const [mesh] = roomMeshes(node);
      fixed.push(mesh);
      if (!inside) shell.push(mesh);
    }
    node.children.forEach((child) => collect(child, inside));
  };
  collect(root);
  const door = frontDoor(root);
  const grid = found.length ? buildGrid(fixed, door) : null;
  const floorY = grid?.floorY ?? 0;

  const kept: Piece[] = [], prints: ArrangePiece[] = [];
  const axis = new THREE.Vector3();
  for (const piece of grid ? [...found, ...builtIn] : []) {
    axis.setFromMatrixColumn(piece.nodes[0].matrixWorld, 0);
    // The same rectangle comes round every quarter turn, so only the part of the angle past that matters.
    const own = Math.atan2(-axis.z, axis.x), odd = own - Math.round(own / (Math.PI / 2)) * (Math.PI / 2);
    const print = footprintOf(piece.id, piece.nodes.flatMap(roomMeshes), Math.abs(odd) < 0.01 ? 0 : odd, floorY);
    if (!print) continue;
    kept.push(piece);
    prints.push({ ...print, label: piece.label, kind: piece.kind, ...(built.has(piece.nodes[0]) && { builtIn: true }) });
  }
  const plan: ArrangePlan = grid
    ? { pieces: prints.filter((print) => !print.builtIn), fixed: fixedBoxes(grid), bounds: floorBounds(grid), onFloor: floorTest(grid) }
    : { pieces: [], fixed: [], bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } };

  let open: ArrangePlan | undefined;
  const openUp = (): ArrangePlan => {
    if (!grid || !builtIn.length) return plan;
    const bare = buildGrid(shell, door);
    if (!bare) return plan;
    // The room is as big as it was: bounds come from the open floor, which a moved kitchen would change.
    const { minX, maxX, minZ, maxZ } = floorBounds(bare);
    const on = floorTest(bare), was = plan.onFloor!;
    return {
      pieces: prints, fixed: fixedBoxes(bare),
      bounds: { minX: Math.min(minX, plan.bounds.minX), maxX: Math.max(maxX, plan.bounds.maxX), minZ: Math.min(minZ, plan.bounds.minZ), maxZ: Math.max(maxZ, plan.bounds.maxZ) },
      // The floor was not always modelled under a cabinet, and it is floor once the cabinet has gone.
      onFloor: (x, z) => on(x, z) || was(x, z),
    };
  };

  // Some rooms hang under a mirrored parent and some pieces are mirrored themselves, so a move is
  // made in world space and written as a whole matrix. `position` and the rest keep the modelled values.
  const homes = kept.map((piece) => piece.nodes.map((node) => ({
    node, auto: node.matrixAutoUpdate, local: node.matrix.clone(), world: node.matrixWorld.clone(), toParent: (node.parent?.matrixWorld ?? new THREE.Matrix4()).clone().invert(),
  })));
  const shift = new THREE.Matrix4(), back = new THREE.Matrix4();
  const put = (i: number, layout: Layout) => {
    const home = prints[i], move = moveOf(layout, home.id), still = !move.dx && !move.dz && !move.turn;
    const to = placeFootprint(home, move);
    shift.makeRotationAxis(UP, move.turn).setPosition(to.x, 0, to.z).multiply(back.makeTranslation(-home.x, 0, -home.z));
    for (const { node, auto, local, world, toParent } of homes[i]) {
      node.matrixAutoUpdate = still ? auto : false;
      if (still) node.matrix.copy(local);
      else node.matrix.copy(toParent).multiply(shift).multiply(world);
      node.matrixWorldNeedsUpdate = true;
    }
  };
  const apply = (layout: Layout) => {
    kept.forEach((_, i) => put(i, layout));
    root.updateMatrixWorld(true);
  };
  return { plan, get openPlan() { return open ??= openUp(); }, pieces: kept, floorY, apply, restore: () => apply({}) };
}

const read = new WeakMap<THREE.Object3D, ArrangedRoom>();
/** Reads each model once, before anything in it has been moved. Rooms that share a model share this. */
export function arrangedRoom(root: THREE.Object3D, building: JourneyBuilding): ArrangedRoom {
  let room = read.get(root);
  if (!room) read.set(root, room = readRoom(root, building));
  return room;
}
