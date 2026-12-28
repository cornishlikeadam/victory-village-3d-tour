import assert from 'node:assert/strict';
import test from 'node:test';
import { ARROWS, NUDGE, movedText, named, nudged, problemLines, stateText, turned } from '../src/room-tools/arrange/words.ts';

const HOME = { dx: 0, dz: 0, turn: 0 };

test('pieces read naturally inside a sentence', () => {
  assert.equal(named('Sofa'), 'the sofa');
  assert.equal(named('Dining chair 2'), 'dining chair 2');
  assert.equal(named('Bed, room C'), 'the bed in room C');
  assert.equal(named('Desk, room A 2'), 'desk 2 in room A');
});

test('arrows follow the plan and leave the turn alone', () => {
  assert.deepEqual(nudged({ dx: 1, dz: 1, turn: 2 }, ARROWS.ArrowUp), { dx: 1, dz: 1 - NUDGE, turn: 2 });
  assert.deepEqual(nudged(HOME, ARROWS.ArrowRight, 0.3), { dx: 0.3, dz: 0, turn: 0 });
  assert.equal(ARROWS.Enter, undefined);
});

test('the distance moved is in feet and inches, and silent at home', () => {
  assert.equal(movedText(HOME), undefined);
  assert.equal(movedText({ dx: -0.0508, dz: 0.3048, turn: 0 }), 'Moved 2″ left and 1′ down.');
  assert.equal(movedText(turned(HOME, -Math.PI / 4)), 'Turned 45° right.');
  assert.equal(movedText({ dx: 0.0254, dz: 0, turn: Math.PI }), 'Moved 1″ right, turned 180°.');
});

test('a wall made of many boxes is mentioned once', () => {
  const labels = { a: 'Bed, room A', b: 'Desk 1' };
  assert.deepEqual(problemLines([
    { id: 'a', kind: 'fixed', other: 'fixed-1' }, { id: 'a', kind: 'fixed', other: 'fixed-2' },
    { id: 'b', kind: 'piece', other: 'a' }, { id: 'b', kind: 'outside' },
  ], (id) => labels[id]), [
    'The bed in room A overlaps a wall or something built in.',
    'Desk 1 overlaps the bed in room A.',
    'Desk 1 goes past the edge of the floor.',
  ]);
});

test('the panel never says a piece is at home while it is being dragged', () => {
  assert.equal(stateText(undefined, HOME), 'No piece chosen.');
  assert.equal(stateText('Bed 4', HOME), 'Where the model has it.');
  assert.equal(stateText('Bed 4', { dx: 0.3048, dz: 0, turn: 0 }, { dragging: true }), 'Moving bed 4…');
  assert.equal(stateText('Bed 4', { dx: 0.3048, dz: 0, turn: 0 }), 'Moved 1′ right.');
  assert.equal(stateText('Bed 4', HOME, { stuck: true }), 'It can’t go any further that way.');
});
