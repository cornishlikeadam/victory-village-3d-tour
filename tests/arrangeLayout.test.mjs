import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  boxesFromCells, canStand, decodeLayout, encodeLayout, findProblems, fitLayout, footprintCorners, hashWithLayout, keepInside,
  layoutFromHash, overlapDepth, placeFootprint, recordStep, slideMove, snapMove, stepMove, tidyTurn, undoStep,
} from '../src/room-tools/arrange/layout.ts';
import {
  arrangeStore, cancelDrag, dragPiece, endDrag, openRoom, placePiece, resetRoom, selectPiece, setUnlocked, undoMove,
} from '../src/room-tools/arrange/store.ts';
import { decodeFinishState, encodeFinishState, setSlotStyle, initialFinishState, hashWithFinish } from '../src/finish-studio/state.ts';

const close = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-6, message ?? `${a} is not ${b}`);
const box = (id, x, z, hx, hz, angle = 0, more = {}) => ({ id, x, z, hx, hz, angle, label: id, kind: id, ...more });
const move = (dx, dz, turn = 0) => ({ dx, dz, turn });
const bounds = { minX: 0, maxX: 5, minZ: 0, maxZ: 4 };
// The chair is tucked under the table, the bed touches the west wall, and a short wall splits the north side.
const plan = () => ({
  bounds,
  pieces: [box('bed', 0.5, 1, 0.5, 1), box('table', 3.5, 3, 0.6, 0.4), box('chair', 3.5, 2.6, 0.25, 0.25), box('desk', 4.4, 0.5, 0.6, 0.3)],
  fixed: [box('wall-w', -0.05, 2, 0.05, 2), box('wall-mid', 2.5, 0.75, 0.05, 0.75)],
});

/** A room with nothing built in: both plans are the same. */
const same = (plan) => ({ plan, openPlan: plan });

test('a move shifts and turns about the piece itself, the same way round as three.js', () => {
  const at = placeFootprint(box('a', 1, 2, 1, 0.5), move(0.5, -1, Math.PI / 2));
  assert.deepEqual([at.x, at.z], [1.5, 1]);
  // rotation.y = 90 degrees sends +x to -z.
  const [, corner] = footprintCorners({ ...at, hz: 0 });
  close(corner.x, 1.5); close(corner.z, 0);
  close(tidyTurn(Math.PI * 2.5), Math.PI / 2);
});

test('pieces stay in the room, turned or not', () => {
  const bed = plan().pieces[0];
  assert.deepEqual(keepInside(bed, move(-9, 9), bounds), move(0, 2));
  const turned = keepInside(bed, move(-9, 0, Math.PI / 2), bounds);
  close(bed.x + turned.dx, 1);
  // Modelled 3 cm past the edge: it may stay there, and is not nudged by opening the tool.
  const proud = box('proud', 0.47, 1, 0.5, 0.5);
  close(keepInside(proud, move(0, 0), bounds).dx, 0);
  // Too big for the room: centred, never NaN.
  close(keepInside(box('huge', 2.5, 2, 4, 1), move(1, 0), bounds).dx, 0);
});

test('overlap follows the turned outline, not its upright box', () => {
  const a = box('a', 0, 0, 1, 0.1, Math.PI / 4);
  assert.equal(overlapDepth(a, box('b', 0.8, 0.8, 0.2, 0.2)), 0);
  assert.ok(overlapDepth(a, box('b', 0.6, -0.6, 0.2, 0.2)) > 0);
  assert.equal(overlapDepth(box('rug', 0, 0, 1, 1, 0, { low: 0, high: 0.02 }), box('shelf', 0, 0, 1, 1, 0, { low: 1.4, high: 2 })), 0);
});

