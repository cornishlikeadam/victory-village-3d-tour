import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  contactsToVcf,
  csvToSheet,
  evalCell,
  hasShiftConflict,
  parseDurationMinutes,
  parseQuickTask,
  sheetToCsv,
  vcfToContacts,
} from '../src/ops/formula.ts';
import { createSeedState } from '../src/ops/seed.ts';
import {
  adjustInventoryStock,
  approveShiftSwap,
  assignContactToProject,
  lowStockItems,
  requestShiftSwap,
  shareSurveyToChannel,
  startTimer,
  stopTimer,
  submitSurveyResponse,
  toggleShiftBreak,
  unassignContactFromProject,
} from '../src/ops/store.ts';
import { addPanel, isSiteHash, readPad } from '../src/pad/state.ts';
import { sitePages } from '../src/pad/catalog.ts';

const { rooms } = JSON.parse(readFileSync(new URL('../src/data/journeyRooms.json', import.meta.url), 'utf8'));

test('spreadsheet formulas evaluate ranges, conditionals, arithmetic, and reject cycles', () => {
  const cells = {
    A1: '10',
    A2: '20',
    A3: '30',
    B1: '=SUM(A1:A3)',
    B2: '=AVERAGE(A1:A3)',
    B3: '=COUNT(A1:A3)',
    B4: '=MIN(A1:A3)',
    B5: '=MAX(A1:A3)',
    B6: '=ROUND(B2/3, 2)',
    B7: '=IF(B1>=60,"Ready","Short")',
    B8: '=(A1+A2)*2',
    C1: '=C2',
    C2: '=C1',
  };
  assert.equal(evalCell('B1', cells), '60');
  assert.equal(evalCell('B2', cells), '20');
  assert.equal(evalCell('B3', cells), '3');
  assert.equal(evalCell('B4', cells), '10');
  assert.equal(evalCell('B5', cells), '30');
  assert.equal(evalCell('B6', cells), '6.67');
  assert.equal(evalCell('B7', cells), 'Ready');
  assert.equal(evalCell('B8', cells), '60');
  assert.equal(evalCell('C1', cells), '#CYCLE!');
});

test('spreadsheet CSV export and import round-trips cell values', () => {
  const cells = { A1: 'Building', B1: 'Units', A2: 'Sand', B2: '114', A3: 'Surf', B3: '115' };
  const csv = sheetToCsv(cells, 3, 2);
  const parsed = csvToSheet(csv);
  assert.equal(parsed.rows, 3);
  assert.equal(parsed.cols, 2);
  assert.equal(parsed.cells.A2, 'Sand');
  assert.equal(parsed.cells.B3, '115');
});

test('time duration parser handles colon, minutes, hours, and combined forms', () => {
  assert.equal(parseDurationMinutes('1:30'), 90);
  assert.equal(parseDurationMinutes('45m'), 45);
  assert.equal(parseDurationMinutes('1.5h'), 90);
  assert.equal(parseDurationMinutes('2h 15m'), 135);
  assert.equal(parseDurationMinutes('90'), 90);
  assert.equal(parseDurationMinutes(''), null);
});

test('quick-add parser extracts priority, tags, room number, due word, and contact mention', () => {
  const seed = createSeedState();
  const parsed = parseQuickTask('Check Surf 3307 closet !high #surf #floor-3 @maya friday', seed.contacts);
  assert.equal(parsed.priority, 'high');
  assert.deepEqual(parsed.tags, ['surf', 'floor-3']);
  assert.equal(parsed.assigneeId, 'c-maya');
  assert.equal(parsed.roomNumber, '3307');
  assert.equal(parsed.due, 'Friday');
  assert.match(parsed.title, /Check Surf 3307 closet/);
});

test('vCard export and import preserves core contact details', () => {
  const seed = createSeedState();
  const vcf = contactsToVcf(seed.contacts.slice(0, 2));
  const back = vcfToContacts(vcf);
  assert.equal(back.length, 2);
  assert.equal(back[0].name, seed.contacts[0].name);
  assert.equal(back[0].email, seed.contacts[0].email);
});

