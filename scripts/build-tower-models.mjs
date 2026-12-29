// Bake small versions of the real room GLBs for the see-through building.
//
// The Suite's 126 room files are only 23 different models, so each different
// model is baked once and drawn many times. A baked room keeps the real layout,
// furniture and colours; it only has fewer triangles, its colours stored per
// vertex, and soft shading (ambient occlusion) worked out in advance.
//
//   node --experimental-strip-types scripts/build-tower-models.mjs <suite-root>
//
// Reads the Suite and uses the mesh tools already installed there. Writes
// public/tower/*.bin and src/data/towerModels.json in this repo only.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const suiteArg = process.argv[2];
if (!suiteArg) {
  console.error('Usage: node --experimental-strip-types scripts/build-tower-models.mjs <suite-root>');
  process.exit(2);
}
const suite = resolve(suiteArg);
// Optional: rebuild one building and keep the others exactly as they are, e.g. `... <suite-root> surf`.
const only = process.argv[3];
const tour = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fromSuite = createRequire(join(suite, 'package.json'));
const load = (name) => import(pathToFileURL(fromSuite.resolve(name)).href);
const interop = (mod, key) => mod[key] ?? mod.default?.[key];

globalThis.self = globalThis; // GLTFLoader looks for a browser global
const THREE = await load('three');
const { GLTFLoader } = await import(pathToFileURL(join(suite, 'node_modules/three/examples/jsm/loaders/GLTFLoader.js')).href);
const { MeshoptDecoder } = await import(pathToFileURL(join(suite, 'node_modules/three/examples/jsm/libs/meshopt_decoder.module.js')).href);
const meshopt = await load('meshoptimizer');
const MeshoptSimplifier = interop(meshopt, 'MeshoptSimplifier');
const MeshoptEncoder = interop(meshopt, 'MeshoptEncoder');
const { MeshBVH } = await load('three-mesh-bvh');
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
MeshoptSimplifier.useExperimentalFeatures = true; // needed for 'Prune'

const json = (path) => JSON.parse(readFileSync(join(tour, path), 'utf8'));
const packs = json('src/data/renderPacks.json');
const colours = json('src/data/modelColors.json').colors;
const roster = json('src/data/journeyRooms.json').rooms;

const BACKDROP = /backdrop|ground_plane/i;
/** Walls and glazing are baked apart, so the building can see through them. */
const isWall = (mesh, material) => /^Mat_(Wall|Window)/i.test(material.name) && !/microwave|cap_white_furn/i.test(mesh.name);
const MAX_EDGE = { solid: 0.6, walls: 0.9 };   // metres; long faces are split so shading has somewhere to live
const ERROR = { solid: 0.012, walls: 0.02 };    // metres a surface may move when triangles are removed (wall bevels go)
const SLIVER = 0.12;                            // metres; strips thinner than this are not worth splitting
const RAYS = 72;
const REACH = 1.7;                              // metres; how far away something can still cast soft shade

const cosineRays = Array.from({ length: RAYS }, (_, i) => {
  const u = (i + 0.5) / RAYS;
  const phi = i * Math.PI * (3 - Math.sqrt(5));
  const r = Math.sqrt(u);
  return new THREE.Vector3(Math.cos(phi) * r, Math.sin(phi) * r, Math.sqrt(1 - u));
});

async function parse(file) {
  const bytes = readFileSync(file);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
}
// Surf, Sail and flipped Sand rooms are kept in this repo; every other room file belongs to the Suite.
const glbOf = (roomNumber) => join(/^[23]/.test(roomNumber) || packs[roomNumber].mirrorOf ? tour : suite, 'public', packs[roomNumber].glbPath ?? `${packs[roomNumber].dir}/${packs[roomNumber].glbFile}`);
// Repairs misplaced parts in Sand files. src/arrange/mend.ts is not in this repo yet, so Sand
// cannot be rebuilt from a fresh clone. Surf and Sail do not need it.
const { mendRoom, SPARE_ROOM, strayParts } = only === 'surf' || only === 'sail' ? { strayParts: () => [] } : await import('../src/arrange/mend.ts');
const spare = SPARE_ROOM && (await parse(glbOf(SPARE_ROOM))).scene;

