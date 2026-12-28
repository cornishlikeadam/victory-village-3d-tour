import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { itemise } from '../src/room-tools/arrange/itemise.ts';
import { prepareModel } from '../src/finish-studio/studio.ts';
import { arrangedRoom } from '../src/room-tools/arrange/room.ts';
import { findProblems, footprintCorners, placeFootprint } from '../src/room-tools/arrange/layout.ts';

const packs = JSON.parse(readFileSync(new URL('../src/data/renderPacks.json', import.meta.url), 'utf8'));
const files = [...new Set(Object.values(packs).map((p) => p.glbPath).filter(Boolean))]
  .map((path) => ({ path, url: new URL(`../public${path}`, import.meta.url) })).filter(({ url }) => existsSync(url));
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
// Node has no images; the furniture's shape is all that matters here.
globalThis.self ??= globalThis;
loader.register((parser) => { parser.loadTexture = async () => new THREE.Texture(); return { name: 'no-images' }; });
async function open(url) {
  const bytes = readFileSync(url);
  const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return prepareModel(itemise(scene)).root;
}
const boxOf = (nodes) => nodes.reduce((box, node) => box.union(new THREE.Box3().setFromObject(node, true)), new THREE.Box3());
const near = (a, b, within, text) => assert.ok(Math.abs(a - b) <= within, `${text}: ${a} is not ${b}`);

test('every room model reads as a floor plan, and a move lands where the plan says, mirrored or not', async () => {
  assert.ok(files.length > 20);
  for (const { path, url } of files) {
    const building = /surf/.test(path) ? 'surf' : /sail/.test(path) ? 'sail' : 'sand';
    const root = await open(url);
    const started = performance.now();
    const room = arrangedRoom(root, building);
    const took = performance.now() - started;
    if (process.env.SHOW) console.log(path.split('/').pop(), `${took.toFixed(0)} ms`, room.pieces.length, 'pieces', room.plan.fixed.length, 'fixed', Object.values(room.plan.bounds).map((n) => n.toFixed(2)).join(' '));
    const { openPlan } = room;
    assert.ok(room.plan.pieces.length >= 3, path);
    assert.equal(findProblems(room.plan, {}).length, 0, path);
    assert.equal(findProblems(openPlan, {}).length, 0, `${path} unlocked`);
    // Locked, only loose furniture is offered. Unlocked, the whole kitchen and bathroom are too.
    assert.ok(room.plan.pieces.every(({ builtIn }) => !builtIn), path);
    const kinds = new Set(openPlan.pieces.filter(({ builtIn }) => builtIn).map(({ kind }) => kind));
    for (const kind of ['Fridge', 'KitchenSink', 'Toilet', 'Shower', 'Vanity', 'Mirror']) assert.ok(kinds.has(kind), `${path} has no ${kind}`);
    const { minX, maxX, minZ, maxZ } = room.plan.bounds;
    for (const print of room.plan.pieces) assert.ok(print.x > minX && print.x < maxX && print.z > minZ && print.z < maxZ, `${path} ${print.id} starts outside`);

    const before = room.pieces.map((piece) => boxOf(piece.nodes));
    const move = { dx: 0.4, dz: -0.3, turn: Math.PI / 2 };
    room.apply(Object.fromEntries(room.pieces.map((piece) => [piece.id, move])));
    room.pieces.forEach((piece, i) => {
      const box = boxOf(piece.nodes), corners = footprintCorners(placeFootprint(openPlan.pieces[i], move));
      if (openPlan.pieces[i].angle === 0) {
        near(box.min.x, Math.min(...corners.map((c) => c.x)), 0.003, `${path} ${piece.id}`);
        near(box.max.z, Math.max(...corners.map((c) => c.z)), 0.003, `${path} ${piece.id}`);
      }
      near(box.min.y, before[i].min.y, 0.001, `${path} ${piece.id} left the floor`);
    });
    room.restore();
    room.pieces.forEach((piece, i) => {
      const box = boxOf(piece.nodes);
      assert.ok(box.min.distanceTo(before[i].min) < 1e-6 && box.max.distanceTo(before[i].max) < 1e-6, `${path} ${piece.id} did not go back`);
    });
  }
});

