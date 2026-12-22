import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GROUT, FINISH_LEVELS, LIGHT_RIG_IDS, TILE_PATTERN_IDS, cleanHex, decodeFinishState, encodeFinishState, fitFinishState,
  hasFinishChanges, hashWithFinish, initialFinishState, originalFinishes, setSlotStyle, splitHash, toggleLamp,
} from '../state.ts';

const chosen = () => {
  let s = initialFinishState();
  s = setSlotStyle(s, 'walls', { hex: '#b7c0ad', finish: 'matte' });
  s = setSlotStyle(s, 'tile', { hex: '#bcd2d8', finish: 'gloss', pattern: 'hex', grout: '#5d5a55' });
  s = toggleLamp(toggleLamp(s, 'main'), 'vanity');
  return { ...s, light: 'sunset', view: 'bath' };
};

test('an untouched room writes nothing to the link', () => {
  assert.equal(encodeFinishState(initialFinishState()), '');
  assert.equal(hashWithFinish('#/tower/sand/1/sand-1101', initialFinishState()), '#/tower/sand/1/sand-1101');
  assert.equal(hasFinishChanges(initialFinishState()), false);
});

test('the link format is stable and round-trips', () => {
  const s = chosen();
  assert.equal(encodeFinishState(s), 'light=sunset&lamps=vanity.main&view=bath&tile=bcd2d8.gloss.hex.g-5d5a55&walls=b7c0ad.matte');
  assert.deepEqual(decodeFinishState(encodeFinishState(s)), s);
  assert.equal(hashWithFinish('#/tower/sand/1/sand-1101?walls=000000', s), `#/tower/sand/1/sand-1101?${encodeFinishState(s)}`);
});

test('every rig, finish level and pattern survives a round trip', () => {
  for (const light of LIGHT_RIG_IDS) for (const finish of FINISH_LEVELS) for (const pattern of TILE_PATTERN_IDS) {
    const s = { ...setSlotStyle(initialFinishState(), 'tile', { finish, pattern }), light };
    assert.deepEqual(decodeFinishState(encodeFinishState(s)), s);
  }
});

test('a hostile or damaged link is ignored, never thrown', () => {
  for (const query of ['', '?', '&&&', '=x', 'walls', 'walls=', 'walls=zzzzzz', 'walls=12345', 'light=disco', 'view=attic', 'lamps=disco', '__proto__=ffffff.matte', 'constructor=', 'walls=%', '<script>=ffffff']) {
    const s = decodeFinishState(query);
    assert.deepEqual(s, initialFinishState(), query);
  }
  assert.equal(({}).matte, undefined);
  assert.deepEqual(decodeFinishState('walls=FFFFFF.nope.gloss').slots, { walls: { hex: '#ffffff', finish: 'gloss' } });
});

test('grout goes away with its pattern, and an emptied slot disappears', () => {
  let s = setSlotStyle(initialFinishState(), 'tile', { pattern: 'square', grout: DEFAULT_GROUT });
  s = setSlotStyle(s, 'tile', { pattern: undefined });
  assert.deepEqual(s.slots, {});
  assert.deepEqual(setSlotStyle(s, 'tile', { grout: '#000000' }).slots, {});
});

test('setSlotStyle and toggleLamp do not mutate', () => {
  const s = Object.freeze({ ...chosen() });
  const before = JSON.stringify(s);
  setSlotStyle(s, 'walls', { hex: undefined });
  toggleLamp(s, 'main');
  assert.equal(JSON.stringify(s), before);
});

test('a link for one room is trimmed to what another room can show', () => {
  const fitted = fitFinishState(chosen(), { slots: { walls: { tile: false }, tile: { tile: false } }, lamps: ['vanity'], views: ['room'] });
  assert.deepEqual(fitted, { slots: { walls: { hex: '#b7c0ad', finish: 'matte' }, tile: { hex: '#bcd2d8', finish: 'gloss' } }, light: 'sunset', lamps: ['vanity'], view: 'room' });
});

test('Compare keeps the light and camera but drops the finishes', () => {
  const s = chosen();
  assert.deepEqual(originalFinishes(s), { ...s, slots: {} });
});

test('splitHash and cleanHex', () => {
  assert.deepEqual(splitHash('#/a/b?x=1?y'), { path: '#/a/b', query: 'x=1?y' });
  assert.deepEqual(splitHash('#/a'), { path: '#/a', query: '' });
  assert.equal(cleanHex(' #ABCDEF '), '#abcdef');
  for (const bad of ['#abc', 'red', '', null, 12]) assert.equal(cleanHex(bad), undefined);
});
