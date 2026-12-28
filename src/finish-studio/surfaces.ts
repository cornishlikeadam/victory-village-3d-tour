// Geometry helpers. These read the model; they never move a vertex.
//
// Two facts about the exported GLBs drive this file:
//  - no mesh has UVs, so a tile map needs coordinates generated in metres;
//  - fixed meshes are joined per material (and Surf keeps movable furniture
//    under separate Piece_* nodes), so "the mirror" may be two mirrors in two
//    bathrooms. Connected pieces have to be separated before anything can be
//    anchored to one of them.
import * as THREE from 'three';

export interface MaterialGroup {
  materials: THREE.Material[];
  meshes: THREE.Mesh[];
}

/** Group every mesh material under `root` by its (stable) material name. */
export function groupMaterialsByName(root: THREE.Object3D): Map<string, MaterialGroup> {
  const groups = new Map<string, MaterialGroup>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!material) continue;
      const name = material.name || 'unnamed';
      let group = groups.get(name);
      if (!group) groups.set(name, (group = { materials: [], meshes: [] }));
      if (!group.materials.includes(material)) group.materials.push(material);
      if (!group.meshes.includes(mesh)) group.meshes.push(mesh);
    }
  });
  return groups;
}

/** GLTFLoader emits standard/physical materials; anything else is left alone. */
export function colorMaterial(material: THREE.Material): THREE.MeshStandardMaterial | null {
  return (material as THREE.MeshStandardMaterial).isMeshStandardMaterial ? (material as THREE.MeshStandardMaterial) : null;
}

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const N = new THREE.Vector3();
const D = new THREE.Vector3();

/** Visit every triangle in world space. The three vectors are reused between calls. */
function eachTriangle(mesh: THREE.Mesh, visit: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => void) {
  mesh.updateWorldMatrix(true, false);
  const position = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.index;
  const corners = index ? index.count : position?.count ?? 0;
  const at = (k: number, out: THREE.Vector3) => out.fromBufferAttribute(position, index ? index.getX(k) : k).applyMatrix4(mesh.matrixWorld);
  for (let i = 0; i + 2 < corners; i += 3) visit(at(i, A), at(i + 1, B), at(i + 2, C));
}

/**
 * A copy of the geometry with UVs in metres, box-projected in world space from
 * the mesh's lowest corner. Each triangle uses one projection, so a chamfered
 * edge cannot smear the pattern. Positions and normals are copied unchanged.
 */
export function withMetreUVs(mesh: THREE.Mesh): THREE.BufferGeometry {
  mesh.updateWorldMatrix(true, false);
  const source = mesh.geometry;
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  const position = geometry.getAttribute('position');
  const world = new Float32Array(position.count * 3);
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < position.count; i++) {
    A.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).toArray(world, i * 3);
    min.min(A);
    max.max(A);
  }
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i + 2 < position.count; i += 3) {
    A.fromArray(world, i * 3);
    B.fromArray(world, i * 3 + 3);
    C.fromArray(world, i * 3 + 6);
    N.subVectors(B, A).cross(C.clone().sub(A));
    const nx = Math.abs(N.x);
    const ny = Math.abs(N.y);
    const nz = Math.abs(N.z);
    [A, B, C].forEach((p, k) => {
      const o = (i + k) * 2;
      if (ny >= nx && ny >= nz) { uv[o] = p.x - min.x; uv[o + 1] = max.z - p.z; }
      else if (nx >= nz) { uv[o] = p.z - min.z; uv[o + 1] = p.y - min.y; }
      else { uv[o] = p.x - min.x; uv[o + 1] = p.y - min.y; }
    });
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/** Bounding boxes of each connected piece of a mesh, in world metres. */
export function meshIslands(mesh: THREE.Mesh): THREE.Box3[] {
  mesh.updateWorldMatrix(true, false);
  const position = mesh.geometry.getAttribute('position');
  if (!position) return [];
  const index = mesh.geometry.index;
  const corners = index ? index.count : position.count;
  const parent = new Int32Array(position.count).map((_, i) => i);
  const find = (i: number) => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  const points: THREE.Vector3[] = [];
  const welded = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    points.push(p);
    const key = `${Math.round(p.x * 2000)},${Math.round(p.y * 2000)},${Math.round(p.z * 2000)}`;
    const first = welded.get(key);
    if (first === undefined) welded.set(key, i);
    else parent[find(i)] = find(first);
  }
  const at = (corner: number) => (index ? index.getX(corner) : corner);
  for (let i = 0; i + 2 < corners; i += 3) {
    const root = find(at(i));
    parent[find(at(i + 1))] = root;
    parent[find(at(i + 2))] = root;
  }
  const boxes = new Map<number, THREE.Box3>();
  for (let i = 0; i < corners; i++) {
    const vertex = at(i);
    const root = find(vertex);
    let box = boxes.get(root);
    if (!box) boxes.set(root, (box = new THREE.Box3()));
    box.expandByPoint(points[vertex]);
  }
  return [...boxes.values()];
}