test('only new overlaps are problems', () => {
  const room = plan();
  assert.deepEqual(findProblems(room, {}), []);
  assert.deepEqual(findProblems(room, { chair: move(0.2, 0.2) }), [], 'a tucked chair may move under its table');
  assert.deepEqual(findProblems(room, { bed: move(0, 1.5) }), [], 'sliding along a wall it touches');
  assert.deepEqual(findProblems(room, { desk: move(-0.9, 2.3) }), [
    { id: 'table', kind: 'piece', other: 'desk' }, { id: 'chair', kind: 'piece', other: 'desk' },
  ]);
  assert.deepEqual(findProblems(room, { desk: move(-0.9, 2.3) }, 'desk').map((p) => [p.id, p.other]), [['desk', 'table'], ['desk', 'chair']]);
  assert.deepEqual(findProblems(room, { bed: move(2, 0) }), [{ id: 'bed', kind: 'fixed', other: 'wall-mid' }]);
  const notch = { ...room, onFloor: (x, z) => !(x > 4.3 && z > 3) };
  assert.deepEqual(findProblems(notch, { desk: move(0.3, 3) }).map((p) => p.kind), ['outside']);
});

test('a piece modelled slightly into one wall piece can slide along the next', () => {
  const room = { bounds, pieces: [box('bed', 0.46, 1, 0.5, 0.9)], fixed: [box('w1', -0.05, 1, 0.05, 1), box('w2', -0.05, 3, 0.05, 1)] };
  assert.deepEqual(findProblems(room, { bed: move(0, 2) }), []);
  assert.equal(findProblems(room, { bed: move(-0.1, 2) }).length, 1);
});

test('snapping squares a turn, meets walls and neighbours, and finds home', () => {
  const room = plan();
  assert.deepEqual(snapMove(room, {}, 'desk', move(0.01, 0.02, 0.05)), move(0, 0));
  close(snapMove(room, {}, 'desk', move(-1, 1, 1.5)).turn, Math.PI / 2);
  close(4.4 + snapMove(room, {}, 'desk', move(-1.21, 0.1)).dx, 3.15, 'side against the middle wall');
  const beside = snapMove(room, { bed: move(0, 1.5) }, 'desk', move(-2.75, 2));
  close(4.4 + beside.dx, 1.6, 'side against the moved bed');
  assert.deepEqual(findProblems(room, { bed: move(0, 1.5), desk: beside }), []);
  assert.equal(snapMove(room, {}, 'desk', move(-1, 1, 0.6)).turn, 0.6, 'a clear angle is left alone');
  assert.deepEqual(snapMove(room, {}, 'gone', move(1, 1)), move(1, 1));
});

test('a piece never disappears into something built in', () => {
  const room = plan();
  room.fixed.push(box('block', 1, 3.5, 0.6, 0.5));
  const desk = room.pieces[3];
  // Into the block: it slides along it, or waits, but its middle stays out.
  assert.ok(!canStand(room, desk, move(-3.4, 3)));
  assert.deepEqual(slideMove(room, desk, move(-3.4, 2), move(-3.3, 3)), move(-3.3, 2));
  assert.equal(slideMove(room, desk, move(-3.4, 3), move(-3.3, 3.1)), undefined);
  assert.deepEqual(slideMove(room, desk, move(0, 0), move(-1, 2)), move(-1, 2));
  // The far side of a thin wall is still part of the home, by drag or by button.
  assert.ok(canStand(room, desk, move(-2.5, 0)));
  const over = stepMove(room, desk, move(-1.84, 0), move(-1.89, 0));
  assert.ok(over.dx < -1.95 && over.dx > -2, `${over.dx}`);
  // Something thicker stops it.
  assert.deepEqual(stepMove(room, desk, move(-3.4, 2.49), move(-3.4, 2.54)), move(-3.4, 2.49));
  // A piece the model itself has inside something can still be moved about.
  assert.ok(canStand(room, box('odd', 1, 3.5, 0.1, 0.1), move(0.1, 0)));
  // A cabinet high on the wall is not in the way of a chair.
  assert.ok(canStand({ fixed: [box('cabinet', 1, 1, 0.5, 0.5, 0, { low: 1.4 })] }, box('seat', 2, 1, 0.2, 0.2, 0, { low: 0, high: 0.9 }), move(-1, 0)));
  assert.deepEqual(fitLayout({ desk: move(-3.4, 3), bed: move(0, 1) }, room), { bed: move(0, 1) }, 'nor from an old save or a link');
});

