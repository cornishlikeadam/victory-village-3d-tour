// Takes kitchens and bathrooms apart, so "Unlock everything" has something to hold.
//
// The room files join everything built in by material: one mesh holds every white cabinet, another
// every sink bowl. This finds the separate solids in those meshes and gathers the ones that belong
// together (a vanity, its top, bowl and tap) under one node named Fixture_<Kind>_<n>. Walls, floors,
// doors, windows and wall tile are the building itself and stay as they are.
//
// Nothing moves here. Every solid keeps its place, its material and its mesh name, so the finish
// studio, the light and "Will it fit" read the room as before.
import * as THREE from 'three';
import { FIXTURE, findPieces, findStrays } from './pieces.ts';

/** Building, not furniture. Read from the material, because mesh names only say what was joined first. */
const BUILDING = /wall|floor|lvp|door|window_frame|bath_tile|stone_tile|subway|backsplash|furniture_trim|backdrop|ceiling|baseboard/i;
/** Doors, the ground and lamps, by name. */
const SKIP = /^(Door|Wall|Floor|SailTileFloor|Win_|Win[A-Z]|Studio_|Light_)/;
/** Window panes and the glass in an oven door can share a mesh. */
const GLASS = /(?<!fiber)glass/i;

interface Solid { mesh: THREE.Mesh; triangles: number[]; box: THREE.Box3; material: string; glass: boolean }
export interface Thing { solids: Solid[]; box: THREE.Box3 }

const sizeOf = (box: THREE.Box3) => box.getSize(new THREE.Vector3());
const materialOf = (mesh: THREE.Mesh) => (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name ?? '';
const nameOf = (node: THREE.Object3D): string => (typeof node.userData.name === 'string' ? node.userData.name : node.name);

/** The separate solids in a mesh, by triangles that share a corner. */
function solidsOf(mesh: THREE.Mesh): Solid[] {
  const position = mesh.geometry.getAttribute('position'), index = mesh.geometry.index;
  if (!position) return [];
  const corners = index ? index.count : position.count;
  const parent = new Int32Array(position.count).map((_, i) => i);
  const find = (i: number) => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  const points = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
  const welded = new Map<string, number>();
  points.forEach((p, i) => {
    const key = `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)},${Math.round(p.z * 1000)}`;
    const first = welded.get(key);
    if (first === undefined) welded.set(key, i); else parent[find(i)] = find(first);
  });
  const at = (corner: number) => (index ? index.getX(corner) : corner);
  for (let i = 0; i + 2 < corners; i += 3) {
    parent[find(at(i + 1))] = find(at(i));
    parent[find(at(i + 2))] = find(at(i));
  }
  const material = materialOf(mesh), out = new Map<number, Solid>();
  for (let i = 0; i + 2 < corners; i += 3) {
    const root = find(at(i));
    let solid = out.get(root);
    if (!solid) out.set(root, solid = { mesh, triangles: [], box: new THREE.Box3(), material, glass: GLASS.test(material) && !/black/i.test(material) });
    solid.triangles.push(i);
    for (let k = 0; k < 3; k++) solid.box.expandByPoint(points[at(i + k)]);
  }
  return [...out.values()];
}

/** How much of the smaller one's floor area lies inside the other, 0 to 1. Thin things count by their length. */
function shared(a: THREE.Box3, b: THREE.Box3): number {
  const thin = 0.02;
  const along = (axis: 'x' | 'z') => Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]) + thin;
  const x = along('x'), z = along('z');
  if (x <= 0 || z <= 0) return 0;
  const area = (box: THREE.Box3) => (box.max.x - box.min.x + thin) * (box.max.z - box.min.z + thin);
  return (x * z) / Math.min(area(a), area(b));
}
const gapUp = (a: THREE.Box3, b: THREE.Box3) => Math.max(a.min.y - b.max.y, b.min.y - a.max.y);
const apart = (a: THREE.Box3, b: THREE.Box3) => {
  const d = (axis: 'x' | 'y' | 'z') => Math.max(0, a.min[axis] - b.max[axis], b.min[axis] - a.max[axis]);
  return Math.hypot(d('x'), d('y'), d('z'));
};
/** A closet rail or curtain rod. */
const isRod = (box: THREE.Box3) => sizeOf(box).toArray().filter((n) => n < 0.09).length === 2;
/** A handle, tap, drain or thin front: it belongs to whatever it touches. */
const isTrim = (box: THREE.Box3) => {
  const { x, y, z } = sizeOf(box);
  return Math.max(x, y, z) < 0.34 || (Math.min(x, z) < 0.09 && y > 0.3) || isRod(box);
};
const isMirror = (solid: Solid) => /mirror/i.test(solid.material);
const isShelf = (solid: Solid) => /shelf/i.test(solid.material);

