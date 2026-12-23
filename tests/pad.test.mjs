import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { feet, fitPiece, makeDirectory } from '../src/pad/directory.ts';
import {
  MAX_PANELS, START_FOCUS, activeHash, addPanel, focusFromHash, isSiteHash, openingSpecs, readPad, removePanel, restore, selectFocus, showTab, tidy, unwire, webMoved, wirePanels, wired,
} from '../src/pad/state.ts';
import { planRequest, readRequest } from '../src/pad/planner.ts';
import { addressOf, pageTitle, searchSite, sitePages } from '../src/pad/catalog.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'));
const { rooms } = read('journeyRooms.json');
const file = read('directory.json');
const dir = makeDirectory(file, rooms, read('renderPacks.json'));
const pages = sitePages([{ id: 'sail-2106', roomKey: 'sail-2106', title: 'Room 2106' }], '#/studio/a/b');
const at = (id) => { const u = dir.byId.get(id); return { building: u.building, floor: u.floor, roomId: id }; };
const opened = () => openingSpecs().reduce((s, spec) => addPanel(s, spec).state, { panels: [] });
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

test('every room on the roster has a layout and the bed totals match the record', () => {
  assert.equal(dir.units.length, 295);
  for (const [b, beds] of [['sand', 337], ['sail', 240], ['surf', 410]]) {
    assert.equal(dir.units.filter((u) => u.building === b).reduce((n, u) => n + u.beds, 0), beds);
  }
});

test('the public data file carries no occupancy, winter-stay or resident fields', () => {
  assert.doesNotMatch(JSON.stringify(file).toLowerCase(), /winter|occupied|occupancy|resident|not returning|inspection/);
});

test('the opening board is joined up, does not overlap and leaves room to add', () => {
  const s = opened();
  assert.ok(s.panels.length < MAX_PANELS);
  assert.equal(wired(s, 'p1').size, s.panels.length);
  s.panels.forEach((a, i) => s.panels.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `${a.kind} over ${b.kind}`)));
});

test('nine is the most that fit, and none of them land on each other', () => {
  let s = opened();
  for (const kind of ['work', 'rounds', 'beds', 'note', 'plan', 'compare']) s = addPanel(s, { kind, link: 'p1' }).state;
  assert.equal(s.panels.length, MAX_PANELS);
  const extra = addPanel(s, { kind: 'note' });
  assert.equal(extra.id, null);
  assert.equal(extra.state, s);
  s.panels.forEach((a, i) => s.panels.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `${a.kind} over ${b.kind}`)));
  const t = tidy(s);
  t.panels.forEach((a, i) => t.panels.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `tidy ${a.kind} over ${b.kind}`)));
});

test('a room picked anywhere moves every wired panel, and flies the tower', () => {
  const s = selectFocus(opened(), 'p4', at('surf-3207'), rooms);
  assert.ok(s.panels.every((p) => p.focus.roomId === 'surf-3207'));
  assert.equal(activeHash(s.panels[0]), '#/tower/surf/2/hall/surf-3207');
});

test('an unwired panel keeps its own room', () => {
  let s = addPanel(opened(), { kind: 'room', focus: at('sand-1102') }).state;
  s = selectFocus(s, 'p1', at('surf-3207'), rooms);
  assert.equal(s.panels.at(-1).focus.roomId, 'sand-1102');
  s = wirePanels(s, 'p1', s.panels.at(-1).id, rooms);
  assert.equal(s.panels.at(-1).focus.roomId, 'surf-3207');
  s = unwire(s, s.panels.at(-1).id);
  s = selectFocus(s, 'p1', at('sail-2203'), rooms);
  assert.equal(s.panels.at(-1).focus.roomId, 'surf-3207');
});

