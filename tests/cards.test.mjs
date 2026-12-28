import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardHash, doorTicks, floorHash, pagesOf, qrShape, readCardsRoute, roomLink } from '../src/cards/cards.ts';
import { readTowerRoute } from '../src/lib/journey.ts';
import { makeDirectory } from '../src/pad/directory.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
const roster = read('journeyRooms.json').rooms;
const units = makeDirectory(read('directory.json'), roster, read('renderPacks.json')).units;

test('every card links to its own room on the live site', () => {
  assert.equal(units.length, 295);
  for (const u of units) {
    const url = new URL(roomLink(u));
    assert.equal(url.origin + url.pathname, 'https://cornishlikeadam.github.io/victory-village-3d-tour/');
    const route = readTowerRoute(url.hash, roster);
    assert.equal(route?.roomId, u.id);
    assert.equal(route.view, u.hasModel ? 'room' : 'hall');
  }
  assert.equal(new Set(units.map(roomLink)).size, 295);
});

test('card addresses open the right card, floor or first floor', () => {
  assert.deepEqual(readCardsRoute('#/cards/surf-3310', units), { building: 'surf', floor: 3, roomId: 'surf-3310' });
  for (const u of units) assert.equal(readCardsRoute(cardHash(u.id), units).roomId, u.id);
  assert.deepEqual(readCardsRoute(floorHash('sand', 2), units), { building: 'sand', floor: 2, roomId: null });
  assert.equal(readCardsRoute('#/cards', units).missing, undefined);
  assert.equal(readCardsRoute('#/cards/surf-9999', units).missing, 'surf-9999');
  assert.equal(readCardsRoute('#/tower/surf', units), null);
});

test('only a ticked door counts, and damaged storage counts nothing', () => {
  const saved = JSON.stringify({ items: { 2106: { checks: { door: true } }, 2107: { checks: { door: false } }, 'sail-1': { checks: { door: true, walk: true } } } });
  assert.deepEqual([...doorTicks(saved)], ['2106']);
  for (const bad of [null, '', '{', '[]', '{"items":3}']) assert.equal(doorTicks(bad).size, 0);
});

test('a QR code keeps its blank edge', () => {
  const { size, path } = qrShape(roomLink(units[0]));
  for (const [, x, y, w] of path.matchAll(/M(\d+) (\d+)h(\d+)/g)) assert.ok(x >= 4 && y >= 4 && Number(x) + Number(w) <= size - 4 && y < size - 4);
});

test('paper pages hold every card once', () => {
  const pages = pagesOf(units.slice(0, 29), 4);
  assert.equal(pages.length, 8);
  assert.deepEqual(pages.flat(), units.slice(0, 29));
});
