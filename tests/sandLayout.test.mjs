import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { buildLayout } from '../src/tower/layout.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
const roster = read('journeyRooms.json').rooms;
const packs = read('renderPacks.json');
const manifest = read('towerModels.json');
const sand = buildLayout('sand', roster, manifest);
const placed = sand.floors.flatMap((f) => f.rooms);

test('every Sand room is in the building with a model and a picture', () => {
  assert.equal(placed.length, 114);
  assert.deepEqual(placed.filter((r) => r.source !== 'model').map((r) => r.number), []);
  for (const { number } of placed) assert.ok(packs[number]?.glbFile && packs[number]?.dollhouseFile, number);
  for (const pack of Object.values(packs).filter((p) => p.mirrorOf)) {
    for (const file of [pack.glbFile, pack.dollhouseFile]) assert.ok(existsSync(new URL(`../public${pack.dir}/${file}`, import.meta.url)), file);
  }
});

test('Sand is a U: nothing stands in the courtyard, which is open to the east', () => {
  const [west, east, north, south] = [-19 - 0.6, 41, -18.8 + 9.6, 0 + 9.6];
  for (const r of placed) {
    const inside = r.x + r.width / 2 > west && r.x - r.width / 2 < east && r.z + r.depth / 2 > north + 0.5 && r.z - r.depth / 2 < south - 0.5;
    assert.ok(!inside, `${r.number} is in the courtyard`);
  }
});

test('Sand rooms do not overlap', () => {
  for (const { rooms } of sand.floors) rooms.forEach((a, i) => rooms.slice(i + 1).forEach((b) => {
    const x = Math.min(a.x + a.width / 2, b.x + b.width / 2) - Math.max(a.x - a.width / 2, b.x - b.width / 2);
    const z = Math.min(a.z + a.depth / 2, b.z + b.depth / 2) - Math.max(a.z - a.depth / 2, b.z - b.depth / 2);
    assert.ok(Math.min(x, z) < 0.3, `${a.number} and ${b.number} overlap by ${x.toFixed(2)} x ${z.toFixed(2)} m`);
  }));
});

test('a mirrored type has its door on the other side of the same box', () => {
  for (const [id, type] of Object.entries(manifest.types).filter(([, t]) => t.mirrored)) {
    const own = manifest.types[id.replace('-mirrored', '')];
    assert.deepEqual(type.min, own.min);
    assert.ok(Math.abs(type.door[0] + own.door[0] - own.min[0] - own.max[0]) < 0.01, id);
  }
});
