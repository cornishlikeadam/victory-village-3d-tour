import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLayout } from '../src/tower/layout.ts';
import { boundsOf, canStand, holds, placeAt, stepTo } from '../src/tower/commons.ts';
import { PIECE_KINDS, partsOf } from '../src/tower/pieces.ts';
import { readTowerRoute, towerHash } from '../src/lib/journey.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
const roster = read('journeyRooms.json').rooms;
const manifest = read('towerModels.json');
const layouts = ['sand', 'sail', 'surf'].map((b) => buildLayout(b, roster, manifest));
const floors = layouts.flatMap((l) => l.floors.map((f) => ({ l, f, name: `${l.building} ${f.level}` })));
const commons = floors.flatMap(({ f }) => f.commons);

test('every shared place has its own id, and the apartments are still 295', () => {
  assert.equal(new Set(commons.map((c) => c.id)).size, commons.length);
  assert.equal(floors.reduce((n, { f }) => n + f.rooms.length, 0), 295);
  for (const b of ['sail', 'surf', 'sand']) for (const g of ['lobby', 'room', 'outside']) assert.ok(commons.some((c) => c.building === b && c.group === g), `${b} ${g}`);
  assert.ok(commons.filter((c) => c.building === 'sand' && !c.outdoor).every((c) => c.source === 'guess'), 'Sand rooms are marked as guesses');
});

test('shared rooms stand clear of the apartments and each other, inside the building', () => {
  const lap = (a, b) => Math.min(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0));
  const bad = [];
  for (const { f, name } of floors) {
    const rooms = f.rooms.map((r) => ({ id: r.number, x0: r.x - r.width / 2, x1: r.x + r.width / 2, z0: r.z - r.depth / 2, z1: r.z + r.depth / 2 }));
    const own = f.commons.flatMap((c) => c.rects.map((r) => ({ id: c.id, c, ...r })));
    const box = boundsOf(f.outline);
    own.forEach((a, i) => {
      for (const b of rooms) if (lap(a, b) > 0.02) bad.push(`${a.id} over ${b.id} by ${lap(a, b).toFixed(2)}`);
      for (const b of own.slice(i + 1)) if (b.id !== a.id && lap(a, b) > 0.4) bad.push(`${a.id} over ${b.id} by ${lap(a, b).toFixed(2)}`);
      if (!a.c.outdoor && !(a.x0 > box.x0 - 0.9 && a.x1 < box.x1 + 0.9 && a.z0 > box.z0 - 0.9 && a.z1 < box.z1 + 0.9)) bad.push(`${a.id} sticks out of ${name}`);
    });
  }
  assert.deepEqual(bad, []);
});

test('furniture is drawn, and stays inside its own place', () => {
  const bad = [];
  for (const c of commons) for (const p of c.pieces) {
    assert.ok(PIECE_KINDS.includes(p.kind), p.kind);
    assert.ok(partsOf(p).every((q) => [q.x, q.y, q.z, q.w, q.h, q.d].every(Number.isFinite)));
    if (!c.rects.some((r) => holds(r, p.x, p.z, -0.1))) bad.push(`${c.id} ${p.kind}`);
  }
  assert.deepEqual([...new Set(bad)], []);
});

test('a visitor can walk from the hall to every shared place on the floor', () => {
  const lost = [];
  for (const { f, name } of floors) {
    const step = 0.2;
    const key = (i, j) => i * 10000 + j;
    const b = boundsOf(f.zones.flatMap((r) => [[r.x0, r.z0], [r.x1, r.z1]]));
    const [a, c] = f.halls[1];
    const grid = (x, z) => [Math.round((x - b.x0) / step), Math.round((z - b.z0) / step)];
    const start = grid((a[0] + c[0]) / 2, (a[1] + c[1]) / 2);
    const seen = new Set([key(...start)]);
    const queue = [start];
    while (queue.length) {
      const [i, j] = queue.pop();
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [ni, nj] = [i + di, j + dj];
        if (seen.has(key(ni, nj)) || !canStand(f, b.x0 + ni * step, b.z0 + nj * step)) continue;
        seen.add(key(ni, nj));
        queue.push([ni, nj]);
      }
    }
    for (const place of f.commons.filter((p) => p.walkable)) {
      assert.ok(canStand(f, place.start.x, place.start.z), `${place.id} starts inside something`);
      const [i, j] = grid(place.start.x, place.start.z);
      if (![-1, 0, 1].some((di) => [-1, 0, 1].some((dj) => seen.has(key(i + di, j + dj))))) lost.push(`${name}: ${place.id}`);
    }
  }
  assert.deepEqual(lost, []);
});

test('walls stop a walker, and the place underfoot is known', () => {
  const floor = layouts[2].floors[0];
  const lobby = floor.commons.find((c) => c.id === 'surf-1-162');
  assert.equal(placeAt(floor.commons, lobby.start.x, lobby.start.z)?.id, lobby.id);
  const [x, z] = stepTo(floor, [lobby.start.x, lobby.start.z], [lobby.start.x, lobby.start.z - 400]);
  assert.ok(canStand(floor, x, z));
});

test('walking has an address that opens where it was copied', () => {
  for (const c of commons.filter((p) => p.walkable)) {
    const route = { building: c.building, floor: c.floor, view: 'walk', placeId: c.id };
    assert.deepEqual(readTowerRoute(towerHash(route), roster), route);
  }
  assert.equal(readTowerRoute('#/tower/sand/9/walk', roster), null);
});
