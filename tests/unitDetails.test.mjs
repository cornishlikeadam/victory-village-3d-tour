import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateUnitDetails, getStopDetails, formatDims } from '../src/lib/unitDetails.ts';

const read = (f) => JSON.parse(readFileSync(new URL(`../src/data/${f}`, import.meta.url), 'utf8'));
const detailsJson = () => read('unitDetails.json');
const hotspotScenes = () => new Map(read('tour.json').hotspots.map((h) => [h.id, h.sceneId]));
const STOPS_2106 = ['hs-2106-living', 'hs-2106-entrance', 'hs-2106-bedrooms', 'hs-2106-bedroom-b', 'hs-2106-bath-a', 'hs-2106-bath-b'];

test('shipped unitDetails.json validates against tour.json with no errors', () => {
  const { details, errors } = validateUnitDetails(detailsJson(), hotspotScenes());
  assert.deepEqual(errors, []);
  const u = details.units['sail-2106'];
  assert.ok(u, 'has sail-2106');
  assert.equal(u.drawingTag, '106E');
  assert.equal(u.drawingType, '4 BED');
  assert.deepEqual(Object.keys(u.stops).sort(), [...STOPS_2106].sort(), 'one card per 2106 hotspot');
  for (const id of STOPS_2106) assert.ok(u.stops[id].items.length >= 1, `${id} lists something`);
});

test('every item, size, finish and flooring cites a listed source', () => {
  const raw = detailsJson();
  const keys = new Set(Object.keys(raw.sources));
  const cited = (s) => typeof s === 'string' && keys.has(s.split(':')[0]);
  for (const [hs, st] of Object.entries(raw['sail-2106'].stops)) {
    if (st.flooring.status !== 'unknown') assert.ok(cited(st.flooring.source), `${hs} flooring`);
    for (const it of st.items) {
      assert.ok(cited(it.source), `${hs} ${it.id}`);
      if (it.size.status !== 'unknown') assert.ok(cited(it.size.source), `${hs} ${it.id} size`);
      if (it.finish.status !== 'unknown') assert.ok(cited(it.finish.source), `${hs} ${it.id} finish`);
    }
  }
});

test('the Sail bed is the catalog Twin XL: 36 x 80 mattress on a 38.5 x 84.5 frame, finish still to verify', () => {
  const { details } = validateUnitDetails(detailsJson());
  for (const hs of ['hs-2106-bedrooms', 'hs-2106-bedroom-b']) {
    const items = getStopDetails(details, 'sail-2106', hs).items;
    const bed = items.find((i) => i.id.endsWith('-bed'));
    assert.equal(bed.qty, 2);
    assert.deepEqual(bed.size.in.slice(0, 2), [38.5, 84.5]);
    assert.equal(bed.status, 'verified');
    assert.equal(bed.finish.status, 'provisional');
    assert.match(bed.source, /furn-sailsurf-bed/);
    const mattress = items.find((i) => i.id.endsWith('-mattress'));
    assert.deepEqual(mattress.size.in.slice(0, 2), [36, 80]);
  }
  assert.equal(formatDims(getStopDetails(details, 'sail-2106', 'hs-2106-bedrooms').items[0].size), '38.5 × 84.5 × 46.5 in (0.978 × 2.146 × 1.181 m)');
});

test('counter and wall art stay unplaced, with no position', () => {
  const { details } = validateUnitDetails(detailsJson());
  const names = details.units['sail-2106'].unplaced.map((p) => p.name.toLowerCase());
  assert.ok(names.includes('counter'));
  assert.ok(names.includes('wall art'));
  const raw = detailsJson();
  raw['sail-2106'].unplaced[0].position = [0, 1, 0];
  const r = validateUnitDetails(raw);
  assert.equal(r.details.units['sail-2106'].unplaced.length, 1);
  assert.match(r.errors.join('\n'), /unplaced and must not carry a position/);
});

test('invented or unsourced values are dropped with a clear message', () => {
  const raw = detailsJson();
  const items = raw['sail-2106'].stops['hs-2106-living'].items;
  const before = items.length;
  items.push({ id: 'made-up', name: 'Rug', qty: 1, status: 'provisional', source: 'catalog:x',
    size: { in: [60, 96, null], m: [1.524, 2.438, null], status: 'provisional' }, finish: { value: 'unknown', status: 'unknown' } });
  items.push({ id: 'unknown-with-numbers', name: 'Lamp', qty: 1, status: 'unknown', source: 'catalog:x',
    size: { in: [10, 10, 60], m: [0.254, 0.254, 1.524], status: 'unknown' }, finish: { value: 'unknown', status: 'unknown' } });
  items.push({ id: 'bad-metres', name: 'Shelf', qty: 1, status: 'provisional', source: 'catalog:x',
    size: { in: [48, 12, null], m: [2, 0.305, null], status: 'provisional', source: 'catalog:x' }, finish: { value: 'unknown', status: 'unknown' } });
  items.push({ id: 'nowhere', name: 'Plant', qty: 1, status: 'unknown', source: 'my-guess:1',
    size: { in: [null, null, null], m: [null, null, null], status: 'unknown' }, finish: { value: 'unknown', status: 'unknown' } });
  raw['sail-2106'].stops['hs-2106-bath-a'].flooring = { value: 'Marble', status: 'unknown' };
  raw['sail-2106'].stops['hs-9999-ghost'] = { room: 'Ghost', flooring: { value: 'unknown', status: 'unknown' }, items: [] };
  const { details, errors } = validateUnitDetails(raw, hotspotScenes());
  assert.equal(details.units['sail-2106'].stops['hs-2106-living'].items.length, before);
  const msg = errors.join('\n');
  assert.match(msg, /"made-up".*size.*does not cite/);
  assert.match(msg, /"unknown-with-numbers".*unknown but has numbers/);
  assert.match(msg, /"bad-metres".*inches and metres disagree/);
  assert.match(msg, /"nowhere".*does not cite/);
  assert.match(msg, /hs-2106-bath-a.*flooring.*"unknown" exactly when/);
  assert.match(msg, /hs-9999-ghost.*no hotspot with this id/);
  assert.equal(details.units['sail-2106'].stops['hs-9999-ghost'], undefined);
});

test('a non-object file returns one clear error and no units', () => {
  const { details, errors } = validateUnitDetails([]);
  assert.deepEqual(details.units, {});
  assert.equal(errors.length, 1);
});
