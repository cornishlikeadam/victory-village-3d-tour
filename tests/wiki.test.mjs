import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer, keywords, pickedQuestion, reply, shelves, topicsOf } from '../src/wiki/answer.ts';
import { EXAMPLES, readQuestion, TOPICS } from '../src/wiki/parse.ts';
import { passesPerHour } from '../src/wiki/passes.ts';
import { makeDirectory } from '../src/pad/directory.ts';
import { sitePages } from '../src/pad/catalog.ts';
import { joinRooms } from '../src/furniture/counts.ts';
import { roomLights } from '../src/progress/progress.ts';
import { createSeedState } from '../src/ops/seed.ts';
import { buildLayout } from '../src/tower/layout.ts';
import { listCameras, startWall } from '../src/cameras/cameras.ts';

const json = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'));
const packs = json('renderPacks'), directory = json('directory'), roster = json('journeyRooms').rooms;
const dir = makeDirectory(directory, roster, packs);
const repair = (id, room, building, category, status, note, created, updated) => ({ id, roomId: room, building, floor: Number(room[1]), category, priority: 'medium', status, note, longLead: false, createdAt: `${created}T09:00:00.000Z`, updatedAt: `${updated}T09:00:00.000Z` });
export const facts = {
  today: '2026-12-28', dir, addresses: Object.fromEntries(Object.entries(directory.buildings).map(([k, b]) => [k, b.address])),
  lights: roomLights(dir.units, packs, new Set(['2106'])), furniture: joinRooms(json('furniture'), dir.units),
  files: Object.fromEntries(Object.entries(packs).flatMap(([n, p]) => (p.glbFile ? [[n, p.glbFile]] : []))),
  repairs: [
    repair('a', '3307', 'surf', 'Plumbing', 'done', 'Sink drips', '2026-12-01', '2026-12-03'),
    repair('b', '3307', 'surf', 'Plumbing', 'open', 'Sink drips again', '2026-12-20', '2026-12-20'),
    repair('c', '2203', 'sail', 'Electrical', 'done', 'Dead outlet', '2026-12-10', '2026-12-14'),
  ],
  marks: { 2106: '2026-12-22T10:00:00.000Z' }, arranged: ['surf-3307'], walkthroughs: new Set(), ops: createSeedState(), pages: sitePages([], null),
  cameras: [{ id: 'one', name: 'Sand lobby', building: 'sand', floor: 1, onWall: true, perHour: 12 }, { id: 'two', name: 'Surf floor 3 hall', building: 'surf', floor: 3, onWall: true, perHour: 40 }],
};
const ask = (q, last) => reply(facts, q, last);
const topic = (q) => ask(q).sections.map((s) => s.topic);

