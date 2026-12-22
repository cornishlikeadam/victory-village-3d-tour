import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  GROUT_ROUGHNESS, GROUT_WIDTH, INCH, TILE_PATTERNS, hexChannels, makeTileMaps, patternCell, sampleTile, tileColorPixels, tileField,
  tileMapKey, tileRoughnessPixels, tilesAcross,
} from '../tiles.ts';

const IDS = TILE_PATTERNS.map((p) => p.id);
const SIZE = 256;

test('every pattern repeats seamlessly', () => {
  for (const id of IDS) for (const scale of [1, 2, 4]) {
    const [w, h] = patternCell(id, scale);
    for (let i = 0; i < 400; i++) {
      const x = ((i * 0.618034) % 1) * w;
      const y = ((i * 0.754878) % 1) * h;
      const here = sampleTile(id, x, y, scale).edge;
      assert.ok(here >= -1e-9, `${id}: a point must lie inside its own tile`);
      assert.ok(Math.abs(here - sampleTile(id, x + w, y, scale).edge) < 1e-9, `${id}@${scale} repeats across`);
      assert.ok(Math.abs(here - sampleTile(id, x, y + h, scale).edge) < 1e-9, `${id}@${scale} repeats up`);
    }
  }
});

test('each tile covers its nominal area, so sizes are real inches', () => {
  // Grout share of the texture must match the joint length around one tile.
  for (const { id, sizeIn: [w, h] } of TILE_PATTERNS) {
    const area = id === 'hex' ? (Math.sqrt(3) / 2) * w * w : w * h;
    const perimeter = id === 'hex' ? 6 * (w / Math.sqrt(3)) : 2 * (w + h);
    const joint = GROUT_WIDTH / INCH;
    const expected = (perimeter * joint * 0.5 - joint * joint) / area;
    const { cover } = tileField(id, 1, SIZE);
    const grout = 1 - cover.reduce((sum, v) => sum + v, 0) / 255 / cover.length;
    assert.ok(Math.abs(grout - expected) < 0.02, `${id}: grout share ${grout.toFixed(3)}, expected about ${expected.toFixed(3)}`);
  }
});

test('the five patterns are different pictures', () => {
  const seen = new Set(IDS.map((id) => Buffer.from(tileField(id, 1, SIZE).cover).toString('base64')));
  assert.equal(seen.size, IDS.length);
});

test('grout has depth: normals tilt at every joint and are flat on the face', () => {
  for (const id of IDS) {
    const { normal, cover } = tileField(id, 1, SIZE);
    let tilted = 0;
    let flat = 0;
    for (let i = 0; i < cover.length; i++) {
      const slope = Math.hypot(normal[i * 4] - 128, normal[i * 4 + 1] - 128);
      if (slope > 25) tilted++;
      if (cover[i] === 255 && slope < 2) flat++;
    }
    assert.ok(tilted > cover.length * 0.02, `${id}: ${tilted} tilted texels`);
    assert.ok(flat > cover.length * 0.5, `${id}: most of the tile face stays flat`);
  }
});

test('colour and roughness pixels carry the chosen tile, grout and finish', () => {
  const field = tileField('square', 1); // full size: at 256 px no texel is pure grout
  const colour = tileColorPixels(field, '#204060', '#c0a080');
  const rough = tileRoughnessPixels(field, 0.12);
  let face = 0;
  let joint = 0;
  for (let i = 0; i < field.cover.length; i++) {
    if (field.cover[i] === 0) {
      joint++;
      assert.deepEqual([...colour.subarray(i * 4, i * 4 + 3)], hexChannels('#c0a080'));
      assert.equal(rough[i * 4 + 1], Math.round(255 * GROUT_ROUGHNESS));
    } else if (field.cover[i] === 255) {
      face++;
      hexChannels('#204060').forEach((v, ch) => assert.ok(Math.abs(colour[i * 4 + ch] - v) <= v * 0.03 + 1));
      assert.equal(rough[i * 4 + 1], Math.round(255 * 0.12));
    }
  }
  assert.ok(face > 0 && joint > 0);
});

test('maps are three separate textures scaled in metres, with only the colour in sRGB', () => {
  const request = { pattern: 'subway', tileHex: '#ffffff', groutHex: '#000000', roughness: 0.5, size: 64 };
  const maps = makeTileMaps(request);
  const [w, h] = patternCell('subway');
  for (const t of [maps.map, maps.normalMap, maps.roughnessMap]) {
    assert.ok(Math.abs(t.repeat.x - 1 / w) < 1e-9 && Math.abs(t.repeat.y - 1 / h) < 1e-9);
    assert.equal(t.wrapS, THREE.RepeatWrapping);
  }
  assert.equal(maps.map.colorSpace, THREE.SRGBColorSpace);
  assert.equal(maps.normalMap.colorSpace, THREE.NoColorSpace);
  let freed = 0;
  for (const t of [maps.map, maps.normalMap, maps.roughnessMap]) t.addEventListener('dispose', () => freed++);
  maps.dispose();
  assert.equal(freed, 3);
  assert.notEqual(tileMapKey(request), tileMapKey({ ...request, groutHex: '#111111' }));
});

test('tile counts for the recorded Sand 1101 bath (7 ft 4 in by 5 ft 11.5 in)', () => {
  const [across, up] = tilesAcross('square', 88, 71.5);
  assert.equal(across, 22);
  assert.ok(Math.abs(up - 17.875) < 1e-9);
  assert.ok(Math.abs(tilesAcross('subway', 88, 71.5)[0] - 88 / 6) < 1e-9);
});