test('merged walls become boxes that cover exactly the marked cells', () => {
  const grid = { nx: 4, nz: 3, x0: 1, z0: 2, cell: 0.5 };
  const on = [1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 1];
  const boxes = boxesFromCells(grid, (c) => on[c] === 1);
  const area = boxes.reduce((sum, b) => sum + 4 * b.hx * b.hz, 0);
  close(area, on.filter(Boolean).length * 0.25);
  on.forEach((v, c) => {
    const x = 1 + ((c % 4) + 0.5) * 0.5, z = 2 + (Math.floor(c / 4) + 0.5) * 0.5;
    assert.equal(boxes.some((b) => Math.abs(b.x - x) < b.hx && Math.abs(b.z - z) < b.hz), v === 1);
  });
  assert.equal(new Set(boxes.map((b) => b.id)).size, boxes.length);
});

test('undo goes back one step at a time and forgets the oldest', () => {
  let history = { past: [], present: {} };
  assert.equal(undoStep(history), history);
  assert.equal(recordStep(history, {}), history, 'no change is no step');
  for (let i = 1; i <= 60; i++) history = recordStep(history, { bed: move(i, 0) });
  assert.equal(history.past.length, 50);
  assert.deepEqual(undoStep(history).present, { bed: move(59, 0) });
});

test('a layout survives the trip through a link, whatever the ids', () => {
  const layout = { Piece_Bed_1: move(1.2, -0.35, Math.PI / 2), 'Desk.001 ü~!&=': move(0, 0.4), 'a%2E+b': move(-3, 0, -Math.PI / 4) };
  const text = encodeLayout(layout);
  assert.match(text, /Piece_Bed_1~120~-35~90/);
  const hash = hashWithLayout('#/tower/surf/4/surf-3407', layout);
  assert.deepEqual(layoutFromHash(hash), layout);
  assert.deepEqual(layoutFromHash(hash.replaceAll('~', '%7E').replaceAll('!', '%21').replaceAll('$', '%24')), layout, 'links re-escaped by a chat app');
  assert.equal(encodeLayout({ a: move(0.001, 0, Math.PI * 2) }), '');
});

test('a link carries finishes and furniture side by side', () => {
  const finish = setSlotStyle({ ...initialFinishState(), light: 'sunset' }, 'walls', { hex: '#b7c0ad', finish: 'matte' });
  const plain = hashWithFinish('#/tower/surf/4/surf-3407', finish);
  // Ids made of finish words are the worst case for the finish reader.
  const layout = { matte: move(1, 0), 'x.gloss.ffffff': move(0, 1) };
  const hash = hashWithLayout(plain, layout);
  assert.equal(encodeFinishState(decodeFinishState(hash.split('?')[1])), encodeFinishState(finish));
  assert.deepEqual(layoutFromHash(hash), layout);
  assert.equal(hashWithLayout(hash, {}), plain);
  assert.equal(hashWithLayout(hash, layout), hash);
  assert.equal(layoutFromHash('#/tower/surf'), undefined);
  assert.equal(layoutFromHash('#/a?tool=wipe'), undefined);
});

test('a hostile or broken link is ignored piece by piece', () => {
  for (const bad of [null, 7, {}, '', '!!!', '~~~', 'bed', 'bed~1~2', 'bed~1~2~3~4', 'bed~1e3~0~0', 'bed~NaN~0~0', 'bed~9999~0~0', 'bed~0~0~720', '__proto__~1~1~1', 'b<i>~1~1~1', '$zzzz~1~1~1', `${'x'.repeat(81)}~1~1~1`, 'a~1~1~1!'.repeat(2000)]) {
    assert.deepEqual(decodeLayout(bad), {}, String(bad).slice(0, 40));
  }
  assert.deepEqual(decodeLayout('bed~1~0~0!oops!desk~0~5~0'), { bed: move(0.01, 0), desk: move(0, 0.05) });
  assert.deepEqual(fitLayout(decodeLayout('bed~1999~0~0!ghost~5~5~5'), plan()), { bed: move(4, 0) });
});