/** How far above another a part may float and still rest on it. The files leave small gaps. */
const STACK = 0.05;
/** Which solids make one thing. */
export function gather(solids: Solid[]): Thing[] {
  const things: Thing[] = [];
  const add = (thing: Thing, solid: Solid) => { thing.solids.push(solid); thing.box.union(solid.box); };
  const volume = ({ box }: Solid) => { const { x, y, z } = sizeOf(box); return (x + 0.02) * (y + 0.02) * (z + 0.02); };
  const trims: Solid[] = [];
  // Biggest first, so a top finds its cabinet and a curb finds its shower.
  for (const solid of [...solids].sort((a, b) => volume(b) - volume(a))) {
    if (isMirror(solid) || isShelf(solid)) { things.push({ solids: [solid], box: solid.box.clone() }); continue; }
    if (isTrim(solid.box) || solid.glass) { trims.push(solid); continue; }
    const home = things.filter(({ solids: [first] }) => !isMirror(first) && !isShelf(first))
      .filter(({ box }) => shared(box, solid.box) > 0.55 && gapUp(box, solid.box) < STACK)
      .sort((a, b) => shared(b.box, solid.box) - shared(a.box, solid.box))[0];
    if (home) add(home, solid); else things.push({ solids: [solid], box: solid.box.clone() });
  }
  // Two that became neighbours only once their parts were in place, such as a toilet's tank and bowl.
  for (let joined = true; joined;) {
    joined = false;
    outer: for (const a of things) for (const b of things) {
      if (a === b || isMirror(a.solids[0]) || isShelf(a.solids[0]) || isMirror(b.solids[0]) || isShelf(b.solids[0])) continue;
      const porcelain = [a, b].every(({ solids: all }) => all.every(({ material }) => /porcelain|basin/i.test(material)));
      if (!(porcelain && apart(a.box, b.box) < 0.04) && !(shared(a.box, b.box) > 0.55 && gapUp(a.box, b.box) < STACK)) continue;
      b.solids.forEach((solid) => add(a, solid));
      things.splice(things.indexOf(b), 1);
      joined = true;
      break outer;
    }
  }
  // Small parts last, each to the nearest thing. One that touches nothing stays with the building.
  const left: Solid[] = [];
  for (const solid of trims.sort((a, b) => volume(b) - volume(a))) {
    const reach = solid.glass ? 0.02 : isRod(solid.box) ? 0.12 : 0.05;
    const near = things.filter(({ solids: [first] }) => !isMirror(first) && (!isShelf(first) || isRod(solid.box)))
      .map((thing) => ({ thing, away: apart(thing.box, solid.box), over: shared(thing.box, solid.box) }))
      .filter(({ away }) => away < reach)
      .sort((a, b) => a.away - b.away || b.over - a.over)[0];
    if (near) add(near.thing, solid); else left.push(solid);
  }
  // A few loose parts can still stand together, such as a dishwasher front with its handle.
  for (const solid of left) if (!solid.glass && sizeOf(solid.box).y > 0.3) things.push({ solids: [solid], box: solid.box.clone() });
  return things;
}

/** What a thing is, from what it is made of and where it stands. */
export function kindOf({ solids, box }: Thing, all: Thing[], floorY: number): string {
  const made = solids.map(({ material }) => material).join(' ');
  const { x, y, z } = sizeOf(box), low = box.min.y - floorY;
  if (isMirror(solids[0])) return 'Mirror';
  if (isShelf(solids[0])) return 'ClosetShelf';
  if (/shower|fiberglass|acrylic/i.test(made)) return 'Shower';
  if (low > 1) return /appliance/i.test(made) ? 'Microwave' : 'WallCabinet';
  const bowl = /basin/i.test(made);
  if (/porcelain/i.test(made) && !/cabinet|marble|quartz|granite|furn/i.test(made)) return 'Toilet';
  if (/marble/i.test(made)) return 'Vanity';
  const mirror = all.some((other) => isMirror(other.solids[0]) && shared(other.box.clone().expandByScalar(0.12), box) > 0.3);
  if (bowl && mirror) return 'Vanity';
  if (/blackglass|stove/i.test(made) && low < 0.1 && Math.max(x, z) < 1.1) return 'Stove';
  if (/appliance/i.test(made) && !/cabinet|quartz|granite|furn/i.test(made)) {
    if (low > 0.6) return 'Microwave';
    return y > 1.05 ? 'Fridge' : 'Dishwasher';
  }
  if (bowl) return 'KitchenSink';
  if (/granite|quartz/i.test(made)) return 'KitchenCounter';
  return y < 0.6 ? 'LowTable' : 'Cabinet';
}

