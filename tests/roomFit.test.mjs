import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildGrid, checkPiece, findSpot } from '../src/room-tools/fit/grid.ts';

const floor = {
  name: 'Floor',
  positions: [0, 0, 0, 4, 0, 0, 4, 0, 4, 0, 0, 4],
  indices: [0, 1, 2, 0, 2, 3],
};
const wall = {
  name: 'Wall',
  positions: [2, 0, 0, 2, 2, 0, 2, 2, 4, 2, 0, 4],
  indices: [0, 1, 2, 0, 2, 3],
};
const fridge = { w: 0.5, d: 0.5, h: 0.85, yaw: 0 };

test('furniture placement detects a wall, a clear spot, and a floor edge', () => {
  const grid = buildGrid([floor, wall]);
  assert.ok(grid);
  assert.deepEqual(checkPiece(grid, { ...fridge, x: 2, z: 2 }), { fits: false, reason: 'wall' });
  assert.deepEqual(checkPiece(grid, { ...fridge, x: 0.05, z: 2 }), { fits: false, reason: 'outside' });
  const spot = findSpot(grid, fridge, { x: 2, z: 2 });
  assert.ok(spot);
  assert.equal(checkPiece(grid, spot).fits, true);
});
