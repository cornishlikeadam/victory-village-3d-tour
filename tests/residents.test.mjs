import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDirectory } from '../src/pad/directory.ts';
import {
  buildNativeOutreachHref,
  buildResidentRoster,
  describeRecipientScope,
  filterResidents,
  OUTREACH_TEMPLATES,
} from '../src/lib/residents.ts';
import { reply } from '../src/wiki/answer.ts';
import { sitePages } from '../src/pad/catalog.ts';
import { joinRooms } from '../src/furniture/counts.ts';
import { roomLights } from '../src/progress/progress.ts';
import { createSeedState } from '../src/ops/seed.ts';
import { buildLayout } from '../src/tower/layout.ts';
import { boundsOf, holds } from '../src/tower/commons.ts';
import { TURN } from '../src/room-tools/sun/bearing.ts';

const json = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'));
const directory = json('directory');
const rosterRooms = json('journeyRooms').rooms;
const packs = json('renderPacks');
const dir = makeDirectory(directory, rosterRooms, packs);

test('hypothetical resident roster covers every room and bed with safe demo contacts', () => {
  const residents = buildResidentRoster(dir.units);
  const expectedBeds = dir.units.reduce((sum, u) => sum + u.beds, 0);
  assert.equal(dir.units.length, 295);
  assert.equal(residents.length, expectedBeds);

  const emails = new Set();
  for (const unit of dir.units) {
    const inRoom = filterResidents(residents, { roomId: unit.id });
    assert.equal(inRoom.length, unit.beds, `bed count mismatch in ${unit.id}`);
    const names = new Set(inRoom.map((r) => r.name));
    assert.equal(names.size, inRoom.length, `duplicate roommate name in ${unit.id}`);
    for (const r of inRoom) {
      assert.match(r.email, /@scad-demo\.edu$/);
      assert.match(r.phone, /^912-555-\d{4}$/);
      assert.notEqual(r.phone, '912-555-1212');
      assert.notEqual(r.phone, '912-555-4334');
      assert.equal(emails.has(r.email), false, `duplicate email ${r.email}`);
      emails.add(r.email);
    }
  }

  // Custom local edits override individual fields cleanly
  const first = residents[0];
  const edited = buildResidentRoster(dir.units, {
    [first.id]: { name: 'Kendall Test', email: 'ktest@scad-demo.edu', phone: '912-555-9901' },
  });
  assert.equal(edited[0].name, 'Kendall Test');
  assert.equal(edited[0].email, 'ktest@scad-demo.edu');
  assert.equal(edited[0].phone, '912-555-9901');
  assert.equal(edited[0].custom, true);
});

test('recipient scope describes single person, room, whole floor, whole building, and campus', () => {
  const all = buildResidentRoster(dir.units);
  const room2106 = filterResidents(all, { roomNumber: '2106' });
  assert.ok(room2106.length >= 1);

  if (room2106.length > 1) {
    const one = describeRecipientScope([room2106[0]], all);
    assert.equal(one.kind, 'custom');
    assert.match(one.label, /Sail 2106/);
  }

  const fullRoom = describeRecipientScope(room2106, all);
  assert.equal(fullRoom.kind, 'room');
  assert.equal(fullRoom.label, 'Sail 2106');
  assert.equal(fullRoom.roomCount, 1);

  const sailFloor2 = filterResidents(all, { building: 'sail', floor: 2 });
  const floorScope = describeRecipientScope(sailFloor2, all);
  assert.equal(floorScope.kind, 'floor');
  assert.equal(floorScope.label, 'Sail Floor 2');

  const allSail = filterResidents(all, { building: 'sail' });
  const buildingScope = describeRecipientScope(allSail, all);
  assert.equal(buildingScope.kind, 'building');
  assert.equal(buildingScope.label, 'All Sail Hall');

  const campusScope = describeRecipientScope(all, all);
  assert.equal(campusScope.kind, 'campus');
  assert.equal(campusScope.label, 'All Victory Village halls');
});

test('native mailto and sms group links encode recipients and cap oversized building blasts', () => {
  const all = buildResidentRoster(dir.units);
  const surfFloor3 = filterResidents(all, { building: 'surf', floor: 3 });
  const tpl = OUTREACH_TEMPLATES[0];

  const singleMail = buildNativeOutreachHref('email', [surfFloor3[0]], tpl.subject('Surf 3307'), tpl.body('Surf 3307'));
  assert.ok(singleMail.href.startsWith(`mailto:${surfFloor3[0].email}?`));
  assert.equal(singleMail.truncated, false);

  const buildingSms = buildNativeOutreachHref('sms', filterResidents(all, { building: 'surf' }), '', 'Quick floor check', 30);
  assert.ok(buildingSms.href.startsWith('sms:912555'));
  assert.equal(buildingSms.truncated, true);
  assert.equal(buildingSms.inlineCount, 30);
});

