import assert from 'node:assert/strict';
import test from 'node:test';
import { dragLook, glideTurn, LIMITS, panLook, shortTurn, straight, zoomLook } from '../src/tower/orbit.ts';

test('a full swipe across a phone turns the tower about a quarter, not half way round', () => {
  const { turn } = dragLook(straight(), 340, 0, 'outside');
  assert.ok(Math.abs(turn) > 1.2 && Math.abs(turn) < 1.7, String(turn));
});

test('up and down tilts, and stops before the ground and before straight down', () => {
  assert.ok(dragLook(straight(), 0, 80, 'outside').tilt > 0.2);
  assert.equal(dragLook(straight(), 0, 9999, 'outside').tilt, LIMITS.outside.tilt[1]);
  assert.equal(dragLook(straight(), 0, -9999, 'outside').tilt, LIMITS.outside.tilt[0]);
});

test('the closer you are, the finer the turn', () => {
  const far = Math.abs(dragLook(straight(), 100, 0, 'outside').turn);
  assert.ok(Math.abs(dragLook({ ...straight(), zoom: 2.6 }, 100, 0, 'outside').turn) < far * 0.6);
});

test('zoom, flicks and sliding stay within reach', () => {
  assert.equal(zoomLook(1, 100, 'outside'), LIMITS.outside.zoom[1]);
  assert.equal(zoomLook(1, 0.01, 'hall'), 1);
  assert.equal(glideTurn(50), 0.55);
  const slid = panLook(straight(), 9999, 9999, 0.4, 1, { x: 40, z: 20 });
  assert.ok(Math.abs(slid.panX) <= 40 && Math.abs(slid.panZ) <= 20);
  assert.ok(Math.abs(shortTurn(Math.PI * 6 + 0.2) - 0.2) < 1e-9);
});
