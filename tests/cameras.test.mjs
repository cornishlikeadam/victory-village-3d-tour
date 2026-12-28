import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLayout } from '../src/tower/layout.ts';
import { holds } from '../src/tower/commons.ts';
import { CAMERA_AREAS, MAX_MINE, MAX_WALL, PITCH, ZOOM, cameraFor, hangHeight, listCameras, nudge, readCameras, startWall, sweep, walkerAt, walkersOf, whereIs } from '../src/cameras/cameras.ts';
import { footprint, partsOf } from '../src/tower/pieces.ts';
import { readPad } from '../src/pad/state.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
const roster = read('journeyRooms.json').rooms;
const layouts = ['surf', 'sail', 'sand'].map((b) => buildLayout(b, roster, read('towerModels.json')));
const all = layouts.flatMap(listCameras);
const floorOf = (c) => layouts.find((l) => l.building === c.building).floors.find((f) => f.level === c.floor);

test('every building has cameras in every kind of area it holds, each with its own id', () => {
  assert.equal(new Set(all.map((c) => c.id)).size, all.length);
  for (const b of ['surf', 'sail', 'sand']) for (const a of CAMERA_AREAS.filter((x) => x !== 'parking' || b === 'sail')) assert.ok(all.some((c) => c.building === b && c.area === a), `${b} ${a}`);
  for (const l of layouts) for (const f of l.floors) assert.ok(all.some((c) => c.building === l.building && c.floor === f.level), `${l.building} ${f.level}`);
});
test('no camera hangs in an apartment', () => {
  for (const c of all) for (const r of floorOf(c).rooms) assert.ok(!holds({ x0: r.x - r.width / 2, x1: r.x + r.width / 2, z0: r.z - r.depth / 2, z1: r.z + r.depth / 2 }, c.x, c.z, 0.05), `${c.id} in ${r.number}`);
});
test('names say where a camera is, and no two on one floor share one', () => {
  for (const l of layouts) for (const f of l.floors) {
    const names = all.filter((c) => c.building === l.building && c.floor === f.level).map((c) => c.name);
    assert.equal(new Set(names).size, names.length, `${l.building} ${f.level}: ${names.join('; ')}`);
  }
});
test('the first wall goes through all three buildings', () => {
  const wall = startWall(all);
  assert.equal(wall.length, MAX_WALL);
  assert.equal(new Set(wall).size, MAX_WALL);
  for (const b of ['surf', 'sail', 'sand']) assert.equal(wall.filter((id) => id.startsWith(b)).length, 3);
});
test('turning stays within its limits, and closer in turns more finely', () => {
  const from = { yaw: 3, pitch: 0.2, zoom: 1 };
  const far = nudge(from, 2, 9, 99);
  assert.ok(far.pitch <= PITCH[1] && far.zoom <= ZOOM[1] && Math.abs(far.yaw) <= Math.PI);
  assert.ok(Math.abs(nudge({ ...from, yaw: 0, zoom: 4 }, 0.4, 0).yaw) < 0.11);
  assert.ok(Math.abs(sweep({ yaw: 0, pitch: 0, zoom: 1 }, 'surf-1-court', 500).yaw) <= 0.3);
});
test('the people keep to the floor and turn round at the end', () => {
  for (const l of layouts) for (const f of l.floors) for (const w of walkersOf(f)) {
    assert.ok(w.length > 1.4);
    for (const t of [0, 3.3, 71]) {
      const p = walkerAt(w, t);
      assert.ok(f.zones.some((z) => holds(z, p.x, p.z, -0.05)), `${l.building} ${f.level}`);
    }
  }
});
test('saved settings survive a reload, and damaged ones are dropped', () => {
  const mine = { id: 'my-1', name: 'Front desk', building: 'surf', floor: 1, x: 1, y: 2.4, z: 3, yaw: 0, pitch: 0.2, zoom: 1, area: 'lobbies', outdoors: false, mine: true };
  const good = { angles: { 'surf-1-162': { yaw: 1, pitch: 0.3, zoom: 2, still: true } }, saved: [{ id: 'angle-1', cameraId: 'surf-1-162', name: 'Door', yaw: 1, pitch: 0.3, zoom: 2 }], mine: [mine], wall: ['my-1', 'surf-1-162'], made: 5 };
  assert.deepEqual(readCameras(JSON.parse(JSON.stringify(good))), good);
  assert.deepEqual(readCameras('nonsense'), { angles: {}, saved: [], mine: [], wall: null, made: 0 });
  const bad = readCameras({ angles: { x: 1, 'surf-1-162': { yaw: 'a' } }, saved: [null, {}], mine: [{ ...mine, x: 1e9 }, { ...mine, building: 'moon' }, ...Array.from({ length: 40 }, (_, i) => ({ ...mine, id: `my-${i + 2}` }))], wall: [3, '<b>', 'surf-1-162', 'surf-1-162'] });
  assert.deepEqual(bad.angles, {});
  assert.deepEqual(bad.saved, []);
  assert.equal(bad.mine.length, MAX_MINE);
  assert.deepEqual(bad.wall, ['surf-1-162']);
});
test('a pad panel keeps its cameras, and one that follows looks at the selected floor', () => {
  const pad = readPad({ panels: [{ id: 'p1', kind: 'cameras', x: 0, y: 0, w: 500, h: 400, link: null, focus: { building: 'surf', floor: 3, roomId: null }, cams: ['surf-1-162', 7, 'a b', 'sail-1-101', 'x-1', 'x-2', 'x-3'] }] }, roster);
  assert.deepEqual(pad.panels[0].cams, ['surf-1-162', 'sail-1-101', 'x-1', 'x-2']);
  const c = cameraFor(all, 'surf', 3);
  assert.deepEqual([c.building, c.floor], ['surf', 3]);
});
test('cameras draw every apartment shut and never load what is inside', () => {
  const engine = readFileSync(new URL('../src/cameras/engine.ts', import.meta.url), 'utf8');
  assert.match(engine, /new TowerWorld\(layout, true, true\)/);
  assert.doesNotMatch(engine, /loadBakedRooms|setModels/);
});
test('no camera hangs inside a machine or a shelf', () => {
  for (const c of all.filter((o) => o.placeId && !o.outdoors)) {
    const place = floorOf(c).commons.find((p) => p.id === c.placeId);
    for (const p of place.pieces) if (partsOf(p).some((s) => s.y + s.h / 2 > 1.7)) assert.ok(!holds(footprint(p), c.x, c.z, -0.05), `${c.id} in ${p.kind}`);
  }
});
test('a camera anyone hangs, or one suggested, stays out of the rooms above it', () => {
  const inside = (l, level, x, y, z) => l.floors.some((f, i) => {
    const up = y - (i - l.floors.findIndex((o) => o.level === level)) * 3.3;
    return up > -0.3 && up < 2.8 && f.rooms.some((r) => Math.abs(r.x - x) < r.width / 2 && Math.abs(r.z - z) < r.depth / 2);
  });
  for (const c of all) assert.ok(!inside(layouts.find((l) => l.building === c.building), c.floor, c.x, c.y, c.z), c.id);
  for (const l of layouts) for (const f of l.floors) for (const c of f.commons.filter((o) => o.outdoor && o.kind !== 'passage' && o.kind !== 'parking')) for (const r of c.rects) {
    for (let x = r.x0; x <= r.x1; x += 0.7) for (let z = r.z0; z <= r.z1; z += 0.7) {
      if (f.rooms.some((o) => Math.abs(o.x - x) < o.width / 2 && Math.abs(o.z - z) < o.depth / 2)) continue;
      assert.ok(!inside(l, f.level, x, hangHeight(l, f.level, x, z, true), z), `${c.id} ${x} ${z}`);
    }
  }
});
test('a removed camera never lends its number to a new one', () => {
  const kept = readCameras({ mine: [], made: 3 });
  assert.equal(kept.made, 3);
  assert.equal(readCameras({ mine: [{ id: 'my-7', name: 'A', building: 'surf', floor: 1, x: 1, y: 2, z: 3, yaw: 0, pitch: 0, zoom: 1, area: 'halls' }] }).made, 7);
});
test('pictures of guessed places say so', () => {
  for (const c of all) assert.equal(whereIs(c).includes('a guess'), Boolean(c.placeId && floorOf(c).commons.find((p) => p.id === c.placeId).source === 'guess'), c.id);
  assert.ok(all.some((c) => c.guess));
});