let disk, full;
beforeEach(() => {
  disk = new Map(); full = false;
  globalThis.localStorage = {
    getItem: (k) => disk.get(k) ?? null,
    setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); disk.set(k, v); },
    removeItem: (k) => { disk.delete(k); },
  };
  openRoom('elsewhere', same({ bounds, pieces: [], fixed: [] }));
});
const state = () => arrangeStore.get();

test('a drag is one undo step, saved when it ends, per room', () => {
  openRoom('r1', same(plan()));
  dragPiece('desk', move(-0.5, 0.5));
  dragPiece('desk', move(-1.004, 1));
  assert.equal(disk.size, 0);
  endDrag();
  assert.deepEqual(state().layout, { desk: move(-1, 1) });
  assert.equal(state().past.length, 1);
  placePiece('desk', move(-1, 1.05));
  openRoom('r2', same(plan()));
  assert.deepEqual(state().layout, {});
  assert.equal(state().selected, undefined);
  openRoom('r1', same(plan()));
  assert.deepEqual(state().layout, { desk: move(-1, 1.05) });
});

test('undo and reset', () => {
  openRoom('r1', same(plan()));
  placePiece('desk', move(-1, 1));
  placePiece('bed', move(0, 1));
  resetRoom();
  assert.deepEqual(state().layout, {});
  assert.equal(disk.size, 0, 'a reset room leaves nothing behind');
  undoMove();
  assert.deepEqual(Object.keys(state().layout).sort(), ['bed', 'desk']);
  undoMove(); undoMove(); undoMove();
  assert.deepEqual(state().layout, {});
});

test('switching rooms or reopening mid-drag drops the drag', () => {
  openRoom('r1', same(plan()));
  dragPiece('desk', move(-1, 1));
  openRoom('r2', same(plan()));
  assert.equal(state().before, undefined);
  endDrag();
  assert.equal(disk.size, 0);
  openRoom('r1', same(plan()));
  assert.deepEqual(state().layout, {});
  dragPiece('desk', move(-1, 1));
  cancelDrag();
  assert.deepEqual(state().layout, {});
  assert.equal(state().past.length, 0);
});

test('reopening the same room keeps its undo steps', () => {
  openRoom('r1', same(plan()));
  placePiece('desk', move(-1, 1));
  selectPiece('desk');
  openRoom('r1', same(plan()));
  assert.equal(state().past.length, 1);
  assert.equal(state().selected, 'desk');
  selectPiece('ghost');
  assert.equal(state().selected, undefined);
  placePiece('ghost', move(1, 1));
  placePiece('desk', move(NaN, 1));
  assert.deepEqual(state().layout, { desk: move(-1, 1) });
});

test('a changed model drops only the pieces that are gone or stand somewhere else', () => {
  openRoom('r1', same(plan()));
  for (const id of ['bed', 'desk', 'chair']) placePiece(id, move(0.1, 0.5));
  openRoom('r2', same(plan()));
  const next = plan();
  next.pieces = next.pieces.filter((p) => p.id !== 'chair').map((p) => (p.id === 'desk' ? { ...p, x: p.x - 1 } : p));
  openRoom('r1', same(next));
  assert.deepEqual(state().layout, { bed: move(0.1, 0.5) });
});