/** Every mesh of a room as plain world-space triangles, plus the hash that says which rooms are the same model. */
async function readRoom(file) {
  const gltf = await parse(file);
  if (strayParts(gltf.scene).length) mendRoom(gltf.scene, spare);
  gltf.scene.updateMatrixWorld(true);
  const pieces = [];
  const hash = createHash('md5');
  let door = null;
  gltf.scene.traverse((object) => {
    if (!door && /^Door_.*(Front|Entry)/i.test(object.name) && !/Handle|Inset/.test(object.name)) door = object.getWorldPosition(new THREE.Vector3());
    if (!object.isMesh || BACKDROP.test(object.name)) return;
    const source = object.geometry;
    const count = source.attributes.position.count;
    const positions = new Float32Array(count * 3);
    const p = new THREE.Vector3();
    const box = new THREE.Box3();
    for (let i = 0; i < count; i++) {
      p.fromBufferAttribute(source.attributes.position, i).applyMatrix4(object.matrixWorld);
      p.toArray(positions, i * 3);
      box.expandByPoint(p);
    }
    const indices = source.index ? Uint32Array.from(source.index.array) : Uint32Array.from({ length: count }, (_, i) => i);
    if (object.matrixWorld.determinant() < 0) for (let i = 0; i < indices.length; i += 3) [indices[i], indices[i + 1]] = [indices[i + 1], indices[i]];
    const material = object.material;
    hash.update(`${count}|${material.name}|${[...box.min.toArray(), ...box.max.toArray()].map((v) => v.toFixed(2))}`);
    const base = colours[material.name];
    const colour = base ? new THREE.Color(base.hex) : material.color.clone();
    pieces.push({ name: `${object.name}#${pieces.length}`, positions, indices, colour, box, rough: material.roughness ?? 0.8, part: isWall(object, material) ? 'walls' : 'solid', glass: /window/i.test(material.name) });
  });
  return { key: hash.digest('hex').slice(0, 8), pieces, door };
}

/** Join vertices that sit on the same spot, so removing triangles cannot open a seam. */
function weld(positions, indices) {
  const seen = new Map();
  const out = [];
  const remap = new Uint32Array(positions.length / 3);
  for (let i = 0; i < remap.length; i++) {
    const key = `${Math.round(positions[i * 3] * 5000)},${Math.round(positions[i * 3 + 1] * 5000)},${Math.round(positions[i * 3 + 2] * 5000)}`;
    let at = seen.get(key);
    if (at === undefined) {
      at = out.length / 3;
      seen.set(key, at);
      out.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
    }
    remap[i] = at;
  }
  const index = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [remap[indices[i]], remap[indices[i + 1]], remap[indices[i + 2]]];
    if (a !== b && b !== c && a !== c) index.push(a, b, c);
  }
  return { positions: Float32Array.from(out), indices: Uint32Array.from(index) };
}

/** Split long triangle edges at their middle. The new corner sits exactly on the old edge, so nothing opens up. */
function subdivide(positions, indices, maxEdge) {
  const points = Array.from(positions);
  const middles = new Map();
  const length2 = (a, b) => (points[a * 3] - points[b * 3]) ** 2 + (points[a * 3 + 1] - points[b * 3 + 1]) ** 2 + (points[a * 3 + 2] - points[b * 3 + 2]) ** 2;
  const height = (a, b, c, longest) => {
    const [ux, uy, uz] = [0, 1, 2].map((k) => points[b * 3 + k] - points[a * 3 + k]);
    const [vx, vy, vz] = [0, 1, 2].map((k) => points[c * 3 + k] - points[a * 3 + k]);
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / Math.sqrt(longest);
  };
  const middle = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    let at = middles.get(key);
    if (at === undefined) {
      at = points.length / 3;
      for (let k = 0; k < 3; k++) points.push((points[a * 3 + k] + points[b * 3 + k]) / 2);
      middles.set(key, at);
    }
    return at;
  };
  const queue = [];
  for (let i = 0; i < indices.length; i += 3) queue.push([indices[i], indices[i + 1], indices[i + 2]]);
  const done = [];
  while (queue.length) {
    const [a, b, c] = queue.pop();
    const [ab, bc, ca] = [length2(a, b), length2(b, c), length2(c, a)];
    const longest = Math.max(ab, bc, ca);
    if (longest <= maxEdge * maxEdge || height(a, b, c, longest) < SLIVER) { done.push(a, b, c); continue; }
    if (longest === ab) { const m = middle(a, b); queue.push([a, m, c], [m, b, c]); }
    else if (longest === bc) { const m = middle(b, c); queue.push([a, b, m], [a, m, c]); }
    else { const m = middle(c, a); queue.push([a, b, m], [m, b, c]); }
  }
  return { positions: Float32Array.from(points), indices: Uint32Array.from(done) };
}