test('the tower moving by itself carries the others, once', () => {
  const s = webMoved(opened(), 'p1', '#/tower/sail/3/hall/sail-2307', rooms);
  assert.ok(s.panels.every((p) => p.focus.roomId === 'sail-2307'));
  assert.equal(webMoved(s, 'p1', '#/tower/sail/3/hall/sail-2307', rooms), s);
  const other = webMoved(s, 'p1', '#/maintenance', rooms);
  assert.ok(other.panels.every((p) => p.focus.roomId === 'sail-2307'));
  // A page without a selection is not dragged back to the tower.
  assert.equal(activeHash(selectFocus(other, 'p2', at('sail-2203'), rooms).panels[0]), '#/maintenance');
});

test('looking at the outside of the same building keeps the chosen room', () => {
  assert.equal(focusFromHash('#/tower/sail', rooms, START_FOCUS), START_FOCUS);
  assert.deepEqual(focusFromHash('#/tower/surf', rooms, START_FOCUS), { building: 'surf', floor: 1, roomId: null });
  assert.equal(focusFromHash('#/data', rooms, START_FOCUS), null);
});

test('closing a middle panel keeps the rest joined; wiring never makes a loop', () => {
  const s = removePanel(opened(), 'p1');
  assert.equal(wired(s, 'p2').size, 4);
  assert.equal(wirePanels(s, 'p2', 'p4', rooms), s);
  let t = { panels: [] };
  for (const link of [null, 'p1', null, 'p3']) t = addPanel(t, { kind: 'note', link }).state;
  t = wirePanels(t, 'p2', 'p4', rooms);
  assert.equal(wired(t, 'p1').size, 4);
  assert.equal(t.panels.filter((p) => !p.link).length, 1);
});

test('a damaged saved board is cleaned, not trusted', () => {
  assert.equal(readPad(null, rooms), null);
  assert.equal(readPad({ panels: 'x' }, rooms), null);
  const s = readPad({ panels: [
    { id: 'p1', kind: 'web', tabs: ['https://bad.example', 'javascript:alert(1)', '#/pad', '#/map'], tab: 9, link: 'p2', w: 1e9, focus: { roomId: 'sail-9999' } },
    { id: 'p2', kind: 'room', link: 'p1', x: 'left', focus: { roomId: 'surf-3207' } },
    { id: 'p2', kind: 'room' }, { id: 'zz', kind: 'room' }, { id: 'p3', kind: 'script' }, null,
    ...Array.from({ length: 20 }, (_, i) => ({ id: `p${i + 10}`, kind: 'note' })),
  ] }, rooms);
  assert.equal(s.panels.length, MAX_PANELS);
  assert.deepEqual(s.panels[0].tabs, ['#/map']);
  assert.equal(s.panels[0].tab, 0);
  assert.equal(s.panels[0].w, 1600);
  assert.deepEqual(s.panels[0].focus, START_FOCUS);
  assert.equal(s.panels[1].x, 0);
  assert.equal(s.panels.slice(0, 2).filter((p) => p.link).length, 1);
  assert.deepEqual(readPad(JSON.parse(JSON.stringify(opened())), rooms), opened());
});

test('only pages of this site can be opened, and never the pad inside itself', () => {
  for (const ok of ['#/map', '#/tower/sail/2/hall/sail-2203', '#/tower/sail/2/sail-2203?f=1&v=a.b,c']) assert.ok(isSiteHash(ok), ok);
  for (const bad of ['#/pad', '#/pad/x', 'https://a.b', '//a.b', '#/a"onload=', '']) assert.ok(!isSiteHash(bad), bad);
});

const kinds = (text, focus = START_FOCUS) => planRequest(text, focus, dir).steps.map((s) => s.spec.kind);

