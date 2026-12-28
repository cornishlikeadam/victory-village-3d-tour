import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BEFORE_AFTER_COMPARE,
  RENDERS_SECTIONS,
  STUDIO_RENDERS,
  filterRenders,
  readRendersSection,
} from '../src/renders/rendersData.ts';
import { searchSite, sitePages } from '../src/pad/catalog.ts';
import { makeDirectory } from '../src/pad/directory.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
const { rooms } = read('journeyRooms.json');
const dir = makeDirectory(read('directory.json'), rooms, read('renderPacks.json'));

test('studio renders list has all 14 unique renders with valid tour links', () => {
  assert.equal(STUDIO_RENDERS.length, 14);
  const ids = new Set(STUDIO_RENDERS.map((r) => r.id));
  assert.equal(ids.size, 14);
  assert.equal(STUDIO_RENDERS.filter((r) => r.hero).length, 1);
  assert.equal(BEFORE_AFTER_COMPARE.before.id, 'before_kitchen');
  assert.equal(BEFORE_AFTER_COMPARE.after.id, 'sand1102_kitchen');
  for (const item of STUDIO_RENDERS) {
    assert.match(item.roomHash, /^#\/(tower|progress)/, item.id);
    assert.ok(item.title.length > 0 && item.caption.length > 0 && item.alt.length > 0, item.id);
  }
});

test('render section filtering and hash parsing cover every category', () => {
  assert.deepEqual(
    RENDERS_SECTIONS.map((s) => s.id),
    ['all', 'outside', 'shared', 'rooms', 'compare'],
  );
  assert.equal(filterRenders('outside').length, 4);
  assert.equal(filterRenders('shared').length, 2);
  assert.equal(filterRenders('rooms').length, 8);
  assert.equal(readRendersSection('#/renders'), 'all');
  assert.equal(readRendersSection('#/renders/rooms'), 'rooms');
  assert.equal(readRendersSection('#/renders/compare?x=1'), 'compare');
  assert.equal(readRendersSection('#/renders/unknown'), 'all');
});

test('directory pad search locates the studio renders gallery', () => {
  const pages = sitePages([], null);
  const hits = searchSite('studio renders', pages, dir);
  assert.equal(hits[0].hash, '#/renders');
});