function bakeType(room) {
  const occluder = new THREE.BufferGeometry();
  const all = [];
  for (const piece of room.pieces) if (!piece.glass) for (const i of piece.indices) all.push(piece.positions[i * 3], piece.positions[i * 3 + 1], piece.positions[i * 3 + 2]);
  occluder.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(all), 3));
  const bvh = new MeshBVH(occluder);

  const ray = new THREE.Ray();
  const frame = new THREE.Matrix4();
  const up = new THREE.Vector3();
  const shade = (point, normal) => {
    up.set(Math.abs(normal.y) > 0.9 ? 1 : 0, Math.abs(normal.y) > 0.9 ? 0 : 1, 0);
    const x = new THREE.Vector3().crossVectors(up, normal).normalize();
    frame.makeBasis(x, new THREE.Vector3().crossVectors(normal, x), normal);
    let open = 0;
    for (const local of cosineRays) {
      ray.direction.copy(local).applyMatrix4(frame).normalize();
      ray.origin.copy(point).addScaledVector(normal, 0.006);
      const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, REACH);
      open += hit ? Math.pow(hit.distance / REACH, 0.8) : 1;
    }
    return open / RAYS;
  };

  const parts = {};
  const box = new THREE.Box3();
  for (const part of ['solid', 'walls']) {
    const vertices = new Map();
    const position = [];
    const normal = [];
    const colour = [];
    const rough = [];
    const index = [];
    for (const piece of room.pieces.filter((p) => p.part === part)) {
      box.union(piece.box);
      let mesh = weld(piece.positions, piece.indices);
      if (!mesh.indices.length) continue;
      // Small fittings can lose more detail than a wall can.
      const reach = piece.box.getSize(new THREE.Vector3()).length();
      const [simple] = MeshoptSimplifier.simplify(mesh.indices, mesh.positions, 3, 0, Math.min(ERROR[part], reach * 0.02 + 0.001), ['ErrorAbsolute', 'Prune']);
      if (!simple.length) continue;
      mesh = subdivide(mesh.positions, simple, MAX_EDGE[part]);
      const [a, b, c, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let i = 0; i < mesh.indices.length; i += 3) {
        a.fromArray(mesh.positions, mesh.indices[i] * 3);
        b.fromArray(mesh.positions, mesh.indices[i + 1] * 3);
        c.fromArray(mesh.positions, mesh.indices[i + 2] * 3);
        n.subVectors(b, a).cross(c.clone().sub(a));
        const area = n.length();
        if (area < 1e-9) continue;
        n.divideScalar(area);
        // Faces that point roughly the same way share a vertex and shade smoothly; corners stay crisp.
        const facing = [n.x, n.y, n.z].map((v) => Math.round(v * 1.45)).join('');
        for (const v of [mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]]) {
          const key = `${piece.name}|${v}|${facing}`;
          let at = vertices.get(key);
          if (at === undefined) {
            at = position.length / 3;
            vertices.set(key, at);
            position.push(mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]);
            normal.push(0, 0, 0);
            colour.push(piece.colour);
            rough.push(piece.rough);
          }
          normal[at * 3] += n.x * area;
          normal[at * 3 + 1] += n.y * area;
          normal[at * 3 + 2] += n.z * area;
          index.push(at);
        }
      }
    }
    parts[part] = { position, normal, colour, rough, index };
  }

  const size = box.getSize(new THREE.Vector3());
  const encoded = {};
  for (const [part, { position, normal, colour, rough, index }] of Object.entries(parts)) {
    const count = position.length / 3;
    // 16 bytes: position as fractions of the room box, normal and roughness, then colour with the soft shade in the last byte.
    const buffer = new ArrayBuffer(count * 16);
    const view = new DataView(buffer);
    const [p, n] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < count; i++) {
      p.fromArray(position, i * 3);
      n.fromArray(normal, i * 3).normalize();
      const open = shade(p, n);
      ['x', 'y', 'z'].forEach((axis, k) => {
        view.setUint16(i * 16 + k * 2, Math.round(((p[axis] - box.min[axis]) / size[axis]) * 65535), true);
        view.setInt8(i * 16 + 8 + k, Math.round(n[axis] * 127));
        const srgb = colour[i].clone().convertLinearToSRGB();
        view.setUint8(i * 16 + 12 + k, Math.round(Math.min(1, Math.max(0, [srgb.r, srgb.g, srgb.b][k])) * 255));
      });
      view.setInt8(i * 16 + 11, Math.round(Math.min(1, Math.max(0, rough[i])) * 127));
      view.setUint8(i * 16 + 15, Math.round(open * 255));
    }
    // Puts the triangles in a GPU-friendly order, rewrites the index in place and says where each vertex goes.
    const next = Uint32Array.from(index);
    const [remap, unique] = MeshoptEncoder.reorderMesh(next, true, true);
    const sorted = new Uint8Array(unique * 16);
    const raw = new Uint8Array(buffer);
    for (let i = 0; i < count; i++) if (remap[i] !== 0xffffffff) sorted.set(raw.subarray(i * 16, i * 16 + 16), remap[i] * 16);
    encoded[part] = {
      count: unique, indices: next.length,
      vertices: MeshoptEncoder.encodeVertexBuffer(sorted, unique, 16),
      triangles: MeshoptEncoder.encodeIndexBuffer(new Uint8Array(next.buffer), next.length, 4),
    };
  }
  return { box, encoded };
}

