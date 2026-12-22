import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { ROUGHNESS, applySlotStyle, compareState, createFinishStudio, prepareModel } from '../studio.ts';
import { LIGHT_RIGS } from '../lights.ts';
import { LIGHT_RIG_IDS, TILE_PATTERN_IDS, initialFinishState, setSlotStyle, toggleLamp } from '../state.ts';
import { groupMaterialsByName, meshIslands, withMetreUVs } from '../surfaces.ts';
import { patternCell } from '../tiles.ts';

const profiles = JSON.parse(readFileSync(new URL('../profiles.json', import.meta.url), 'utf8'));

/** A room shaped like the exports: named materials, metres, no UVs, no lights. */
function room() {
  const scene = new THREE.Group();
  const add = (name, material, [w, h, d], [x, y, z]) => {
    const geometry = new THREE.BoxGeometry(w, h, d);
    geometry.deleteAttribute('uv');
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };
  const std = (name, options = {}) => Object.assign(new THREE.MeshStandardMaterial(options), { name });
  add('Wall', std('Mat_Wall_Cream', { color: '#eee6d8', roughness: 0.9 }), [4, 2.4, 0.1], [0, 1.2, -2]);
  add('Floor', std('Mat_GrayOak_LVP'), [4, 0.02, 4], [0, 0, 0]);
  add('Shower', Object.assign(new THREE.MeshPhysicalMaterial({ clearcoat: 0.5, roughness: 0.2 }), { name: 'Mat_Shower_Fiberglass' }), [1.5, 2, 0.8], [-1.2, 1, -1.5]);
  add('Splash', std('Mat_White_Subway_Tile'), [1.2, 0.5, 0.02], [1.2, 1.2, 1.9]);
  add('Vanity', std('Mat_Cultured_Marble'), [1, 0.04, 0.5], [0.4, 0.85, -1.6]);
  add('Kitchen', std('Mat_SaltPepper_Granite'), [1.4, 0.04, 0.6], [1.2, 0.9, 1.6]);
  add('Mirror', std('Mat_Mirror_Chrome', { metalness: 1 }), [0.9, 0.8, 0.02], [0.4, 1.5, -1.93]);
  add('Pane', std('Mat_Window_Glass'), [1, 1, 0.02], [0, 1.4, 1.99]);
  return scene;
}
const build = (source = room()) => {
  const model = prepareModel(source);
  const studio = createFinishStudio(model, { profiles });
  const material = (name) => groupMaterialsByName(model.root).get(name).materials[0];
  const mesh = (name) => groupMaterialsByName(model.root).get(name).meshes[0];
  return { model, studio, material, mesh, source };
};
const style = (id, patch, from = initialFinishState()) => setSlotStyle(from, id, patch);

test('finish levels have ordered, distinct roughness', () => {
  assert.deepEqual(ROUGHNESS, { matte: 0.86, satin: 0.46, gloss: 0.12 });
  assert.ok(ROUGHNESS.matte > ROUGHNESS.satin && ROUGHNESS.satin > ROUGHNESS.gloss);
});

test('prepareModel clones materials by name, centres the room and leaves the source alone', () => {
  const source = room();
  const original = source.children[0].material;
  const { root, size } = prepareModel(source);
  assert.notEqual(root.children[0].material, original);
  assert.equal(root.children[0].material.name, original.name);
  root.updateMatrixWorld(true);
  const center = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3());
  assert.ok(center.length() < 1e-6);
  assert.ok(Math.abs(size.x - 4) < 1e-6);
  assert.equal(source.position.length(), 0);
});

test('applySlotStyle paints named clones only', () => {
  const { model, material, source } = build();
  const groups = groupMaterialsByName(model.root);
  assert.equal(applySlotStyle(groups, { materials: ['Mat_Wall_Cream', 'Not_Here'] }, { hex: '#b7c0ad', finish: 'gloss' }), 1);
  assert.equal(material('Mat_Wall_Cream').color.getHexString(), 'b7c0ad');
  assert.equal(material('Mat_Wall_Cream').roughness, ROUGHNESS.gloss);
  assert.equal(source.children[0].material.color.getHexString(), 'eee6d8');
});