test('requests open the panels they ask for', () => {
  assert.deepEqual(kinds('2203'), ['room', 'sizes']);
  assert.deepEqual(kinds('compare 2203 and 1102'), ['compare']);
  assert.deepEqual(kinds('how big is 3207?'), ['sizes']);
  assert.deepEqual(kinds('will a couch fit'), ['sizes']);
  assert.deepEqual(kinds('Plan my rounds for Surf'), ['rounds']);
  assert.deepEqual(kinds('morning brief'), ['brief']);
  assert.deepEqual(kinds('show me the first floor of surf'), ['units']);
  assert.deepEqual(kinds('open the sand tower'), ['web']);
  assert.deepEqual(kinds('floor plan of surf floor 3'), ['plan']);
  assert.deepEqual(kinds('what needs fixing and the floor plan'), ['work', 'plan']);
});

test('answers are counted from the records', () => {
  const p = planRequest('How many 4 bed rooms are on Surf floor 3?', START_FOCUS, dir);
  const want = dir.units.filter((u) => u.building === 'surf' && u.floor === 3 && u.beds === 4).length;
  assert.match(p.answer, new RegExp(`^${want} 4-bed rooms? on Surf floor 3, ${want * 4} beds in all\\.$`));
  assert.equal(p.steps[0].spec.beds, 4);
  assert.match(planRequest('how many beds in sail', START_FOCUS, dir).answer, /240 beds/);
  assert.match(planRequest('how many beds are there', START_FOCUS, dir).answer, /987 beds/);
});

test('what is not on record is said plainly, not guessed', () => {
  for (const text of ['2504', 'room 9999', 'sail floor 9', 'what is the wifi password', '', 'compare 2203', 'compare 2203 and 2203']) {
    const p = planRequest(text, START_FOCUS, dir);
    assert.equal(p.understood, false, text);
    assert.equal(p.steps.length, 0);
    assert.ok(p.answer.length > 10);
  }
  assert.match(planRequest('2504', START_FOCUS, dir).answer, /no room 2504/);
  assert.match(planRequest('sail floor 9', START_FOCUS, dir).answer, /floors 1 to 5/);
  assert.match(planRequest('floor plan of sand', START_FOCUS, dir).answer, /no architect sheet/);
  assert.equal(readRequest('top floor of sail', dir).floor, -1);
  assert.equal(planRequest('top floor of sail', START_FOCUS, dir).focus.floor, 5);
});

const ask = (text, work) => planRequest(text, START_FOCUS, dir, work);
const sum = (f, n = () => 1) => dir.units.filter(f).reduce((t, u) => t + n(u), 0);

test('a floor or two buildings are counted as asked, and the answer says what was counted', () => {
  const second = sum((u) => u.floor === 2);
  assert.match(ask('How many rooms on floor 2?').answer, new RegExp(`^${second} rooms on floor 2 across all three buildings`));
  assert.match(ask('How many rooms on floor 2?').answer, new RegExp(`Sail ${sum((u) => u.building === 'sail' && u.floor === 2)},`));
  assert.match(ask('how many beds in sail and surf').answer, /^650 beds in Sail and Surf.*Sail 240, Surf 410\.$/);
  assert.match(ask('how many floor 2 beds in sail').answer, new RegExp(`^${sum((u) => u.building === 'sail' && u.floor === 2, (u) => u.beds)} beds`));
  assert.match(ask('floor 2').answer, /on Sail floor 2/);
});

test('bathrooms, models and floors are counted for real', () => {
  assert.match(ask('how many bathrooms in surf').answer, new RegExp(`^${sum((u) => u.building === 'surf', (u) => u.baths)} bathrooms in Surf`));
  assert.match(ask('how many rooms have a 3D model').answer, new RegExp(`^${sum((u) => u.hasModel)} rooms with a 3D model`));
  assert.match(ask('how many rooms in surf without a 3d model').answer, new RegExp(`^${sum((u) => u.building === 'surf' && !u.hasModel)} rooms without`));
  assert.match(ask('how many floors in sail').answer, /floors 1 to 5/);
});

