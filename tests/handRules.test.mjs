import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HandRules, Steady, coverFit, onStage, readHand } from '../src/room-tools/hand/rules.ts';

const hand = (over = {}) => ({ x: 100, y: 100, pinch: 1, scroll: false, angle: -Math.PI / 2, ...over });
/** Feed one hand for a while, 30 pictures a second. */
function run(rules, from, ms, sample) {
  const out = [];
  for (let t = from; t < from + ms; t += 33) { const action = rules.update(typeof sample === 'function' ? sample(t - from) : sample, t); if (action) out.push(action); }
  return out;
}

test('a pinch picks up where the fingers closed, follows the hand and puts down once', () => {
  const rules = new HandRules();
  assert.deepEqual(run(rules, 0, 300, hand()), []);
  const held = run(rules, 300, 500, (t) => hand({ pinch: 0.2, x: 100 + t / 5 }));
  assert.equal(held[0].type, 'grab');
  assert.equal(held[0].x, 100);
  assert.ok(held.slice(1).length > 5 && held.slice(1).every(({ type }) => type === 'move'));
  assert.ok(held.at(-1).x > 180);
  assert.deepEqual(run(rules, 800, 600, hand({ pinch: 1 })).map(({ type }) => type), ['drop']);
});

test('one flicker is not a pinch, and a half-open hand neither moves nor drops', () => {
  const rules = new HandRules();
  assert.equal(rules.update(hand({ pinch: 0.2 }), 0), null);
  assert.equal(rules.update(hand({ pinch: 0.9 }), 33), null);
  assert.equal(rules.update(hand({ pinch: 0.2 }), 66), null);
  run(rules, 400, 200, hand({ pinch: 0.2 }));
  assert.equal(rules.isHolding, true);
  assert.deepEqual(run(rules, 600, 300, hand({ pinch: 0.57, x: 900 })), []);
  assert.equal(rules.isHolding, true);
});

test('a hand lost for a blink keeps hold; taken away, it puts the piece down', () => {
  const rules = new HandRules();
  run(rules, 0, 200, hand({ pinch: 0.2 }));
  assert.deepEqual(run(rules, 200, 200, null), []);
  assert.equal(rules.update(hand({ pinch: 0.2 }), 420).type, 'move');
  assert.deepEqual(run(rules, 450, 900, null), [{ type: 'drop' }]);
});

test('a small wobble of the wrist does not turn the piece, a real turn does, past half way round', () => {
  const rules = new HandRules();
  run(rules, 0, 200, hand({ pinch: 0.2 }));
  assert.equal(rules.update(hand({ pinch: 0.2, angle: -Math.PI / 2 + 0.15 }), 220).twist, 0);
  let last;
  for (let i = 0; i <= 40; i++) last = rules.update(hand({ pinch: 0.2, angle: -Math.PI / 2 + i * 0.1 }), 260 + i * 33);
  assert.ok(Math.abs(last.twist - (4 - (14 * Math.PI) / 180)) < 0.01, String(last.twist));
});

test('two fingers scroll, by how far they moved, and a pinch always wins', () => {
  const rules = new HandRules();
  const moves = run(rules, 0, 600, (t) => hand({ scroll: true, y: 100 + t / 10 }));
  assert.ok(moves.length > 5 && moves.every(({ type }) => type === 'scroll'));
  const total = moves.reduce((sum, { dy }) => sum + dy, 0);
  assert.ok(total > 30 && total < 60);
  assert.deepEqual([...new Set(run(rules, 600, 300, hand({ scroll: true, pinch: 0.2 })).map(({ type }) => type))], ['grab', 'move']);
});

test('the picture fills the stage and a mirrored hand lands on its own side', () => {
  const fit = coverFit({ width: 640, height: 480 }, { width: 400, height: 800 }, true);
  assert.equal(fit.height, 800);
  assert.ok(fit.left < 0);
  assert.deepEqual(onStage({ x: 0.5, y: 0.5 }, fit), { x: 200, y: 400 });
  assert.ok(onStage({ x: 0.4, y: 0.5 }, fit).x > 200);
  assert.ok(onStage({ x: 0.4, y: 0.5 }, { ...fit, mirrored: false }).x < 200);
});

test('reads a pinch, a scroll sign and an open hand from the 21 points', () => {
  // Wrist at the bottom, fingers up. Each finger: knuckle, joint, joint, tip.
  const finger = (x, tip) => [{ x, y: 100 }, { x, y: 70 }, { x, y: tip > 60 ? 80 : 55 }, { x, y: tip }];
  const build = (tips, thumb) => [{ x: 50, y: 200 }, { x: 30, y: 170 }, { x: 20, y: 150 }, { x: 15, y: 130 }, thumb, ...finger(30, tips[0]), ...finger(45, tips[1]), ...finger(60, tips[2]), ...finger(75, tips[3])];
  const open = readHand(build([30, 25, 30, 40], { x: 0, y: 110 }));
  assert.ok(open.pinch > 0.62 && !open.scroll);
  const scroll = readHand(build([30, 25, 120, 120], { x: 20, y: 125 }));
  assert.ok(scroll.scroll);
  const pinch = readHand(build([60, 25, 30, 40], { x: 28, y: 66 }));
  assert.ok(pinch.pinch < 0.4);
});

test('the smoothing calms a still hand and keeps up with a quick one', () => {
  const still = new Steady();
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < 60; i++) { const v = still.next(100 + (i % 2 ? 3 : -3), i * 33); if (i > 20) { low = Math.min(low, v); high = Math.max(high, v); } }
  assert.ok(high - low < 3, String(high - low));
  const quick = new Steady();
  let v = 0;
  for (let i = 0; i <= 20; i++) v = quick.next(i * 30, i * 33);
  assert.ok(600 - v < 40, String(v));
});