test('white exports get their build-script colour back; the glass swatch is never offered', () => {
  const { studio, material } = build();
  assert.equal(`#${material('Mat_GrayOak_LVP').color.getHexString()}`, profiles.baseColors.Mat_GrayOak_LVP.hex);
  assert.equal(studio.info.modelled.wood, profiles.baseColors.Mat_GrayOak_LVP.hex);
  assert.equal(studio.info.modelled.glass, undefined);
});

test('choosing, then clearing, returns every material to the model', () => {
  const { model, studio } = build();
  const snapshot = () => [...groupMaterialsByName(model.root)].filter(([n]) => n !== 'Mat_Window_Glass')
    .map(([n, g]) => [n, g.materials.map((m) => [m.color.getHexString(), m.roughness, m.clearcoat ?? 0, m.map, m.normalMap, m.roughnessMap])]);
  studio.apply(initialFinishState());
  const before = snapshot();
  let s = initialFinishState();
  for (const slot of studio.info.profile.slots) s = style(slot.id, { hex: '#123456', finish: 'gloss', pattern: 'hex' }, s);
  studio.apply(s);
  assert.notDeepEqual(snapshot(), before);
  studio.apply(compareState(s, true));
  assert.deepEqual(snapshot(), before);
});

test('a tile pattern gets maps, metre UVs and neutral factors; the shower stays plain until asked', () => {
  const { studio, material, mesh } = build();
  studio.apply(style('tile', { pattern: 'subway', finish: 'gloss' }));
  const tile = material('Mat_White_Subway_Tile');
  assert.ok(tile.map && tile.normalMap && tile.roughnessMap);
  assert.equal(tile.color.getHexString(), 'ffffff');
  assert.equal(tile.roughness, 1);
  assert.equal(material('Mat_Shower_Fiberglass').map, null);
  const uv = mesh('Mat_White_Subway_Tile').geometry.getAttribute('uv');
  let width = 0;
  for (let i = 0; i < uv.count; i++) width = Math.max(width, uv.getX(i));
  assert.ok(Math.abs(width - 1.2) < 1e-4, 'UVs are metres, so 1.2 m of wall is 1.2 units');
  assert.ok(Math.abs(width * tile.map.repeat.x - 1.2 / patternCell('subway')[0]) < 1e-3);
  studio.apply(style('shower', { pattern: 'square' }));
  assert.ok(material('Mat_Shower_Fiberglass').map);
  assert.equal(material('Mat_Shower_Fiberglass').clearcoat, 0);
  assert.equal(material('Mat_White_Subway_Tile').map, null);
});

test('old tile maps are freed however long someone plays', () => {
  const { studio, material } = build();
  let made = 0;
  let freed = 0;
  const seen = new Set();
  for (let round = 0; round < 3; round++) for (const pattern of TILE_PATTERN_IDS) for (const hex of ['#ffffff', '#2f5d57']) {
    studio.apply(style('tile', { pattern, hex }));
    const m = material('Mat_White_Subway_Tile');
    for (const t of [m.map, m.normalMap, m.roughnessMap]) if (!seen.has(t)) { seen.add(t); made++; t.addEventListener('dispose', () => freed++); }
    assert.equal(studio.textureCount(), 3);
  }
  assert.equal(made, 90);
  assert.equal(freed, 87);
  studio.apply(initialFinishState());
  assert.equal(freed, 90);
  assert.equal(studio.textureCount(), 0);
});

test('unchanged tile settings keep the same textures', () => {
  const { studio, material } = build();
  const s = style('tile', { pattern: 'hex' });
  studio.apply(s);
  const map = material('Mat_White_Subway_Tile').map;
  studio.apply({ ...s, light: 'night' });
  assert.equal(material('Mat_White_Subway_Tile').map, map);
});