/** Part of a mesh as a mesh of its own, holding only its own corners. */
function take(mesh: THREE.Mesh, triangles: number[]): THREE.Mesh {
  const source = mesh.geometry, index = source.index;
  const map = new Map<number, number>(), corners: number[] = [], indices: number[] = [];
  for (const t of triangles) for (let k = 0; k < 3; k++) {
    const from = index ? index.getX(t + k) : t + k;
    let to = map.get(from);
    if (to === undefined) { to = corners.length; map.set(from, to); corners.push(from); }
    indices.push(to);
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const { itemSize } = attribute, normalized = attribute.normalized;
    const packed = (attribute as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
      ? { array: (attribute as THREE.InterleavedBufferAttribute).data.array, stride: (attribute as THREE.InterleavedBufferAttribute).data.stride, offset: (attribute as THREE.InterleavedBufferAttribute).offset }
      : { array: (attribute as THREE.BufferAttribute).array, stride: itemSize, offset: 0 };
    const array = new (packed.array.constructor as new (n: number) => THREE.TypedArray)(corners.length * itemSize);
    corners.forEach((from, to) => { for (let c = 0; c < itemSize; c++) array[to * itemSize + c] = packed.array[from * packed.stride + packed.offset + c]; });
    geometry.setAttribute(name, new THREE.BufferAttribute(array, itemSize, normalized));
  }
  geometry.setIndex(indices);
  const part = new THREE.Mesh(geometry, mesh.material);
  part.name = mesh.name;
  part.userData = { ...mesh.userData };
  return part;
}

const done = new WeakMap<THREE.Object3D, THREE.Object3D>();
/** A copy of a loaded room with its fixtures as separate nodes. The loaded scene is not changed. */
export function itemise(source: THREE.Object3D): THREE.Object3D {
  const known = done.get(source);
  if (known) return known;
  const root = source.clone(true);
  done.set(source, root);
  root.updateMatrixWorld(true);
  const strays = new Set(findStrays(root));
  const furniture = new Set((['sand', 'sail', 'surf'] as const).flatMap((building) => findPieces(root, building).flatMap((piece) => piece.nodes)));
  const joined: THREE.Mesh[] = [], floors: number[] = [];
  const visit = (node: THREE.Object3D) => {
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh && /floor|lvp|bath_tile/i.test(`${mesh.name} ${materialOf(mesh)}`)) floors.push(new THREE.Box3().setFromObject(mesh, true).max.y);
    if (furniture.has(node) || SKIP.test(nameOf(node))) return;
    // One material a mesh is all the exporter writes. Anything else, or anything animated, is left whole.
    if (mesh.isMesh && !Array.isArray(mesh.material) && !BUILDING.test(materialOf(mesh)) && !mesh.children.length && !strays.has(mesh)) joined.push(mesh);
    else node.children.forEach(visit);
  };
  root.children.forEach(visit);
  const solids = joined.flatMap(solidsOf);
  if (!solids.length) return root;
  const floorY = Math.min(...(floors.length ? floors : solids.map(({ box }) => box.min.y)));
  const things = gather(solids);
  // Left to right, back to front, so a name means the same thing each time the file is opened.
  const order = (n: number) => Math.round(n * 20);
  things.sort((a, b) => order(a.box.min.x) - order(b.box.min.x) || order(a.box.min.z) - order(b.box.min.z) || a.box.min.y - b.box.min.y);
  const count = new Map<string, number>(), taken = new Map<THREE.Mesh, Set<number>>();
  const back = root.matrixWorld.clone().invert();
  for (const thing of things) {
    const kind = kindOf(thing, things, floorY), nth = (count.get(kind) ?? 0) + 1;
    count.set(kind, nth);
    const group = new THREE.Group();
    group.name = `${FIXTURE}${kind}_${nth}`;
    const byMesh = new Map<THREE.Mesh, number[]>();
    for (const { mesh, triangles } of thing.solids) byMesh.set(mesh, [...(byMesh.get(mesh) ?? []), ...triangles]);
    for (const [mesh, triangles] of byMesh) {
      const part = take(mesh, triangles);
      // Some rooms hang under a mirrored parent, so the place is kept as a whole matrix.
      part.matrixAutoUpdate = false;
      part.matrix.multiplyMatrices(back, mesh.matrixWorld);
      group.add(part);
      const gone = taken.get(mesh) ?? new Set<number>();
      triangles.forEach((t) => gone.add(t));
      taken.set(mesh, gone);
    }
    root.add(group);
  }
  for (const [mesh, gone] of taken) {
    const corners = mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count;
    const rest: number[] = [];
    for (let t = 0; t + 2 < corners; t += 3) if (!gone.has(t)) rest.push(t);
    if (rest.length) mesh.geometry = take(mesh, rest).geometry;
    else mesh.removeFromParent();
  }
  root.updateMatrixWorld(true);
  return root;
}