const types = new Map();
const skipped = [];
for (const room of roster) {
  if (!packs[room.roomNumber]?.glbFile || (only && room.building !== only)) continue;
  const file = glbOf(room.roomNumber);
  if (!existsSync(file)) { skipped.push(room.roomNumber); continue; }
  // Each estimate asset is already a canonical layout. Bounding boxes can
  // match even when accessible fixtures and other interior details differ.
  const estimate = packs[room.roomNumber].estimate;
  const read = estimate ? undefined : await readRoom(file);
  const key = estimate ? file : `${room.building}-${read.key}`;
  if (!types.has(key)) types.set(key, { building: room.building, room: read ?? await readRoom(file), rooms: [] });
  types.get(key).rooms.push(room.roomNumber);
}

mkdirSync(join(tour, 'public/tower'), { recursive: true });
const manifest = { $comment: 'Generated by scripts/build-tower-models.mjs from the Suite room GLBs. Do not hand-edit; run it again.', files: {}, types: {} };
const round = (v) => Math.round(v * 1000) / 1000;
if (only) {
  const old = json('src/data/towerModels.json');
  for (const [id, f] of Object.entries(old.files)) if (id !== only) manifest.files[id] = f;
  for (const [id, t] of Object.entries(old.types)) if (t.building !== only) manifest.types[id] = t;
}
for (const building of ['sand', 'sail', 'surf'].filter((b) => !only || b === only)) {
  const chunks = [];
  let offset = 0;
  const put = (bytes) => { chunks.push(Buffer.from(bytes)); const at = offset; offset += bytes.length; return [at, bytes.length]; };
  let triangles = 0;
  for (const type of [...types.values()].filter((t) => t.building === building)) {
    const { box, encoded } = bakeType(type.room);
    const id = type.rooms[0];
    const part = (p) => ({ vertices: p.count, indices: p.indices, v: put(p.vertices), i: put(p.triangles) });
    manifest.types[id] = {
      building, rooms: type.rooms,
      min: box.min.toArray().map(round), max: box.max.toArray().map(round),
      door: type.room.door ? [round(type.room.door.x), round(type.room.door.z)] : null,
      ...(packs[id].estimate ? { estimate: true } : {}),
      solid: part(encoded.solid), walls: part(encoded.walls),
    };
    const each = (encoded.solid.indices + encoded.walls.indices) / 3;
    triangles += each * type.rooms.length;
    console.log(`${id}: ${type.rooms.length} rooms, ${each} triangles (${encoded.walls.indices / 3} wall)`);
  }
  const bytes = Buffer.concat(chunks);
  writeFileSync(join(tour, `public/tower/${building}.bin`), bytes);
  manifest.files[building] = { path: `tower/${building}.bin`, bytes: bytes.length, v: createHash('sha256').update(bytes).digest('hex').slice(0, 10) };
  console.log(`${building}: ${(bytes.length / 1024).toFixed(0)} KB, ${triangles} triangles with every room drawn\n`);
}
writeFileSync(join(tour, 'src/data/towerModels.json'), `${JSON.stringify(manifest, null, 1)}\n`);
if (skipped.length) { console.error(`Missing from the Suite: ${skipped.join(', ')}`); process.exitCode = 1; }
