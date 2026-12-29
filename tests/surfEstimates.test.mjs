import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { TOUR_FLOORS } from '../src/data/tour3dPlan.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
const packs = read('renderPacks.json');
const manifest = read('towerModels.json');
// Worked out from photos and the floor plan, not from a scan.
const SAIL = ['2114', '2501', '2507', '2508', '2509', '2510', '2511', '2512', '2513', '2514', '2515'];
const roster = read('journeyRooms.json').rooms.filter((r) => r.building === 'surf');

test('every Surf room has an estimate whose files exist, and so do the 11 Sail rooms nobody scanned', () => {
  assert.equal(roster.length, 115);
  for (const { roomNumber } of roster) {
    const pack = packs[roomNumber];
    assert.equal(pack?.estimate, true, roomNumber);
    for (const path of [pack.glbPath, `${pack.dir}/${pack.dollhouseFile}`]) assert.ok(existsSync(new URL(`../public${path}`, import.meta.url)), path);
  }
  const numbers = new Set(roster.map((r) => r.roomNumber));
  assert.deepEqual(Object.keys(packs).filter((n) => packs[n].estimate && !numbers.has(n)).sort(), SAIL);
});

test('every Sail room has a 3D file, a cutaway and a plan picture that exist', () => {
  const sail = read('journeyRooms.json').rooms.filter((r) => r.building === 'sail');
  assert.equal(sail.length, 66);
  for (const { roomNumber } of sail) {
    const pack = packs[roomNumber];
    assert.ok(pack?.planFile, roomNumber);
    for (const path of [pack.glbPath, `${pack.dir}/${pack.dollhouseFile}`, `${pack.dir}/${pack.planFile}`]) assert.ok(existsSync(new URL(`../public${path}`, import.meta.url)), path);
  }
});

test('the building shows each Surf room once, marked as an estimate', () => {
  const types = Object.values(manifest.types).filter((t) => t.building === 'surf');
  assert.ok(types.every((t) => t.estimate));
  assert.deepEqual(types.flatMap((t) => t.rooms).sort(), roster.map((r) => r.roomNumber).sort());
  assert.deepEqual(Object.values(manifest.types).filter((t) => t.building !== 'surf' && t.estimate).flatMap((t) => t.rooms).sort(), SAIL);
});

test('each baked Surf model uses the same GLB as every room assigned to it', () => {
  const types = Object.values(manifest.types).filter((t) => t.building === 'surf');
  for (const type of types) {
    assert.equal(new Set(type.rooms.map((n) => packs[n].glbPath)).size, 1, type.rooms.join(', '));
  }
});

test('a Surf estimate has the bed count its plan tag gives', () => {
  const beds = { suite: 4, deep: 4, deepmix: 4, step: 4, roll: 4, double: 2, studio: 1, transfer: 1 };
  const plan = new Map(TOUR_FLOORS.filter((f) => f.building === 'surf').flatMap((f) => f.units.map((u) => [u.id, u.planType])));
  const wrong = [];
  for (const { roomNumber } of roster) {
    const kind = packs[roomNumber].glbFile.split('-')[0];
    const tag = plan.get(roomNumber) ?? '';
    const want = /^STUDIO/.test(tag) ? 1 : Number(tag[0]);
    if (beds[kind] !== want) wrong.push(`${roomNumber} ${kind} vs ${tag}`);
  }
  assert.deepEqual(wrong, []);
});

test('only estimated rooms can be listed as checked', () => {
  const numbers = new Set([...roster.map((r) => r.roomNumber), ...SAIL]);
  assert.deepEqual(read('surfChecks.json').checked.filter((n) => !numbers.has(n)), []);
});

test('furniture stands inside the rooms of every Surf model, not in one corner', () => {
  // Reads the mattress positions stored in each GLB. An export that loses placement stacks them all at 0,0.
  for (const path of new Set(roster.map((r) => packs[r.roomNumber].glbPath))) {
    const bytes = readFileSync(new URL(`../public${path}`, import.meta.url));
    const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    const span = (node, parent) => {
      const scale = node.scale ?? [1, 1, 1];
      const at = node.translation ?? [0, 0, 0];
      const position = gltf.accessors[gltf.meshes[node.mesh].primitives[0].attributes.POSITION];
      const unit = position.normalized ? { 5122: 32767, 5120: 127, 5123: 65535, 5121: 255 }[position.componentType] : 1;
      const [, y, , w] = node.rotation ?? [0, 0, 0, 1];
      const [sin, cos] = [2 * y * w, 1 - 2 * y * y]; // pieces only turn about the vertical axis
      const corners = [position.min, position.max].flatMap((a) => [position.min, position.max].map((b) => {
        const [x, z] = [(a[0] / unit) * scale[0], (b[2] / unit) * scale[2]];
        return [x * cos + z * sin + at[0] + (parent?.translation?.[0] ?? 0), z * cos - x * sin + at[2] + (parent?.translation?.[2] ?? 0)];
      }));
      return [0, 1].map((i) => [Math.min(...corners.map((c) => c[i])), Math.max(...corners.map((c) => c[i]))]);
    };
    const [wallX, wallZ] = span(gltf.nodes.find((n) => n.name === 'Estimate_Mat_Wall_Cream'));
    // Each bed is its own movable piece, so join the spans of all the mattresses.
    const mattresses = gltf.nodes.filter((n) => /^Piece_Bed_\d+$/.test(n.name))
      .map((bed) => span(bed.children.map((i) => gltf.nodes[i]).find((n) => /Mat_Navy_Mattress$/.test(n.name)), bed));
    assert.ok(mattresses.length, `${path}: no bed pieces`);
    const [bedX, bedZ] = [0, 1].map((i) => [Math.min(...mattresses.map((m) => m[i][0])), Math.max(...mattresses.map((m) => m[i][1]))]);
    assert.ok(bedX[0] > wallX[0] && bedX[1] < wallX[1] && bedZ[0] > wallZ[0] && bedZ[1] < wallZ[1], `${path}: beds outside the walls`);
    const beds = { studio: 1, transfer: 1 }[path.split('/').pop().split('-')[0]] ?? 2;
    assert.ok(beds === 1 ? bedX[1] - bedX[0] > 1.5 : bedX[1] - bedX[0] > 3, `${path}: beds are piled together`);
  }
});
