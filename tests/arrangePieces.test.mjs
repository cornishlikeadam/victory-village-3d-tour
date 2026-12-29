import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { prepareModel } from '../src/finish-studio/studio.ts';
import { findPieces, findStrays } from '../src/room-tools/arrange/pieces.ts';

// Node lists read from every different room model on the site. A leading space per
// level of nesting, "*" for a node with a mesh, "?" for one with no name.
const lists = JSON.parse(readFileSync(new URL('./fixtures/arrange-nodes.json', import.meta.url), 'utf8'));
const packs = JSON.parse(readFileSync(new URL('../src/data/renderPacks.json', import.meta.url), 'utf8'));
const FIXED = /door|wall|win(dow)?_|floor|bath|shower|kitchen|closet|stove|backdrop|grabbar|threshold/i;

/** Builds what GLTFLoader would: the file's name in userData, dots stripped from `name`. */
function build(nodes) {
  const root = new THREE.Group();
  const open = [root];
  for (const line of nodes) {
    const depth = line.length - line.trimStart().length;
    const isMesh = line.endsWith('*');
    const name = line.trim().replace(/\*$/, '');
    const node = isMesh ? new THREE.Mesh() : new THREE.Object3D();
    if (name !== '?') { node.userData.name = name; node.name = name.replaceAll('.', ''); }
    open[depth].add(node);
    open[depth + 1] = node;
  }
  return root;
}
const list = (file) => lists.find((l) => l.files.some((f) => f.endsWith(file)));
const pieces = (file) => findPieces(build(list(file).nodes), list(file).building);
const tally = (found) => found.reduce((all, p) => ({ ...all, [p.kind]: (all[p.kind] ?? 0) + 1 }), {});

test('the saved node lists cover every room model on the site', () => {
  const saved = new Set(lists.flatMap((l) => l.files));
  for (const { glbPath } of Object.values(packs)) if (glbPath) assert.ok(saved.has(glbPath), glbPath);
});

test('every Sand and Sail model has furniture to move, and nothing fixed is offered', () => {
  for (const { files, building, nodes } of lists) {
    if (building === 'surf') continue;
    const root = build(nodes);
    const found = findPieces(root, building);
    assert.ok(found.some((p) => p.kind === 'bed') && found.some((p) => p.kind === 'desk'), files[0]);
    assert.equal(new Set(found.map((p) => p.id)).size, found.length, `${files[0]}: ids repeat`);
    assert.equal(new Set(found.map((p) => p.label)).size, found.length, `${files[0]}: labels repeat`);
    for (const piece of found) assert.doesNotMatch(piece.id, FIXED);
    // Everything left behind belongs to the building.
    const taken = new Set(found.flatMap((p) => p.nodes));
    const left = (node) => {
      if (taken.has(node)) return;
      const { name } = node.userData;
      if (name && !/^Mirror(ed|_Pivot)$/.test(name)) assert.match(name, FIXED, files[0]);
      node.children.forEach(left);
    };
    root.children.forEach(left);
  }
});

test('known rooms have the furniture they should', () => {
  assert.deepEqual(tally(pieces('Sand_1102_Clean.glb')), { bed: 1, table: 1, chair: 3, 'coffee-table': 1, desk: 1, dresser: 1, loveseat: 1, 'media-stand': 1 });
  assert.deepEqual(tally(pieces('Sand_1103_Clean.glb')), { armchair: 1, stool: 2, bed: 4, chair: 8, desk: 4, table: 1, 'media-stand': 1, sofa: 1 });
  assert.deepEqual(tally(pieces('Sail_2206_Clean.glb')), { bed: 4, chair: 4, 'coffee-table': 1, desk: 4, loveseat: 1, 'media-stand': 1, nightstand: 4, 'side-table': 2, sofa: 1, wardrobe: 4 });
  assert.deepEqual(tally(pieces('Sail_2512_Clean.glb')), { bed: 2, chair: 6, 'coffee-table': 1, desk: 2, loveseat: 1, 'media-stand': 1, nightstand: 2, sofa: 1, table: 1, wardrobe: 2 });
});

test('a mirrored room has the same pieces as the room it mirrors', () => {
  for (const room of ['1101', '1103', '1113', '1125', '1127']) {
    assert.deepEqual(pieces(`Sand_${room}_Mirrored.glb`).map((p) => p.id), pieces(`Sand_${room}_Clean.glb`).map((p) => p.id));
  }
});