test('broken saves and storage that is full or missing never throw', () => {
  for (const junk of ['{', '7', 'null', '[]', '{"layout":5,"homes":3}', '{"layout":"bed~1~1~1"}', '{"layout":"bed~1~1~1","homes":{"bed":"x"}}']) {
    disk.set('vv3d-arrange:r1', junk);
    openRoom('r1', same(plan()));
    assert.deepEqual(state().layout, {}, junk);
    openRoom('r2', same(plan()));
  }
  full = true;
  openRoom('r3', same(plan()));
  placePiece('desk', move(-1, 1));
  assert.equal(state().unsaved, true);
  openRoom('r2', same(plan()));
  openRoom('r3', same(plan()));
  assert.deepEqual(state().layout, { desk: move(-1, 1) }, 'kept until the page closes');
  full = false;
  placePiece('desk', move(-1, 1.2));
  assert.equal(state().unsaved, false);
  delete globalThis.localStorage;
  openRoom('r4', same(plan()));
  placePiece('desk', move(-1, 1));
  assert.equal(state().unsaved, true);
  resetRoom();
  assert.deepEqual(state().layout, {});
});

test('a linked layout is shown without touching the saved one until something moves', () => {
  openRoom('r1', same(plan()));
  placePiece('bed', move(0, 1));
  const mine = disk.get('vv3d-arrange:r1');
  openRoom('r2', same(plan()));
  const linked = { desk: move(-1, 1), ghost: move(1, 1) };
  openRoom('r1', same(plan()), linked);
  assert.deepEqual(state().layout, { desk: move(-1, 1) });
  assert.equal(state().fromLink, true);
  assert.equal(disk.get('vv3d-arrange:r1'), mine);
  undoMove();
  assert.deepEqual(state().layout, { bed: move(0, 1) }, 'undo goes back to their own');

  openRoom('r2', same(plan()));
  openRoom('r5', same(plan()), linked);
  placePiece('desk', move(-1, 2));
  openRoom('r5', same(plan()), linked);
  assert.deepEqual(state().layout, { desk: move(-1, 2) }, 'the open link does not undo a change');
  openRoom('r2', same(plan()));
  openRoom('r5', same(plan()), linked);
  assert.deepEqual(state().layout, { desk: move(-1, 2) }, 'nor after a reload');
  resetRoom();
  openRoom('r2', same(plan()));
  openRoom('r5', same(plan()), linked);
  assert.deepEqual(state().layout, {}, 'nor after a reset');
});

test('kitchens and bathrooms only move once everything is unlocked, and stay where they were put', () => {
  const fridge = { id: 'Fixture_Fridge_1', label: 'Fridge', kind: 'Fridge', builtIn: true, x: 1.5, z: -1.5, hx: 0.3, hz: 0.3, angle: 0, low: 0, high: 1.6 };
  const locked = plan(), both = { plan: locked, openPlan: { ...locked, pieces: [...locked.pieces, fridge] } };
  setUnlocked(false);
  openRoom('kitchen', both);
  selectPiece(fridge.id);
  assert.equal(arrangeStore.get().selected, undefined);
  placePiece(fridge.id, { dx: -0.5, dz: 0, turn: 0 });
  assert.deepEqual(arrangeStore.get().layout, {});

  setUnlocked(true);
  selectPiece(fridge.id);
  assert.equal(arrangeStore.get().selected, fridge.id);
  placePiece(fridge.id, { dx: -0.5, dz: 0, turn: 0 });
  assert.equal(arrangeStore.get().layout[fridge.id].dx, -0.5);

  setUnlocked(false);
  assert.equal(arrangeStore.get().selected, undefined);
  assert.equal(arrangeStore.get().layout[fridge.id].dx, -0.5, 'locking puts nothing back');
  placePiece(fridge.id, { dx: 0, dz: 0, turn: 0 });
  assert.equal(arrangeStore.get().layout[fridge.id].dx, -0.5, 'and it is held again');
  openRoom('elsewhere', same({ ...locked, pieces: [] }));
  openRoom('kitchen', both);
  assert.equal(arrangeStore.get().layout[fridge.id].dx, -0.5, 'saved while locked');
  undoMove(); resetRoom();
  assert.equal(arrangeStore.get().plan, both.plan, 'an untouched kitchen is a wall again');
});
