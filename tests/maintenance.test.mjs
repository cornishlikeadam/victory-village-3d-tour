import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeTasks, tasksForRoom, roomMarkers, upsertTask, removeTask, setTaskStatus, taskTotals, newTaskId, roomKey, dispatchSummary, estimateCompletion,
} from '../src/lib/maintenance.ts';

const task = (over = {}) => ({
  id: 'a', roomId: '2106', building: 'sail', floor: 1, category: 'Plumbing', priority: 'medium', status: 'open',
  note: 'Leak under the sink', createdAt: '2026-12-22T10:00:00Z', updatedAt: '2026-12-22T10:00:00Z', ...over,
});

test('normalize keeps valid tasks and drops damaged ones', () => {
  const list = normalizeTasks([
    task(),
    task({ id: 'a' }), // duplicate id
    task({ id: 'b', building: 'sand' }),
    task({ id: 'c', floor: 'x' }),
    task({ id: 'd', category: 'Rocket science', priority: 'urgent', status: 'later' }),
    null,
    'nope',
  ]);
  assert.deepEqual(list.map((t) => t.id), ['a', 'd']);
  assert.equal(list[1].category, 'Other');
  assert.equal(list[1].priority, 'medium');
  assert.equal(list[1].status, 'open');
  assert.deepEqual(normalizeTasks({ items: [] }), []);
});

test('tasksForRoom filters by room and puts open high-priority work first', () => {
  const list = [
    task({ id: 'done', status: 'done', priority: 'high' }),
    task({ id: 'low', priority: 'low' }),
    task({ id: 'high', priority: 'high' }),
    task({ id: 'other', roomId: '2107' }),
  ];
  assert.deepEqual(tasksForRoom(list, 'sail', 1, '2106').map((t) => t.id), ['high', 'low', 'done']);
  assert.deepEqual(tasksForRoom(list, 'surf', 1, '2106'), []);
});

test('room markers count open work and colour it by the highest priority', () => {
  const list = [
    task({ id: 'a', priority: 'low' }),
    task({ id: 'b', priority: 'high' }),
    task({ id: 'c', priority: 'medium', status: 'doing' }),
    task({ id: 'd', priority: 'high', status: 'done' }),
    task({ id: 'e', roomId: '2107', priority: 'medium', status: 'done' }),
  ];
  const markers = roomMarkers(list);
  assert.deepEqual(markers[roomKey('sail', 1, '2106')], { count: 3, tone: 'high' });
  assert.deepEqual(markers[roomKey('sail', 1, '2107')], { count: 0, tone: 'done' });
});

test('upsert, status changes and removal keep the list consistent', () => {
  let list = upsertTask([], task());
  list = upsertTask(list, task({ note: 'Updated' }));
  assert.equal(list.length, 1);
  assert.equal(list[0].note, 'Updated');
  list = setTaskStatus(list, 'a', 'doing', '2026-12-22T11:00:00Z');
  assert.equal(list[0].status, 'doing');
  assert.equal(list[0].updatedAt, '2026-12-22T11:00:00Z');
  assert.deepEqual(removeTask(list, 'a'), []);
});

test('totals separate open, in progress, done, high and rooms', () => {
  const list = [
    task({ id: 'a', priority: 'high' }),
    task({ id: 'b', status: 'doing' }),
    task({ id: 'c', status: 'done' }),
    task({ id: 'd', roomId: '2107', priority: 'high' }),
  ];
  assert.deepEqual(taskTotals(list), { open: 2, doing: 1, done: 1, high: 2, rooms: 2 });
});

test('task ids are stable for a given clock and random value', () => {
  assert.equal(newTaskId(1000, 0.5), newTaskId(1000, 0.5));
  assert.notEqual(newTaskId(1000, 0.5), newTaskId(1001, 0.5));
});

test('dispatch groups open work by trade and leaves done tasks out', () => {
  const list = [
    task({ id: 'a', category: 'Plumbing', priority: 'high', roomId: '2106' }),
    task({ id: 'b', category: 'Plumbing', priority: 'low', roomId: '2107' }),
    task({ id: 'c', category: 'HVAC', priority: 'medium', roomId: '2112' }),
    task({ id: 'd', category: 'Electrical', status: 'done' }),
  ];
  const dispatch = dispatchSummary(list, 'Victory Village · Sail');
  assert.deepEqual(dispatch.groups.map((g) => [g.trade, g.tasks.length]), [['Water', 2], ['AC & heat', 1]]);
  assert.match(dispatch.subject, /3 open/);
  assert.match(dispatch.body, /WATER \(2\)/);
  assert.match(dispatch.body, /2106 · HIGH/);
  assert.doesNotMatch(dispatch.body, /Electrical/);
});

test('the estimate grows as adherence drops and a long-lead part adds a month', () => {
  const list = Array.from({ length: 12 }, (_, i) => task({ id: `t${i}`, priority: 'high' }));
  const full = estimateCompletion(list, 1);
  const none = estimateCompletion(list, 0);
  assert.ok(none.days > full.days);
  assert.ok(full.days < 7);
  const glass = estimateCompletion([task({ longLead: true })], 1);
  assert.ok(glass.days >= 30);
  assert.equal(glass.label, '1 month');
  assert.equal(estimateCompletion([], 1).label, 'clear');
  assert.equal(estimateCompletion([task()], 1).label, '2 hours');
});

test('a bigger crew shortens the estimate', () => {
  const list = Array.from({ length: 8 }, (_, i) => task({ id: `c${i}`, priority: 'high' }));
  assert.ok(estimateCompletion(list, 1, 2).days < estimateCompletion(list, 1, 1).days);
  assert.ok(estimateCompletion(list, 1, 0.5).days > estimateCompletion(list, 1, 1).days);
});