test('a condition the records cannot answer never gets a total', () => {
  for (const text of ['how many empty rooms in sail', 'vacant rooms', 'how many rooms are occupied', 'accessible rooms in surf', 'how many residents in sand', 'who lives in 2203',
    'how many carpeted rooms', 'how many bedrooms in sail', 'list rooms with a balcony', 'how many 3 bed rooms in surf', 'sail floor 10', 'how many rooms on floor 12', 'how many high priority jobs']) {
    const p = ask(text);
    assert.equal(p.understood, false, `${text}: ${p.answer}`);
    assert.equal(p.steps.length, 0, text);
  }
  assert.match(ask('accessible rooms in surf').answer, /floor map labels them ADA/);
  assert.equal(ask('note: resident called about the sink').understood, true);
});

test('questions about jobs are answered from the jobs, not the rooms', () => {
  const jobs = [{ building: 'sail', floor: 2, roomId: '2203' }, { building: 'surf', floor: 3, roomId: '3307' }];
  assert.equal(ask('how many open jobs', { jobs, sample: false }).answer, '2 open jobs in Sail and Surf, logged on this device.');
  assert.equal(ask('how many repairs in sail', { jobs, sample: true }).answer, '1 open job in Sail, in the sample day.');
  assert.match(ask('how many rooms need fixing on surf floor 1', { jobs, sample: false }).answer, /^0 open jobs on Surf floor 1/);
  assert.match(ask('any repairs in sand', { jobs, sample: false }).answer, /not Sand/);
});

test('a tower tab behind another page keeps up with the selection', () => {
  let s = showTab(opened(), 'p1', [activeHash(opened().panels[0]), '#/maintenance'], 1, rooms);
  s = selectFocus(s, 'p2', at('surf-3207'), rooms);
  assert.equal(activeHash(s.panels[0]), '#/maintenance');
  s = showTab(s, 'p1', s.panels[0].tabs, 0, rooms);
  assert.equal(activeHash(s.panels[0]), '#/tower/surf/2/hall/surf-3207');
  assert.ok(s.panels.every((p) => p.focus.roomId === 'surf-3207'));
});

test('undo brings a panel back without losing what was typed since', () => {
  const before = addPanel(opened(), { kind: 'note', text: 'old' }).state;
  const id = before.panels.at(-1).id;
  const now = removePanel({ panels: before.panels.map((p) => (p.id === id ? { ...p, text: 'new words' } : p)) }, 'p2');
  const back = restore(before, now);
  assert.equal(back.panels.length, before.panels.length);
  assert.equal(back.panels.at(-1).text, 'new words');
});

test('the browser box finds rooms and pages by plain words', () => {
  assert.equal(searchSite('2203', pages, dir)[0].hash, '#/tower/sail/2/sail-2203');
  assert.equal(searchSite('surf tower', pages, dir)[0].title, 'Surf tower');
  assert.equal(searchSite('maintenance', pages, dir)[0].hash, '#/maintenance');
  assert.deepEqual(searchSite('zzzz', pages, dir), []);
  assert.ok(searchSite('', pages, dir).length > 3);
  assert.ok(pages.every((p) => isSiteHash(p.hash)));
  assert.equal(addressOf('#/tower/sail/2'), 'vv://tower/sail/2');
  assert.equal(pageTitle('#/tower/sail/2/hall/sail-2203', pages, rooms), 'Sail 2203');
  assert.equal(pageTitle('#/map', pages, rooms), 'Floor map & room checker');
});

test('sizes read as feet, and furniture is turned only when it has to be', () => {
  assert.equal(feet(197), '16′ 5″');
  assert.equal(feet(144), '12′');
  assert.equal(feet(71.5), '5′ 11.5″');
  assert.equal(fitPiece({ lengthIn: 60, widthIn: 100 }, { widthIn: 75, depthIn: 32 }).turned, true);
  assert.equal(fitPiece({ lengthIn: 180, widthIn: 144 }, { widthIn: 75, depthIn: 32 }).turned, false);
  assert.equal(fitPiece({ lengthIn: 60, widthIn: 60 }, { widthIn: 75, depthIn: 32 }), null);
});