test('every question KJ listed reaches the right records', () => {
  for (const [question, wanted] of [
    ['which room is similar to 3307', 'similar'], ['What maintenance problems does 2203 have a history of?', 'problems'], ["What's the history on 3307?", 'history'],
    ['Who stays in this room 2106?', 'residents'], ['How many times has somebody walked in front of camera one?', 'cameras'], ['How many times has somebody been registered going in the building?', 'entries'],
    ['Who owes something', 'money'], ['what damages do maintenance need to get done?', 'repairs'], ['How long does it take to complete a project on average?', 'duration'],
  ]) assert.deepEqual(topic(question), [wanted], question);
});
test('more everyday ways of asking', () => {
  for (const [question, wanted] of [
    ['how many beds are in Sail', 'count'], ['how big is 1102', 'size'], ['how many desks on surf floor 3', 'furniture'], ['3307', 'about'], ['tell me about room 2106', 'about'], ['compare 1102 and 2106', 'compare'],
    ['who is working today', 'shifts'], ['who do I call about a leak', 'contacts'], ['what parts are running low', 'stock'], ['how many hours were worked this week', 'time'], ['what do the surveys say', 'surveys'],
    ['which rooms have been checked in person', 'count'], ['how far along are the checks', 'checks'], ['where is the wifi password', 'pages'], ['address of sail', 'about'], ['how many projects are going in surf', 'projects'], ['what did the inspections find in sail', 'inspections'], ['how are the projects going', 'projects'], ['any messages about 2203', 'messages'], ['maintenence histroy of 3307', 'problems'],
  ]) assert.deepEqual(topic(question), [wanted], question);
});
test('questions can be joined, and each part keeps its place', () => {
  const { sections, question } = ask('What repairs need doing in Surf, and who do I call?');
  assert.deepEqual(sections.map((s) => s.topic), ['repairs', 'contacts']);
  assert.ok(question.parts.every((p) => p.place.buildings.join() === 'surf'));
  const two = ask('how many beds in Sail and what is the history of 3307').question.parts.map((p) => p.place);
  assert.deepEqual([two[0].buildings, two[1].rooms], [['sail'], ['3307']]);
  assert.equal(ask('how many rooms in Sail and Surf').sections.length, 1);
});
test('comparing can be joined with something else', () => {
  const { sections } = ask('compare 1102 and 2106, and what is the history');
  assert.deepEqual(sections.map((s) => s.topic), ['compare', 'history']);
  assert.match(sections[0].title, /1102 and Sail 2106/);
  assert.equal(ask('what is the difference between 1102, 2106 and 3307').sections[0].columns.length, 4);
});
test('a follow-up keeps the topic or the place', () => {
  const first = ask('What problems has 3307 had?');
  const same = ask('what about 2203?', first.question);
  assert.equal(same.sections[0].topic, 'problems');
  assert.match(same.sections[0].title, /2203/);
  const it = ask('who stays there?', first.question);
  assert.match(it.sections[0].title, /3307/);
  assert.match(it.notice, /3307/);
  // A new question about everything is not about the last room.
  assert.equal(ask('who owes money', first.question).question.carried, false);
});
test('nothing private or missing is made up', () => {
  const who = ask('Who lives in 2106?').sections[0];
  assert.match(who.text, /no resident names/);
  assert.equal(who.sources[0].origin, 'none');
  assert.match(ask('how many people entered Surf').sections[0].text, /Not recorded/);
  const camera = ask('how many people walked past camera one').sections[0];
  assert.match(camera.text, /12 times/);
  assert.match(camera.note, /No real camera/);
  assert.equal(camera.sources[0].origin, 'simulated');
  assert.match(ask('who passed camera nine').sections[0].text, /no camera 9/);
  assert.match(ask('who owes money').sections[0].text, /cannot say who owes/);
});
test('sample data is always labelled', () => {
  for (const id of ['inspections', 'money', 'shifts', 'contacts', 'projects', 'stock', 'time', 'messages', 'surveys']) {
    const [section] = answer(facts, pickedQuestion([id], { buildings: [], floors: [], rooms: [] }));
    assert.ok(section.sources.some((s) => s.origin === 'sample'), id);
  }
});
test('a room that does not exist is said, not answered', () => {
  const { sections, notice } = ask('history of 3999');
  assert.equal(sections.length, 0);
  assert.match(notice, /no room 3999/);
});
test('similar rooms are ranked, with the room itself left out', () => {
  const { rows, text } = ask('rooms similar to 3307').sections[0];
  assert.equal(rows.length, 8);
  assert.ok(!rows.some((r) => r.cells[0].includes('3307')));
  const me = dir.byNumber.get('3307'), first = dir.byNumber.get(rows[0].cells[0].match(/\d{4}/)[0]);
  assert.equal(first.beds, me.beds);
  assert.match(text, /closest/);
});
test('a question about checks can also name beds and floors', () => {
  const { title, total } = ask('which 4 bed rooms on floor 3 have not been checked').sections[0];
  assert.match(title, /4 beds/);
  assert.equal(total, dir.units.filter((u) => u.beds === 4 && u.floor === 3).length);
});
test('averages and sums come from the records', () => {
  assert.match(ask('how long do repairs take on average').sections[0].text, /3 days on average.*2 finished repairs/);
  const beds = dir.units.filter((u) => u.building === 'surf' && u.floor === 3).reduce((n, u) => n + u.beds, 0);
  assert.match(ask('how many beds on Surf floor 3').sections[0].text, new RegExp(`${beds} beds`));
  assert.equal(ask('open repairs in 3307').sections[0].rows.length >= 1, true);
  assert.match(ask('problems 3307').sections[0].text, /plumbing/i);
});
test('any other words search every record', () => {
  const guide = facts.ops.wikiPages[0];
  const { sections } = ask(`what does the wiki say about ${guide.title}`);
  assert.equal(sections[0].topic, 'pages');
  assert.ok(sections[0].rows.some((r) => r.cells[0].includes(guide.title)));
  assert.match(ask('zebra xylophone').sections[0].text, /No record/);
  assert.deepEqual(keywords('What is the room?'), []);
});
test('every topic answers for every kind of place, in plain words', () => {
  const places = [{ buildings: [], floors: [], rooms: [] }, { buildings: ['sand'], floors: [], rooms: [] }, { buildings: ['surf'], floors: [3], rooms: [] }, { buildings: [], floors: [9], rooms: [] }, ...['1102', '2106', '3407'].map((r) => ({ buildings: [], floors: [], rooms: [r] })), { buildings: [], floors: [], rooms: ['1102', '3307'] }];
  assert.ok(TOPICS.length >= 20);
  for (const place of places) for (const section of answer(facts, pickedQuestion(TOPICS.map((t) => t.id), place))) {
    const all = JSON.stringify(section);
    assert.ok(section.text.trim(), section.topic);
    assert.doesNotMatch(all, /undefined|NaN|\[object|Infinity|\bnull\b/, `${section.topic} ${all.slice(0, 300)}`);
    for (const row of section.rows ?? []) assert.equal(row.cells.length, section.columns.length, section.topic);
  }
});
test('an empty device with no sample still answers', () => {
  const blank = Object.fromEntries(Object.entries(facts.ops).map(([k, v]) => [k, Array.isArray(v) ? [] : v]));
  const bare = { ...facts, repairs: [], marks: {}, arranged: [], ops: { ...blank, isSample: false }, cameras: undefined };
  for (const s of answer(bare, pickedQuestion(TOPICS.map((t) => t.id), { buildings: [], floors: [], rooms: [] }))) assert.doesNotMatch(JSON.stringify(s), /undefined|NaN|Infinity/, s.topic);
  assert.ok(shelves(bare).length >= 15);
});
test('the examples and the topic buttons all read as what they say', () => {
  for (const q of EXAMPLES) assert.ok(!topicsOf(facts, readQuestion(q, { isRoom: (n) => dir.byNumber.has(n), today: facts.today })).includes('pages'), q);
  for (const t of TOPICS) assert.deepEqual(topic(`${t.ask.replace(/\?$/, '')} in Surf`), [t.id], t.ask);
});
test('camera passes are counted from the drawn walkers', () => {
  const layout = buildLayout('surf', roster, json('towerModels'));
  const cameras = listCameras(layout), counts = cameras.map((c) => passesPerHour(layout, c));
  assert.ok(counts.some((n) => n > 0));
  // Somebody pacing inside a lobby never leaves the picture, and still walks past.
  assert.ok(counts[cameras.findIndex((c) => c.id === startWall(cameras)[0])] > 0);
  assert.deepEqual(counts, cameras.map((c) => passesPerHour(layout, c)));
  assert.ok(counts.every((n) => Number.isInteger(n) && n >= 0 && n < 10_000));
});
