import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ask } from '../src/progress/ask.ts';
import { buildOrder, dayWords, packChecks, packDay, percent, progressHash, readProgressRoute, replayAt, roomLights, tally, unpackChecks } from '../src/progress/progress.ts';
import { makeDirectory } from '../src/pad/directory.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url)));
const packs = read('renderPacks');
const units = makeDirectory(read('directory'), read('journeyRooms').rooms, packs).units;
const numbers = units.map((u) => u.number);
const lights = (checked = []) => roomLights(units, packs, new Set(checked));
const none = { repairs: new Set(), walkthroughs: new Set() };
const q = (text, checked, facts = none) => ask(text, lights(checked), facts);

test('every room has one state and the sums agree', () => {
  const all = tally(lights());
  assert.equal(all.rooms, 295);
  assert.equal(all.checked + all.model + all.picture + all.plan + all.none, 295);
  assert.deepEqual([all.model, all.picture, all.plan, all.none], [169, 0, 126, 0]);
  const parts = ['sand', 'sail', 'surf'].map((b) => tally(lights().filter((r) => r.building === b)));
  assert.equal(parts.reduce((n, p) => n + p.finished, 0), all.finished);
});

test('a check moves an estimate to finished, but cannot light a room with no model', () => {
  // Every room has a model now, so take one away to test a room without.
  const { 2114: gone, ...files } = packs;
  const bare = makeDirectory(read('directory'), read('journeyRooms').rooms, files).units;
  const after = tally(roomLights(bare, files, new Set(['3310', '2114'])));
  assert.ok(gone);
  assert.deepEqual([after.checked, after.plan, after.none, after.finished], [1, 124, 1, 170]);
});

test('percent never claims all or nothing too early', () => {
  assert.deepEqual([percent(294, 295), percent(1, 295), percent(0, 295), percent(5, 5), percent(0, 0)], [99, 1, 0, 100, 0]);
});

test('the replay follows the file dates and ends with every model lit', () => {
  assert.equal(packDay('v=20261214-sail2'), 20261214);
  assert.equal(packDay('v=1'), null);
  const order = buildOrder(lights());
  assert.equal(order.length, 295);
  assert.deepEqual(replayAt(order, 0), { lit: 0, day: 20261205 });
  assert.deepEqual(replayAt(order, 1), { lit: 295, day: 20261229 });
  let last = 0;
  for (let t = 0; t <= 1; t += 0.01) { const { lit } = replayAt(order, t); assert.ok(lit >= last); last = lit; }
  assert.equal(dayWords(20261205), '5 December 2026');
});

test('the share link carries exactly the checked rooms', () => {
  const checked = new Set(['1101', '2307', '3433', '3105']);
  const text = packChecks(numbers, checked);
  assert.ok(text.length <= 50);
  assert.deepEqual([...unpackChecks(numbers, text)].sort(), [...checked].sort());
  assert.equal(unpackChecks(numbers, packChecks(numbers, new Set())).size, 0);
  for (const bad of ['', '!!', 'A'.repeat(200), `${'A'.repeat(49)}_`]) assert.equal(unpackChecks(numbers, bad), null, bad);
  const route = { building: 'surf', ask: '4 beds & red', shared: { text, day: 20261228 } };
  assert.deepEqual(readProgressRoute(progressHash(route)), route);
  assert.deepEqual(readProgressRoute('#/progress'), {});
  assert.deepEqual(readProgressRoute('#/progress/nowhere?q=x'), {});
});

test('ask: the example from the plan', () => {
  const got = q('4-bed rooms on floor 3 not checked yet', ['3301']);
  assert.deepEqual(got.understood, ['4 beds', 'Floor 3', 'Not checked in person']);
  assert.deepEqual(got.missed, []);
  assert.ok(got.rooms.length && got.rooms.every((r) => r.beds === 4 && r.floor === 3 && r.number !== '3301'));
});

test('ask: buildings, floors and beds keep apart', () => {
  assert.deepEqual(q('sail or surf floors 2 and 3').understood, ['Sail or Surf', 'Floor 2 or 3']);
  assert.deepEqual(q('floor 3, 4 beds').understood, ['4 beds', 'Floor 3']);
  assert.deepEqual(q('second floor two bedroom').understood, ['2 beds', 'Floor 2']);
  assert.deepEqual(q('floors 2-4 of Sand').understood, ['Sand', 'Floor 2 or 3 or 4']);
  assert.ok(q('studios in surf').rooms.length === 12);
  assert.ok(q('top floor of sail').rooms.every((r) => r.floor === 5 && r.building === 'sail'));
});

test('ask: states, both ways round', () => {
  assert.equal(q('which rooms have no model').rooms.length, 0);
  assert.equal(q('finished rooms in Sand').rooms.length, 114);
  assert.equal(q('rooms drawn from the plan').rooms.length, 126);
  assert.equal(q('unfinished').rooms.length, 126);
  assert.equal(q('checked rooms', ['2106']).rooms.length, 1);
  assert.equal(q('unchecked rooms', ['2106']).rooms.length, 294);
  assert.equal(q('rooms that need a visit', ['2106']).rooms.length, 294);
  assert.equal(q('rooms with open repairs', [], { ...none, repairs: new Set(['2203']) }).rooms.length, 1);
  assert.equal(q('rooms with no repairs', [], { ...none, repairs: new Set(['2203']) }).rooms.length, 294);
});

test('ask: a door number, everything, and words it does not know', () => {
  assert.deepEqual(q('2106').rooms.map((r) => r.number), ['2106']);
  assert.deepEqual(q('9999').rooms, []);
  assert.equal(q('how many beds').rooms.reduce((n, r) => n + r.beds, 0), 987);
  const odd = q('purple rooms');
  assert.deepEqual([odd.missed, odd.rooms.length], [['purple'], 0]);
  assert.deepEqual(q('purple rooms in sail').missed, ['purple']);
  assert.equal(q('').rooms.length, 0);
  assert.equal(q('how many desks on floor 1 of sail').piece, 'desk');
});