test('wiki answers Who stays in a room with hypothetical sample residents when sample roster is active', () => {
  const residents = buildResidentRoster(dir.units);
  const facts = {
    today: '2026-12-28',
    dir,
    addresses: Object.fromEntries(Object.entries(directory.buildings).map(([k, b]) => [k, b.address])),
    lights: roomLights(dir.units, packs, new Set()),
    furniture: joinRooms(json('furniture'), dir.units),
    files: {},
    repairs: [],
    marks: {},
    arranged: [],
    walkthroughs: new Set(),
    ops: createSeedState(),
    pages: sitePages([], null),
    residents,
  };
  const ans = reply(facts, 'Who stays in 2106?').sections[0];
  assert.equal(ans.topic, 'residents');
  assert.equal(ans.sources[0].origin, 'sample');
  assert.match(ans.text, /hypothetical resident/i);
  assert.ok(ans.rows.length >= 1);
  assert.match(ans.rows[0].cells[2], /@scad-demo\.edu$/);
});

test('neighborhood filtering keeps every active Victory Village hall pad free of overlapping buildings and lawns', () => {
  const osm = json('neighborhood.osm');
  const manifest = json('towerModels');
  const midpoint = (pts) => { const b = boundsOf(pts); return [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2]; };
  const outlineEdges = (pts) => pts.map((a, i) => [a, pts[(i + 1) % pts.length]]);
  const inside = ([x, z], pts) => outlineEdges(pts).reduce((inP, [[ax, az], [bx, bz]]) =>
    (az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az) ? !inP : inP, false);
  const overlaps = (a, b, pad = 0) => a.x1 > b.x0 - pad && a.x0 < b.x1 + pad && a.z1 > b.z0 - pad && a.z0 < b.z1 + pad;
  const anchorBoxes = Object.values(osm.anchors).map((pts) => ({ pts, box: boundsOf(pts) }));
  const eastNames = new Set(['Victory 1 Garage', 'Boathouse']);

  for (const bld of ['sand', 'sail', 'surf']) {
    const layout = buildLayout(bld, rosterRooms, manifest);
    const angle = TURN[bld] * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const rotate = ([e, s]) => [e * cos + s * sin, -e * sin + s * cos];
    const [ox, oz] = midpoint(osm.anchors[bld].map(rotate));
    const base = layout.floors[0];
    const [mx, mz] = midpoint(base.outline);
    const local = (p) => { const [x, z] = rotate(p); return [x - ox + mx, z - oz + mz]; };
    const hallPad = boundsOf([
      ...base.outline,
      ...base.commons.flatMap((c) => c.rects.flatMap((r) => [[r.x0, r.z0], [r.x1, r.z1]])),
    ]);
    const site = (p, margin = 2) => holds(hallPad, p[0], p[1], -margin);
    const eastLocal = osm.buildings.filter((b) => eastNames.has(b[2])).map((b) => b[3].map(local));
    const eastMinX = Math.min(...eastLocal.flatMap((pts) => pts.map((p) => p[0])));
    const eastShift = bld === 'sand' && eastMinX < hallPad.x1 + 2.4 ? (hallPad.x1 + 2.4) - eastMinX : 0;
    const shiftEast = (pts, name) => (eastShift > 0 && eastNames.has(name) ? pts.map(([x, z]) => [x + eastShift, z]) : pts);

    let drawnNear = 0;
    for (const [, , name, pts] of osm.buildings) {
      if (!eastNames.has(name)) {
        const b = boundsOf(pts);
        const inAny = anchorBoxes.some(({ pts: hPts, box: hBox }) =>
          overlaps(b, hBox, -1) && (pts.some((p) => inside(p, hPts)) || hPts.some((p) => inside(p, pts)) || inside(midpoint(pts), hPts) || overlaps(b, hBox, -4)));
        if (inAny) continue;
      }
      const lpts = shiftEast(pts.map(local), name);
      if (overlaps(boundsOf(lpts), hallPad, 2) || lpts.some((p) => site(p, 2))) continue;
      assert.equal(overlaps(boundsOf(lpts), hallPad, 2), false, `building ${name} overlapped ${bld} hallPad`);
      drawnNear += 1;
    }
    assert.ok(drawnNear > 100, `neighborhood buildings still surround ${bld}`);
  }
});