/** Merge boxes that touch or sit within `gap` metres, so one shower's panels and pan count once. */
export function clusterBoxes(boxes: THREE.Box3[], gap = 0.06): THREE.Box3[] {
  const clusters = boxes.map((b) => b.clone());
  for (let merged = true; merged;) {
    merged = false;
    outer: for (let i = 0; i < clusters.length; i++) {
      const reach = clusters[i].clone().expandByScalar(gap);
      for (let j = i + 1; j < clusters.length; j++) {
        if (!reach.intersectsBox(clusters[j])) continue;
        clusters[i].union(clusters[j]);
        clusters.splice(j, 1);
        merged = true;
        break outer;
      }
    }
  }
  return clusters;
}

export const slotClusters = (groups: Map<string, MaterialGroup>, names: string[], gap?: number) =>
  clusterBoxes(names.flatMap((n) => groups.get(n)?.meshes ?? []).flatMap(meshIslands), gap);

export const boxCenter = (box: THREE.Box3) => box.getCenter(new THREE.Vector3());

export function nearestBox(boxes: THREE.Box3[], point: THREE.Vector3): THREE.Box3 | undefined {
  let best: THREE.Box3 | undefined;
  let bestDistance = Infinity;
  for (const box of boxes) {
    const d = boxCenter(box).distanceTo(point);
    if (d < bestDistance) { best = box; bestDistance = d; }
  }
  return best;
}

export interface CameraView { position: THREE.Vector3; target: THREE.Vector3 }
export interface ScoredView extends CameraView { /** Share of the subject that is in plain sight, 0..1. */ seen: number }

/** Camera distance that fits a box of this size in the frame. */
export function fitDistance(size: THREE.Vector3, fovDegrees: number, aspect: number): number {
  const vFov = THREE.MathUtils.degToRad(fovDegrees);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(aspect, 0.4));
  const flat = Math.hypot(size.x, size.z);
  return Math.max((Math.max(size.y, flat * 0.75) * 0.5) / Math.tan(vFov / 2), (flat * 0.5) / Math.tan(hFov / 2)) + flat * 0.25;
}

/** Edges of every triangle big enough to hide something near `center`: nine numbers each. */
function occluders(root: THREE.Object3D, center: THREE.Vector3, radius: number): number[] {
  const out: number[] = [];
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (material?.transparent) return;
    eachTriangle(mesh, (a, b, c) => {
      N.subVectors(b, a).cross(D.subVectors(c, a));
      // Taps, chair legs and handles never hide a wall, and skipping them drops most of the work.
      if (N.lengthSq() < 4e-5 || Math.min(a.distanceTo(center), b.distanceTo(center), c.distanceTo(center)) > radius + Math.sqrt(N.length())) return;
      out.push(a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, c.x - a.x, c.y - a.y, c.z - a.z);
    });
  });
  return out;
}

