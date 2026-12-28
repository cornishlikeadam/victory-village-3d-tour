import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { journeySegment, readTowerRoute, towerHash, suiteRoomUrl, exploreMode } from '../src/lib/journey.ts';
import { walkPath, pathSampler, scanCell } from '../src/lib/scanNavigation.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
const { rooms } = read('journeyRooms.json');

test('canonical roster preserves all buildings, exclusions and field-check flags', () => {
  assert.equal(rooms.length, 295);
  assert.equal(new Set(rooms.map((r) => r.id)).size, rooms.length);
  for (const [building, count] of [['sand', 114], ['sail', 66], ['surf', 115]]) assert.equal(rooms.filter((r) => r.building === building).length, count);
  assert.equal(rooms.some((r) => r.roomNumber === '2504' || r.roomNumber === '2505'), false);
  const floor5 = rooms.filter((r) => r.building === 'sail' && r.floor === 5);
  assert.equal(floor5.length, 13);
  assert.ok(floor5.every((r) => r.requiresFieldCheck));
});

test('every room deep link resolves to its own building and floor', () => {
  for (const room of rooms) {
    const route = { building: room.building, floor: room.floor, view: 'room', roomId: room.id };
    assert.deepEqual(readTowerRoute(towerHash(route), rooms), route);
    assert.deepEqual(readTowerRoute(`#/room/${room.id}`, rooms), route);
    assert.deepEqual(readTowerRoute(`${towerHash(route)}?light=night&walls=b7c0ad.matte`, rooms), route);
    const url = new URL(suiteRoomUrl('http://localhost:3476/', room.id));
    assert.equal(url.searchParams.get('room'), room.id);
    assert.equal(url.hash, '#rooms');
  }
  for (const bad of ['#/tower/sail/1/surf-3103', '#/tower/sail/99', '#/room/sail-2504', '#/tower/sand/1/sail-2106']) assert.equal(readTowerRoute(bad, rooms), null, bad);
});

test('the tower opens outside a building and can name a hall', () => {
  assert.deepEqual(readTowerRoute('#/tower/sail', rooms), { building: 'sail', floor: 1, view: 'building' });
  assert.deepEqual(readTowerRoute('#/tower', rooms), { building: 'sail', floor: 1, view: 'building' });
  const room = rooms.find((r) => r.id === 'sail-2109');
  const hall = { building: 'sail', floor: room.floor, view: 'hall', roomId: room.id };
  assert.deepEqual(readTowerRoute(towerHash(hall), rooms), hall);
  assert.equal(towerHash({ building: 'sail', floor: 2, view: 'floor' }), '#/tower/sail/2');
});

test('scroll journey clamps at endpoints, reverses continuously, and handles zero stops', () => {
  assert.deepEqual(journeySegment(0, 6), { from: 0, to: 1, t: 0, nearest: 0 });
  assert.deepEqual(journeySegment(1, 6), { from: 4, to: 5, t: 1, nearest: 5 });
  assert.deepEqual(journeySegment(-1, 6), journeySegment(0, 6));
  assert.deepEqual(journeySegment(Infinity, 6), journeySegment(0, 6));
  assert.deepEqual(journeySegment(0.5, 0), { from: 0, to: 0, t: 0, nearest: 0 });
  for (let i = 100; i >= 0; i--) {
    const segment = journeySegment(i / 100, 6);
    assert.ok(Math.abs(segment.from + segment.t - i / 20) < 1e-9);
  }
  assert.equal(exploreMode('scroll'), 'scroll');
  assert.equal(exploreMode('guided'), 'guided');
  assert.equal(exploreMode('invalid'), 'free');
});

test('every continuous 2106 segment stays in scan-observed walkable space', () => {
  const tour = read('tour.json');
  const scene = tour.scenes.find((s) => s.id === 'sail-2106');
  const stops = tour.guidedStops.map((id) => tour.hotspots.find((h) => h.id === id)).filter((h) => h.sceneId === scene.id);
  assert.ok(scene.navigation);
  for (let i = 0; i < stops.length - 1; i++) {
    const from = stops[i].cameraPose.position;
    const to = stops[i + 1].cameraPose.position;
    const path = walkPath(scene.navigation, [from[0], from[2]], [to[0], to[2]]);
    assert.ok(path, `No continuous path: ${stops[i].id} → ${stops[i + 1].id}`);
    const sample = pathSampler(path);
    for (let j = 0; j <= 100; j++) assert.equal(scanCell(scene.navigation, ...sample(j / 100)), '.', `Blocked path segment ${i} at ${j}%`);
    for (const [actual, expected] of [[sample(0), [from[0], from[2]]], [sample(1), [to[0], to[2]]]]) assert.ok(Math.hypot(actual[0] - expected[0], actual[1] - expected[1]) < 1e-9);
  }
});

test('a walk can start from an exact spot, and a broken spot is not a route', () => {
  const rooms = [{ id: 'surf-3401', building: 'surf', floor: 4, roomNumber: '3401', requiresFieldCheck: false }];
  const hash = towerHash({ building: 'surf', floor: 4, view: 'walk', at: [-12.346, 4, -1.571] });
  assert.equal(hash, '#/tower/surf/4/walk/at/-12.35,4,-1.57');
  assert.deepEqual(readTowerRoute(hash, rooms), { building: 'surf', floor: 4, view: 'walk', at: [-12.35, 4, -1.57] });
  assert.equal(readTowerRoute('#/tower/surf/4/walk/at/1,2', rooms), null);
});
