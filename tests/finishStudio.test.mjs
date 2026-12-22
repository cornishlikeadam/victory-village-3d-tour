import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  FINISH_SLOTS, LIGHT_RIGS, ROUGHNESS, applySlotStyle, groupMaterialsByName, initialFinishState, makeTileTexture, tileRepeat,
} from '../src/lib/finishStudio.ts';

test('groups GLB materials by name across meshes and multi-material meshes', () => {
  const root = new THREE.Group();
  const shared = new THREE.MeshStandardMaterial({ name: 'Mat_Wall_Cream' });
  const floor = new THREE.MeshStandardMaterial({ name: 'Mat_GrayOak_LVP' });
  const a = new THREE.Mesh(new THREE.BoxGeometry(), shared);
  const b = new THREE.Mesh(new THREE.BoxGeometry(), shared);
  const c = new THREE.Mesh(new THREE.BoxGeometry(), [floor, shared]);
  root.add(a, b, c, new THREE.Object3D());
  const groups = groupMaterialsByName(root);
  assert.equal(groups.size, 2);
  assert.equal(groups.get('Mat_Wall_Cream').materials.length, 1);
  assert.equal(groups.get('Mat_Wall_Cream').meshes.length, 3);
  assert.equal(groups.get('Mat_GrayOak_LVP').materials.length, 1);
});

test('finish slots are unique and never share a material', () => {
  const ids = new Set(FINISH_SLOTS.map((s) => s.id));
  assert.equal(ids.size, FINISH_SLOTS.length);
  const seen = new Map();
  for (const slot of FINISH_SLOTS) {
    assert.ok(slot.swatches.includes(slot.defaultHex), `${slot.id} default is in its swatches`);
    for (const name of slot.materials) {
      assert.equal(seen.has(name), false, `${name} claimed by ${seen.get(name)} and ${slot.id}`);
      seen.set(name, slot.id);
    }
  }
});

test('roughness runs matte > satin > gloss and styles reach every material in a slot', () => {
  assert.ok(ROUGHNESS.matte > ROUGHNESS.satin && ROUGHNESS.satin > ROUGHNESS.gloss);
  const root = new THREE.Group();
  const wall = new THREE.MeshStandardMaterial({ name: 'Mat_Wall_Cream' });
  const cap = new THREE.MeshStandardMaterial({ name: 'Mat_Wall_Cap_White' });
  root.add(new THREE.Mesh(new THREE.BoxGeometry(), wall), new THREE.Mesh(new THREE.BoxGeometry(), cap));
  const groups = groupMaterialsByName(root);
  const slot = FINISH_SLOTS.find((s) => s.id === 'walls');
  const painted = applySlotStyle(groups, slot, { hex: '#b7c0ad', finish: 'gloss' });
  assert.equal(painted, 2);
  for (const material of [wall, cap]) {
    assert.equal(material.color.getHexString(), 'b7c0ad');
    assert.equal(material.roughness, ROUGHNESS.gloss);
  }
});

test('light rigs cover all six moods and tile repeats stay positive', () => {
  assert.deepEqual(LIGHT_RIGS.map((r) => r.id), ['morning', 'noon', 'cloudy', 'sunset', 'dusk', 'night']);
  for (const rig of LIGHT_RIGS) {
    assert.match(rig.sky, /^#[0-9a-f]{6}$/i);
    assert.match(rig.window, /^#[0-9a-f]{6}$/i);
    assert.ok(rig.key.intensity >= 0);
  }
  for (const name of ['Mat_White_Subway_Tile', 'Mat_Shower_Fiberglass']) {
    const [x, y] = tileRepeat(name);
    assert.ok(x > 0 && y > 0);
  }
  const state = initialFinishState();
  assert.ok(FINISH_SLOTS.every((s) => state.slots[s.id]));
});

test('tile textures are a no-op without a DOM', () => {
  assert.equal(makeTileTexture('subway', '#f2efe8'), null);
  assert.equal(makeTileTexture('hex', '#f2efe8'), null);
});