/** Does any triangle cross the line from `from` along unit `dir` before `far`? (Möller–Trumbore, both faces.) */
function blocked(tris: number[], from: THREE.Vector3, dir: THREE.Vector3, far: number): boolean {
  for (let i = 0; i < tris.length; i += 9) {
    const e1x = tris[i + 3], e1y = tris[i + 4], e1z = tris[i + 5];
    const e2x = tris[i + 6], e2y = tris[i + 7], e2z = tris[i + 8];
    const px = dir.y * e2z - dir.z * e2y, py = dir.z * e2x - dir.x * e2z, pz = dir.x * e2y - dir.y * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-9) continue;
    const tx = from.x - tris[i], ty = from.y - tris[i + 1], tz = from.z - tris[i + 2];
    const u = (tx * px + ty * py + tz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dir.x * qx + dir.y * qy + dir.z * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) / det;
    // The first 3 cm is the surface itself, or trim and panels lying flat on it.
    if (t > 0.03 && t < far) return true;
  }
  return false;
}

const HEADINGS = 12;
const ELEVATIONS = [0.2, 0.45, 0.72, 0.98];
const SPOTS = [[4, 1, 1], [1, 4, 1], [1, 1, 4], [1, 2.5, 2.5], [2.5, 1, 2.5], [2.5, 2.5, 1]];

/**
 * Pick the direction that sees the most of `subject` over the cut-away walls.
 * Tries twelve headings at four heights and checks the line of sight to points
 * on the subject's own surfaces, so it works for any floor plan without
 * hand-placed cameras.
 */
export function bestView(root: THREE.Object3D, subject: THREE.Mesh[], box: THREE.Box3, fovDegrees: number, aspect: number): ScoredView {
  const target = boxCenter(box);
  const distance = Math.max(1.4, fitDistance(box.getSize(new THREE.Vector3()), fovDegrees, aspect));
  const reach = box.clone().expandByScalar(0.02);
  const samples: { point: THREE.Vector3; normal: THREE.Vector3; area: number }[] = [];
  for (const mesh of subject) {
    eachTriangle(mesh, (a, b, c) => {
      const normal = new THREE.Vector3().subVectors(b, a).cross(D.subVectors(c, a));
      const area = normal.length() / 2;
      if (area < 0.01) return;
      normal.normalize();
      // Several points per triangle: one tap in front of the middle should not hide a whole wall.
      for (const [i, j, k] of SPOTS) {
        const point = new THREE.Vector3().addScaledVector(a, i / 6).addScaledVector(b, j / 6).addScaledVector(c, k / 6);
        if (reach.containsPoint(point)) samples.push({ point, normal, area: area / SPOTS.length });
      }
    });
  }
  samples.sort((a, b) => b.area - a.area);
  samples.length = Math.min(samples.length, 48);
  // At best about half of a box faces the camera at once.
  const whole = samples.reduce((sum, s) => sum + s.area, 0) / 2 || 1;

  const tris = occluders(root, target, distance);
  let best = { score: -Infinity, seen: 0, direction: new THREE.Vector3(0.58, 0.9, 0.68).normalize() };
  for (const elevation of ELEVATIONS) {
    for (let step = 0; step < HEADINGS; step++) {
      const heading = step * ((Math.PI * 2) / HEADINGS);
      const direction = new THREE.Vector3(Math.cos(heading) * Math.cos(elevation), Math.sin(elevation), Math.sin(heading) * Math.cos(elevation));
      const eye = target.clone().addScaledVector(direction, distance);
      let seen = 0;
      for (const s of samples) {
        const toEye = D.subVectors(eye, s.point);
        const length = toEye.length();
        const facing = toEye.divideScalar(length).dot(s.normal);
        if (facing > 0.15 && !blocked(tris, s.point, toEye, length)) seen += s.area * facing;
      }
      // A mid-height view shows the most of the room around the subject; use it when it costs little.
      const score = seen / whole - Math.abs(elevation - 0.6) * 0.12;
      if (score > best.score) best = { score, seen, direction };
    }
  }
  return { position: target.clone().addScaledVector(best.direction, distance), target, seen: Math.min(1, best.seen / whole) };
}