test('dispose frees textures and restores geometry, and can run twice or be followed by apply', () => {
  const { studio, material, mesh } = build();
  const original = mesh('Mat_White_Subway_Tile').geometry;
  studio.apply(style('tile', { pattern: 'hex' }));
  assert.notEqual(mesh('Mat_White_Subway_Tile').geometry, original);
  studio.dispose();
  studio.dispose();
  assert.equal(mesh('Mat_White_Subway_Tile').geometry, original);
  assert.equal(studio.textureCount(), 0);
  // React StrictMode tears effects down and runs them again on the same object.
  studio.apply(style('tile', { pattern: 'hex' }));
  assert.ok(material('Mat_White_Subway_Tile').map);
});

test('lamps are virtual, sit on real geometry and light up without adding lights', () => {
  const { studio } = build();
  assert.deepEqual(studio.info.lamps.map((l) => [l.id, l.source]), [['vanity', 'virtual'], ['bath', 'virtual'], ['main', 'virtual']]);
  const bulbs = studio.lights.children.filter((l) => l.isPointLight);
  assert.ok(bulbs.every((l) => l.intensity === 0));
  studio.apply(toggleLamp(initialFinishState(), 'vanity'));
  while (studio.step(1 / 60));
  assert.deepEqual(bulbs.map((l) => l.intensity > 0), bulbs.map((l) => l.name === 'virtual-vanity'));
  assert.equal(studio.lights.children.filter((l) => l.isPointLight).length, bulbs.length);
});

test('a model with real fixture meshes is reported as such and glows', () => {
  const source = room();
  const shade = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.1), Object.assign(new THREE.MeshStandardMaterial(), { name: 'Mat_Shade' }));
  shade.name = 'Light_Vanity_1';
  shade.position.set(0.4, 2.1, -1.85);
  source.add(shade);
  const { studio, material } = build(source);
  assert.equal(studio.info.lamps.find((l) => l.id === 'vanity').source, 'model');
  studio.apply(toggleLamp(initialFinishState(), 'vanity'));
  assert.ok(material('Mat_Shade').emissiveIntensity > 0);
  studio.apply(initialFinishState());
  assert.equal(material('Mat_Shade').emissiveIntensity, 0);
});

test('six light rigs reach their targets and then stop asking for frames', () => {
  assert.deepEqual(LIGHT_RIGS.map((r) => r.id), LIGHT_RIG_IDS);
  const { studio } = build();
  for (const rig of LIGHT_RIGS) {
    studio.apply({ ...initialFinishState(), light: rig.id });
    let frames = 0;
    while (studio.step(1 / 60)) assert.ok(++frames < 240, `${rig.id} never settles`);
    assert.ok(frames > 5, 'the change is eased');
    assert.equal(studio.look.exposure, rig.exposure);
    assert.equal(studio.step(1 / 60), false);
  }
  studio.apply({ ...initialFinishState(), light: 'night' });
  assert.deepEqual([studio.step(1 / 60, true), studio.step(1 / 60, true)], [true, false], 'reduced motion jumps in one frame');
});

test('camera views frame the bath and the kitchen from outside the subject', () => {
  const { studio } = build();
  assert.deepEqual(studio.info.views, ['room', 'bath', 'kitchen']);
  for (const id of studio.info.views) for (const aspect of [0.9, 1.6]) {
    const { position, target } = studio.view(id, 40, aspect);
    assert.ok([...position, ...target].every(Number.isFinite));
    assert.ok(position.y > target.y && position.distanceTo(target) > 1.5);
  }
});

test('surface helpers: UVs do not touch the source, islands split joined meshes', () => {
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 3), new THREE.MeshStandardMaterial());
  const before = box.geometry.getAttribute('uv');
  const tiled = withMetreUVs(box);
  assert.equal(box.geometry.getAttribute('uv'), before);
  assert.equal(tiled.getAttribute('position').count, 36);
  assert.equal(meshIslands(box).length, 1);
});