test('a mirrored Sail room has the same pieces as the room it mirrors', () => {
  for (const [flip, own] of [['2115', '2106'], ['2215', '2206'], ['2114', '2501']]) {
    assert.deepEqual(pieces(`Sail_${flip}_Clean.glb`).map((p) => p.id).sort(), pieces(`Sail_${own}_Clean.glb`).map((p) => p.id).sort());
  }
});

test('bedding travels with its bed and a chair is its own piece', () => {
  const found = pieces('Sand_1103_Clean.glb');
  const bed = found.find((p) => p.id === 'Bed_Room_C');
  assert.equal(bed.label, 'Bed, room C');
  // A Sand or Sail bed is one mesh, mattress included.
  assert.ok(bed.nodes[0].isMesh);
  const sail = pieces('Sail_2106_Clean.glb').find((p) => p.id === 'SailBed_1');
  assert.ok(sail.nodes[0].isMesh);
  assert.equal(found.find((p) => p.id === 'Chair_Room_C').nodes[0].parent, bed.nodes[0].parent);
});

test('Surf pieces are read from their Piece_ names only', () => {
  const root = build(['Piece_Bed_1', ' Mat_Navy_Mattress*', ' Mat_Sail_Black_Metal*', 'Piece_Bed_2*', 'Piece_Coffee_1', 'Piece_Floor_Lamp_1', 'Piece_FloorLamp_1*', 'Estimate_Mat_Sail_Walnut*', 'Door_Front_Entry']);
  assert.deepEqual(findPieces(root, 'surf').map(({ id, label, kind }) => ({ id, label, kind })), [
    { id: 'Piece_Bed_1', label: 'Bed 1', kind: 'bed' },
    { id: 'Piece_Bed_2', label: 'Bed 2', kind: 'bed' },
    { id: 'Piece_Coffee_1', label: 'Coffee table', kind: 'coffee-table' },
    { id: 'Piece_FloorLamp_1', label: 'Floor lamp', kind: 'floor-lamp' },
  ]);
  // Models merged by material have no separate furniture, so nothing is offered rather than half a bed.
  assert.deepEqual(findPieces(build(['Estimate_Mat_Navy_Mattress*', 'Estimate_Mat_Sail_Walnut*']), 'surf'), []);
});

test('repeated names still get their own ids', () => {
  assert.deepEqual(findPieces(build(['Bed_1', 'Bed_1']), 'sand').map((p) => p.id), ['Bed_1', 'Bed_1~2']);
});

/* ---------- the real files, through the real loader ---------- */
await MeshoptDecoder.ready;
async function open(path) {
  const file = readFileSync(path);
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '');
  return prepareModel(scene).root;
}
const local = [...new Set(Object.values(packs).map((p) => p.glbPath))].filter(Boolean)
  .map((path) => ({ path, building: path.split('/')[2].split('-')[0], file: new URL(`../public${path}`, import.meta.url) }))
  .filter(({ file }) => existsSync(file));

test('prepared models keep the names the rules need, and every piece has a real size', async () => {
  assert.ok(local.some((m) => m.building === 'sand') && local.some((m) => m.building === 'sail'));
  for (const { path, building, file } of local) {
    const root = await open(file);
    const found = findPieces(root, building);
    if (building !== 'surf') assert.deepEqual(found.map((p) => p.id), pieces(path.split('/').pop()).map((p) => p.id), path);
    for (const bed of building === 'sail' ? found.filter((p) => p.kind === 'bed') : []) {
      const materials = [];
      bed.nodes[0].traverse((n) => { if (n.isMesh) materials.push(n.material.name); });
      assert.ok(materials.includes('Mat_Navy_Mattress'), `${path} ${bed.id} has no mattress: ${materials}`);
    }
    for (const piece of found) {
      const box = new THREE.Box3();
      for (const node of piece.nodes) box.expandByObject(node, true);
      const size = box.getSize(new THREE.Vector3());
      assert.ok(Math.min(size.x, size.z) > 0.25 && Math.max(size.x, size.z) < 2.6 && size.y < 2.2, `${path} ${piece.id} ${size.toArray()}`);
    }
  }
});

test('no room model has loose parts left at the origin', async () => {
  for (const { path, file } of local) {
    const strays = findStrays(await open(file)).length;
    assert.equal(strays, 0, path);
  }
});