test('shift overlap detection handles daytime and overnight wrap shifts', () => {
  const shifts = [
    { id: 's1', personId: 'c-maya', personName: 'Maya', role: 'RA', location: 'Surf Rounds', dayOffset: 0, startHour: 22, endHour: 2, status: 'scheduled' },
  ];
  assert.ok(hasShiftConflict(shifts, { personId: 'c-maya', dayOffset: 0, startHour: 23, endHour: 24 }));
  assert.ok(hasShiftConflict(shifts, { personId: 'c-maya', dayOffset: 1, startHour: 1, endHour: 3 }));
  assert.equal(hasShiftConflict(shifts, { personId: 'c-maya', dayOffset: 1, startHour: 2, endHour: 6 }), null);
});

test('ops reducers handle contact assignment, survey broadcast, inventory pull, breaks, swaps, and timer', () => {
  let state = createSeedState();
  const projId = state.projects[0].id;
  state = assignContactToProject(state, projId, 'c-marcus');
  assert.ok(state.projects[0].contactIds.includes('c-marcus'));
  state = unassignContactFromProject(state, projId, 'c-marcus');
  assert.ok(!state.projects[0].contactIds.includes('c-marcus'));

  const beforeMsgs = state.messages.length;
  state = shareSurveyToChannel(state, 'srv-services', 'ch-surf-3');
  assert.equal(state.messages.length, beforeMsgs + 1);
  assert.equal(state.messages.at(-1).surveyId, 'srv-services');

  const beforeRsp = state.surveys[0].responses.length;
  state = submitSurveyResponse(state, 'srv-services', { respondentLabel: 'Student Z', answers: { 'q-1': 5 } });
  assert.equal(state.surveys[0].responses.length, beforeRsp + 1);

  const beforeQty = state.inventory.find((i) => i.sku === 'PLMB-PTRAP').onHand;
  state = adjustInventoryStock(state, 'PLMB-PTRAP', 'pull', 1, { roomNumber: '2203', note: 'Test pull' });
  assert.equal(state.inventory.find((i) => i.sku === 'PLMB-PTRAP').onHand, beforeQty - 1);
  assert.ok(lowStockItems(state.inventory).length > 0);

  state = toggleShiftBreak(state, 'sh-1', '15 min');
  assert.equal(state.shifts.find((s) => s.id === 'sh-1').status, 'break');
  state = toggleShiftBreak(state, 'sh-1');
  assert.equal(state.shifts.find((s) => s.id === 'sh-1').status, 'active');

  state = requestShiftSwap(state, 'sh-1', 'c-maya', 'Maya Lin', 'Quick break');
  const swapId = state.swaps[0].id;
  state = approveShiftSwap(state, swapId);
  assert.equal(state.shifts.find((s) => s.id === 'sh-1').personId, 'c-maya');

  const startMs = Date.UTC(2026, 11, 28, 12, 0, 0);
  state = startTimer(state, { propertyId: 'vv-surf', personName: 'Maya', taskLabel: 'Check' }, new Date(startMs).toISOString());
  const beforeEntries = state.timeEntries.length;
  state = stopTimer(state, startMs + 30 * 60_000);
  assert.equal(state.activeTimer, null);
  assert.equal(state.timeEntries.length, beforeEntries + 1);
  assert.equal(state.timeEntries[0].minutes, 30);
});

test('directory pad supports new ops panel kinds and all ops routes pass isSiteHash', () => {
  let pad = { panels: [] };
  pad = addPanel(pad, { kind: 'contacts', contactId: 'c-marcus' }).state;
  pad = addPanel(pad, { kind: 'projects' }).state;
  const loaded = readPad(JSON.parse(JSON.stringify(pad)), rooms);
  assert.equal(loaded.panels.length, 2);
  assert.equal(loaded.panels[0].kind, 'contacts');
  assert.equal(loaded.panels[0].contactId, 'c-marcus');
  assert.equal(loaded.panels[1].kind, 'projects');

  const pages = sitePages([], null);
  for (const p of pages) assert.ok(isSiteHash(p.hash), `invalid hash ${p.hash}`);
  assert.ok(pages.some((p) => p.hash === '#/ops/comms'));
  assert.ok(pages.some((p) => p.hash === '#/ops/shifts'));
  assert.ok(pages.some((p) => p.hash === '#/ops/inventory'));
});
