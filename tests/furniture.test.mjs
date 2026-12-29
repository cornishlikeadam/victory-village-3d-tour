import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KINDS, addUp, asCsv, asText, bedMismatches, bySource, countMaster, countNames, floorsOf, joinRooms, sourceText } from '../src/furniture/counts.ts';
import { makeDirectory } from '../src/pad/directory.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
const packs = read('renderPacks.json');
const directory = read('directory.json');
const file = read('furniture.json');
const units = makeDirectory(directory, read('journeyRooms.json').rooms, packs).units;
const rooms = joinRooms(file, units);
const same = (a, b) => assert.deepEqual(a, b);

test('all 295 rooms are counted, and beds match the directory in each', () => {
  assert.equal(rooms.length, 295);
  same(bedMismatches(rooms).map((r) => r.id), []);
  assert.equal(addUp(rooms).bed, 987);
  for (const b of ['sand', 'sail', 'surf']) assert.equal(addUp(rooms.filter((r) => r.building === b)).bed, directory.buildings[b].recordBeds);
});

test('rooms add up to floors, floors to buildings and buildings to the whole', () => {
  const sum = (list) => list.reduce((t, c) => Object.fromEntries(KINDS.map((k) => [k.id, t[k.id] + c[k.id]])), addUp([]));
  const buildings = ['sand', 'sail', 'surf'].map((b) => rooms.filter((r) => r.building === b));
  for (const on of buildings) {
    same(sum(floorsOf(on).map((f) => addUp(f.rooms))), addUp(on));
    for (const f of floorsOf(on)) for (const k of KINDS) assert.equal(addUp(f.rooms)[k.id], f.rooms.reduce((n, r) => n + (r.counts[k.id] ?? 0), 0));
  }
  same(sum(buildings.map(addUp)), addUp(rooms));
  assert.equal(bySource(rooms).reduce((n, s) => n + s.rooms, 0), rooms.length);
});

test('every count says truthfully where it came from', () => {
  for (const r of rooms) {
    const pack = packs[r.number];
    if (r.source === 'plan') assert.equal(pack.estimate, true, r.id);
    else assert.ok(!pack?.estimate, r.id);
    if (r.source === 'model') assert.match(pack.glbPath, new RegExp(`_${r.number}_`), r.id);
    if (r.source === 'match') {
      assert.ok(r.from && r.from !== r.number, r.id);
      const from = units.find((u) => u.number === r.from);
      assert.equal(Boolean(r.otherLayout), from.layoutKey !== directory.rooms[r.id], r.id);
    }
  }
  assert.equal(sourceText(rooms.find((r) => r.id === 'surf-3310')), 'from the plan, not checked');
  assert.equal(sourceText(rooms.find((r) => r.id === 'surf-3310'), true), 'from the plan, matched on site');
  assert.equal(sourceText(rooms.find((r) => r.id === 'sail-2507')), 'from the plan, not checked');
  assert.equal(sourceText(rooms.find((r) => r.id === 'sail-2212')), 'from a matching room, 2112');
});

test('parts of a piece are not counted as more pieces', () => {
  same(countNames(['SailBed_1', 'SailBed_1_Foot', 'SailBed_1_NavyMattress', 'SailBed_2', 'SailDesk_1', 'SailDesk_1_Shelf', 'SailBistro_1_Top', 'SailBistro_1']), { bed: 2, desk: 1, table: 1 });
  same(countNames(['Bed_Room_A_Footboard', 'Bed_Room_A', 'Chair_1', 'Chair_10', 'Chair_1_Back', 'DiningChair_1', 'Wall_Bed_Closet_Wing', 'Door_Bedroom_1_Leaf', 'Floor_Bedroom_Wood']), { bed: 1, chair: 3 });
  assert.throws(() => countMaster(['bed', 'hammock']), /hammock/);
});

test('a bed count that disagrees is reported, not hidden', () => {
  const broken = rooms.map((r) => (r.id === 'surf-3310' ? { ...r, counts: { ...r.counts, bed: 3 } } : r));
  same(bedMismatches(broken).map((r) => r.id), ['surf-3310']);
  assert.match(asText(broken, 'all'), /Surf 3310: 3 drawn, 4 in the directory/);
});

test('the CSV has a line per room and its columns add up to the totals', () => {
  const [head, ...lines] = asCsv(rooms).trimEnd().split('\r\n').map((l) => l.match(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g).slice(0, 17).map((c) => c.replace(/,$/, '')));
  assert.equal(lines.length, 295);
  KINDS.forEach((k, i) => assert.equal(lines.reduce((n, l) => n + Number(l[3 + i]), 0), addUp(rooms)[k.id], head[3 + i]));
});
