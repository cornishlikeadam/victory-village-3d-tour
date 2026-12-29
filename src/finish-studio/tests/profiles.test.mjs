import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { allowedFinishes, guessMaterial, materialSignature, panelSlots, resolveProfile, validateProfiles } from '../profiles.ts';
import { findGlbs, glbMaterialNames } from '../scripts/glb-materials.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const profiles = read('../profiles.json');
const { signatures } = read('./fixtures/glb-materials.json');
const roomMaterials = (room) => signatures.find((s) => s.rooms.includes(room)).materials;
const slot = (profile, id) => profile.slots.find((s) => s.id === id);

test('the profile file is well formed', () => {
  assert.deepEqual(validateProfiles(profiles), []);
});

test('validation catches the mistakes people make', () => {
  const broken = structuredClone(profiles);
  broken.slots.push({ id: 'light', label: 'x', surface: 'wall', swatches: [['#FFF', '']] });
  broken.families[0].slots.nope = ['Mat_Wall_Cream'];
  const text = validateProfiles(broken).join('\n');
  for (const part of ['reserved', 'needs a lower-case', 'unknown slot "nope"', 'claimed by both']) assert.match(text, new RegExp(part));
});

test('all 126 recorded GLBs resolve with nothing left over', () => {
  const count = { sail: 0, 'sand-1101': 0, 'sand-walnut': 0 };
  for (const { signature, rooms, materials } of signatures) {
    assert.equal(materialSignature(materials), signature);
    const profile = resolveProfile(profiles, materials);
    count[profile.id] += rooms.length;
    assert.deepEqual(profile.unresolved, [], rooms[0]);
    assert.deepEqual(profile.unknown, [], rooms[0]);
    for (const id of ['walls', 'wood', 'counter', 'joinery']) assert.ok(slot(profile, id)?.materials.length, `${rooms[0]} ${id}`);
  }
  assert.deepEqual(count, { sail: 56, 'sand-1101': 31, 'sand-walnut': 39 });
});

test('the live models still match the fixture', { skip: !existsSync(suiteRenders()) && 'Suite renders are not on this machine' }, () => {
  const live = new Map(findGlbs(suiteRenders()).map(({ room, file }) => [room, materialSignature(glbMaterialNames(file))]));
  const recorded = new Map(signatures.flatMap((s) => s.rooms.map((room) => [room, s.signature])));
  assert.deepEqual(live, new Map([...recorded].sort(([a], [b]) => a.localeCompare(b))), 'Run npm run check:finish-coverage -- --fixture src/finish-studio/tests/fixtures/glb-materials.json');
});
function suiteRenders() {
  return join(process.env.VV_SUITE_ROOT ?? join(homedir(), '.gemini/antigravity/scratch/victory-village-suite'), 'public/renders');
}

test('Sand 1101: fiberglass is never passed off as tile', () => {
  const profile = resolveProfile(profiles, roomMaterials('sand-1101'));
  assert.equal(profile.id, 'sand-1101');
  assert.deepEqual(slot(profile, 'tile').materials, ['Mat_White_Subway_Tile']);
  assert.equal(slot(profile, 'tile').tile, 'real');
  assert.deepEqual(slot(profile, 'shower').materials, ['Mat_Shower_Fiberglass']);
  assert.equal(slot(profile, 'shower').tile, 'preview');
  assert.equal(slot(profile, 'shower').tileReal, 'fiberglass');
  assert.equal(panelSlots(profile).some((s) => s.id === 'glass'), false);
});

test('Sand bath floors are LVP whatever the export calls them', () => {
  for (const room of ['sand-1101', 'sand-1211']) {
    const floor = slot(resolveProfile(profiles, roomMaterials(room)), 'bath-floor');
    assert.equal(floor.tile, 'preview', room);
    assert.equal(floor.tileReal, 'gray-oak LVP', room);
  }
});

test('Sail resolves to its own surfaces, and its shower tile is real', () => {
  const profile = resolveProfile(profiles, roomMaterials('sail-2106'));
  assert.equal(profile.id, 'sail');
  assert.equal(slot(profile, 'tile').tile, 'real');
  assert.equal(slot(profile, 'bath-floor').tileScale, 4);
  assert.deepEqual(allowedFinishes(profile, ['vanity'], ['room']).slots.walls, { tile: false });
});

test('every Sail model on the site keeps its own surfaces, and nothing is left without one', () => {
  const files = findGlbs(new URL('../../../public/renders/sail-studio', import.meta.url).pathname);
  assert.equal(files.length, 11);
  for (const { room, file } of files) {
    const profile = resolveProfile(profiles, glbMaterialNames(file));
    assert.equal(profile.id, 'sail', room);
    assert.deepEqual(profile.unresolved, [], room);
    for (const id of ['walls', 'tile', 'bath-floor', 'wood', 'counter', 'joinery']) assert.ok(slot(profile, id), `${room} ${id}`);
  }
});

test('the signature override applies only to its own rooms', () => {
  for (const o of profiles.overrides) assert.deepEqual(signatures.find((s) => s.signature === o.signature)?.rooms, o.rooms);
  assert.equal(slot(resolveProfile(profiles, roomMaterials('sand-1314')), 'counter').detail, 'Vanity top');
  assert.notEqual(slot(resolveProfile(profiles, roomMaterials('sand-1111')), 'counter').detail, 'Vanity top');
});

test('names alone reach the same surfaces as the hand-written families', () => {
  // This is what a GLB from another site relies on.
  const nameless = { ...profiles, families: [], overrides: [] };
  for (const { rooms, materials } of signatures) {
    const known = resolveProfile(profiles, materials);
    const guessed = resolveProfile(nameless, materials);
    assert.equal(guessed.id, 'heuristic');
    assert.deepEqual(guessed.unresolved, [], rooms[0]);
    for (const s of known.slots) assert.deepEqual(slot(guessed, s.id)?.materials, s.materials, `${rooms[0]} ${s.id}`);
  }
});

test('heuristics cope with other naming styles and own up to what they cannot place', () => {
  const cases = { 'Bathroom Floor Tile': 'bath-floor', kitchenBacksplash: 'tile', 'oak-plank.002': 'wood', QuartzTop: 'counter', 'Interior Paint': 'walls', 'Shower_Surround': 'shower', ShakerCabinet: 'joinery', Window_Glass: 'glass', BrushedNickel: null };
  for (const [name, expected] of Object.entries(cases)) assert.equal(guessMaterial(profiles, name)?.slot, expected, name);
  const odd = resolveProfile({ ...profiles, heuristics: [] }, ['Marble_X', 'Blob']);
  assert.deepEqual(odd.unresolved, ['Marble_X']);
  assert.deepEqual(odd.unknown, ['Blob']);
});