test('taking a room apart loses nothing and leaves the loaded file alone', async () => {
  const triangles = (root) => { let n = 0; root.traverse((m) => { if (m.isMesh) n += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3; }); return n; };
  for (const { path, url } of files) {
    const bytes = readFileSync(url);
    const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    const had = triangles(scene), box = new THREE.Box3().setFromObject(scene, true);
    const root = itemise(scene);
    assert.equal(triangles(root), had, path);
    assert.equal(triangles(scene), had, `${path} source changed`);
    assert.equal(itemise(scene), root, 'the same file is taken apart once');
    const now = new THREE.Box3().setFromObject(root, true);
    assert.ok(now.min.distanceTo(box.min) < 1e-4 && now.max.distanceTo(box.max) < 1e-4, path);
    const names = root.children.map(({ name }) => name).filter((name) => name.startsWith('Fixture_'));
    assert.equal(new Set(names).size, names.length, `${path} has two of one name`);
  }
});

test('a piece turns the way the plan draws it', () => {
  const root = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2));
  floor.name = floor.userData.name = 'Floor';
  const mirror = new THREE.Group();
  mirror.scale.x = -1;
  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 0.6).translate(0, 0.35, 0));
  desk.name = desk.userData.name = 'Desk_1';
  desk.position.set(1, 0, 0.5);
  mirror.add(desk);
  root.add(floor, mirror);
  const room = arrangedRoom(root, 'sand');
  near(room.plan.pieces[0].x, -1, 1e-6, 'x');
  const move = { dx: 0.2, dz: 0.1, turn: Math.PI / 6 };
  room.apply({ Desk_1: move });
  const box = boxOf([desk]), corners = footprintCorners(placeFootprint(room.plan.pieces[0], move));
  near(box.min.x, Math.min(...corners.map((c) => c.x)), 1e-6, 'left');
  near(box.max.z, Math.max(...corners.map((c) => c.z)), 1e-6, 'front');
  // The same mesh corner must be the furthest one, or the turn went the wrong way round.
  const far = new THREE.Vector3(-0.6, 0, 0.3).applyMatrix4(desk.matrixWorld);
  assert.ok(corners.some((c) => Math.hypot(c.x - far.x, c.z - far.z) < 1e-6));
  assert.deepEqual(desk.position.toArray(), [1, 0, 0.5]);
});

test('the room ends at its walls, not at the doorway floor, and keeps its alcoves', () => {
  const slab = (x0, x1, z0, z1) => new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const add = (root, name, geometry) => { const mesh = new THREE.Mesh(geometry); mesh.name = mesh.userData.name = name; root.add(mesh); };
  const root = new THREE.Group();
  add(root, 'Floor', slab(-3, 3, -3, 3));
  add(root, 'Floor_Entry', slab(-0.5, 0.5, 3, 3.3));
  add(root, 'Floor_Alcove', slab(3, 4.5, 0, 1));
  add(root, 'Wall_Back', new THREE.BoxGeometry(6, 1.6, 0.2).translate(0, 0.8, -2.9));
  add(root, 'Desk_1', new THREE.BoxGeometry(1.2, 0.7, 0.6).translate(0, 0.35, 0));
  const { bounds, onFloor } = arrangedRoom(root, 'sand').plan;
  near(bounds.minZ, -2.8, 0.06, 'back wall');
  near(bounds.maxZ, 3, 0.06, 'doorway');
  near(bounds.maxX, 4.5, 0.06, 'alcove');
  assert.ok(onFloor(4, 0.5) && !onFloor(4, 2));
});
