import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLayout } from '../src/tower/layout.ts';
import { stackOf } from '../src/tower/stack.ts';
import { listCameras, walkerAt, walkersOf } from '../src/cameras/cameras.ts';
import { FOLLOW_ZOOM, aimAt, bestCamera, canSee, keepUp } from '../src/cameras/sight.ts';
import { withoutDraft } from '../src/wiki/answer.ts';
import { onShift } from '../src/pad/onShift.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
const roster = read('journeyRooms.json').rooms;
const layouts = Object.fromEntries(['surf', 'sail', 'sand'].map((b) => [b, buildLayout(b, roster, read('towerModels.json'))]));

test('a stack is the rooms straight above and below, bottom floor first', () => {
  assert.deepEqual(stackOf(layouts.sail, 'sail-2303'), ['sail-2203', 'sail-2303', 'sail-2403', 'sail-2503']);
  assert.deepEqual(stackOf(layouts.sail, 'nowhere'), []);
});
test('every stack holds its own room and at most one room a floor, in floor order', () => {
  for (const l of Object.values(layouts)) for (const f of l.floors) for (const r of f.rooms) {
    const ids = stackOf(l, r.id), levels = ids.map((id) => l.floors.findIndex((x) => x.rooms.some((y) => y.id === id)));
    assert.ok(ids.includes(r.id));
    for (const id of ids) assert.deepEqual(stackOf(l, id), ids, `${id} and ${r.id} disagree`);
    levels.forEach((n, i) => { if (i) assert.equal(n, levels[i - 1] + 1, `${r.id}: ${ids}`); });
  }
});
test('no camera sees through an apartment or out of its reach', () => {
  const l = layouts.sail, f = l.floors[1], room = f.rooms[0];
  const camera = listCameras(l).find((c) => c.floor === f.level && c.area === 'halls');
  assert.equal(canSee(l, f, camera, room.x, room.z), false);
  assert.equal(canSee(l, f, camera, camera.x + 500, camera.z), false);
});
test('a camera at the end of a hall sees along it', () => {
  const l = layouts.sail, f = l.floors[1], camera = listCameras(l).find((c) => c.floor === f.level && c.area === 'halls');
  assert.ok(canSee(l, f, camera, camera.x + Math.sin(camera.yaw) * 5, camera.z + Math.cos(camera.yaw) * 5));
});
for (const [name, l] of Object.entries(layouts)) test(`${name}: walkers are passed from camera to camera, and are rarely out of view`, () => {
  const all = listCameras(l);
  let seen = 0, looks = 0, passed = 0;
  for (const f of l.floors.slice(0, 2)) {
    const cameras = all.filter((c) => c.floor === f.level);
    for (const w of walkersOf(f)) {
      let held;
      for (let t = 0; t < 120; t += 3) {
        const { x, z } = walkerAt(w, t), camera = bestCamera(l, f, cameras, x, z, held);
        looks++;
        if (!camera) continue;
        seen++;
        assert.ok(canSee(l, f, camera, x, z));
        const angle = aimAt(camera, x, z);
        assert.ok(angle.zoom >= FOLLOW_ZOOM[0] && angle.zoom <= FOLLOW_ZOOM[1]);
        if (held && held !== camera.id) passed++;
        held = camera.id;
      }
    }
  }
  assert.ok(seen / looks > 0.85, `${seen} of ${looks}`);
  assert.ok(passed > 0);
});
for (const [name, l] of Object.entries(layouts)) test(`${name}: the followed picture is steady, sampled as often as the panel does`, () => {
  const all = listCameras(l);
  let changes = 0, minutes = 0, quick = 0, shown = 0, looks = 0;
  for (const f of l.floors.slice(0, 2)) {
    const cameras = all.filter((c) => c.floor === f.level);
    for (const w of walkersOf(f)) {
      let held = { since: 0, seen: 0 }, at = -99;
      for (let t = 0; t < 120; t += 0.26) {
        const { x, z } = walkerAt(w, t), next = keepUp(l, f, cameras, x, z, held, t);
        looks++;
        if (next.id) shown++;
        if (next.id && held.id && next.id !== held.id) { changes++; if (t - at < 1.2) quick++; at = t; }
        held = next;
      }
      minutes += 2;
    }
  }
  assert.equal(quick, 0);
  assert.ok(changes / minutes < 12, `${(changes / minutes).toFixed(1)} changes a minute`);
  assert.ok(shown / looks > 0.85, `${shown} of ${looks}`);
  if (process.env.SAY) console.log(name, (changes / minutes).toFixed(1), 'changes a minute, shown', (shown / looks).toFixed(3));
});
test('taking "draft a text" off a question keeps the place and whatever else was asked', () => {
  assert.equal(withoutDraft('What repairs need doing and draft a text'), 'What repairs need doing');
  assert.equal(withoutDraft('What repairs need doing, and draft an email to the residents on Surf floor 3'), 'What repairs need doing on Surf floor 3');
  assert.equal(withoutDraft('What repairs need doing and write a message to them and who is on shift?'), 'What repairs need doing and who is on shift?');
  assert.equal(withoutDraft('Who is on shift and what is in stock?'), 'Who is on shift and what is in stock?');
});
test('who is on shift: the building first, maintenance before others, never someone on a break', () => {
  const s = (id, location, role, more = {}) => ({ id, location, role, personName: id, personId: id, dayOffset: 0, startHour: 9, endHour: 17, status: 'active', ...more });
  const at = new Date(2027, 0, 5, 12);
  const list = [s('desk', 'Victory Front Desk', 'OA'), s('ra', 'Surf Rounds', 'RA'), s('fix', 'Surf Rounds', 'Maintenance'), s('sand', 'Sand Rounds', 'RA'), s('rest', 'Surf Rounds', 'RA', { status: 'break' }), s('late', 'Surf Rounds', 'RA', { startHour: 18, endHour: 2 })];
  assert.deepEqual(onShift(list, 'Surf', at).map((x) => x.id), ['fix', 'ra', 'desk']);
  assert.ok(onShift(list, 'Surf', new Date(2027, 0, 5, 23)).some((x) => x.id === 'late'));
});
