import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateTour, worldToPlan } from '../src/lib/tourData.ts';
import { validateSplats } from '../src/lib/splatRegistry.ts';

const BASE = 'https://victory-village-suite.vercel.app';
const read = (f) => JSON.parse(readFileSync(new URL(`../src/data/${f}`, import.meta.url), 'utf8'));
const tourJson = () => read('tour.json');
const splatsJson = () => read('splats.json');
const splats = () => validateSplats(splatsJson(), BASE).splats;

test('shipped splats.json and tour.json validate with no errors', () => {
  const s = validateSplats(splatsJson(), BASE);
  assert.deepEqual(s.errors, []);
  assert.ok(Object.keys(s.splats).length >= 1);
  const { tour, errors } = validateTour(tourJson(), s.splats);
  assert.deepEqual(errors, []);
  assert.ok(tour.scenes.length >= 1);
  assert.ok(tour.hotspots.length >= 2);
  // No demo scenes: rooms without a real capture have no scene and show their GLB model.
  for (const id of ['sail-2107', 'sail-2109', 'sail-2111']) assert.equal(tour.scenes.find((x) => x.id === id), undefined, `${id} has no demo scene`);
  // 2106 is the real scan: self-hosted, a capture, eye height 1.6 m, walk bounds sized to the unit.
  const s2106 = tour.scenes.find((x) => x.id === 'sail-2106');
  assert.equal(s2106.kind, 'capture');
  assert.match(s2106.url, /tour-scans\/sail-2106\/.+\.spz$/);
  assert.equal(s2106.cameraHeight, 1.6);
  assert.ok(s2106.bounds.max[0] - s2106.bounds.min[0] > 9 && s2106.bounds.max[2] - s2106.bounds.min[2] > 8);
  assert.equal(s2106.splatKind, 'pointcloud');
  assert.match(s2106.smoothedUrl, /tour-scans\/sail-2106\/.+-v2-smoothed\.spz$/);
  assert.ok(s2106.smoothedSizeMB > 0 && s2106.smoothedSplatCount > 0);
  assert.equal(s2106.smoothing.outliersRemoved, 23265);
  // Nothing loads from Spark's demo site any more.
  for (const sc of tour.scenes) assert.ok(!sc.url.includes('sparkjs.dev'), sc.id);
});

test('adding one splats.json entry gives that room a viewer scene, no code change', () => {
  const raw = splatsJson();
  raw['sail-2114'] = { ...raw['sail-2106'], url: 'https://5uutrtiymlravrwz.public.blob.vercel-storage.com/tour-scans/sail-2114/sail-2114-v1.spz', poster: '/renders/sail-2114/Sail_2114_Dollhouse_3D.jpg' };
  const s = validateSplats(raw, BASE);
  assert.deepEqual(s.errors, []);
  const { tour, errors } = validateTour(tourJson(), s.splats);
  assert.deepEqual(errors, []);
  const scene = tour.scenes.find((x) => (x.roomKey ?? x.id) === 'sail-2114');
  assert.ok(scene, 'room 2114 has a scene');
  assert.equal(scene.title, 'Room 2114');
  assert.equal(scene.url, raw['sail-2114'].url);
});

test('adding one hotspot to the JSON creates one more hotspot, no code change', () => {
  const raw = tourJson();
  const before = validateTour(raw, splats()).tour.hotspots.length;
  raw.hotspots.push({
    id: 'hs-new-bath', sceneId: raw.scenes[0].id, title: 'Bathroom', description: 'Shared bath.',
    icon: 'bath', position: [0, 0.2, -0.4], cameraPose: { position: [0, 0.3, 0.6], target: [0, 0.2, -0.4] },
  });
  const { tour, errors } = validateTour(raw, splats());
  assert.deepEqual(errors, []);
  assert.equal(tour.hotspots.length, before + 1);
  assert.equal(tour.hotspots.at(-1).icon, 'bath');
});

test('bad splat entries are dropped with a clear message naming the room and field', () => {
  const raw = splatsJson();
  const good = raw['sail-2106'];
  raw['sail-9001'] = { ...good, url: 'http://cdn.example.com/room.spz' };
  raw['sail-9002'] = { ...good, url: 'https://cdn.example.com/room.obj' };
  raw['sail-9003'] = { ...good, format: 'ply' };
  raw['sail-9004'] = { ...good, kind: 'demo', label: 'Room 9004' };
  raw['Room 9005'] = good;
  const { splats: ok, errors } = validateSplats(raw, BASE);
  assert.equal(errors.length, 5);
  assert.match(errors[0], /"sail-9001".*non-https/);
  assert.match(errors[1], /"sail-9002".*Unsupported splat format/);
  assert.match(errors[2], /"sail-9003".*"format" is "ply" but the url ends in \.spz/);
  assert.match(errors[3], /"sail-9004".*demo entry needs "label"/);
  assert.match(errors[4], /"Room 9005".*room id/);
  assert.ok(!Object.keys(ok).some((k) => k.startsWith('sail-900')));
});

test('bad tour entries are dropped with a clear message naming them', () => {
  const raw = tourJson();
  raw.scenes.push({ ...raw.scenes[0], id: 'no-splat', roomKey: 'sail-8888' });
  raw.hotspots.push({ id: 'orphan', sceneId: 'nope', title: 'x', icon: 'door', position: [0, 0, 0], cameraPose: { position: [0, 0, 1], target: [0, 0, 0] } });
  raw.hotspots.push({ id: 'no-pose', sceneId: raw.scenes[0].id, title: 'x', icon: 'door', position: [0, 0, 0] });
  const { tour, errors } = validateTour(raw, splats());
  assert.equal(errors.length, 3);
  assert.match(errors[0], /scenes\[\d+\] "no-splat".*no splats\.json entry for room "sail-8888"/);
  assert.match(errors[1], /"orphan".*sceneId "nope"/);
  assert.match(errors[2], /"no-pose".*cameraPose/);
  assert.ok(!tour.scenes.some((s) => s.id === 'no-splat'));
});

test('worldToPlan maps the scene origin to the alignment offset and honors rotation', () => {
  const a = { scale: 0.1, offsetX: 0.5, offsetZ: 0.25, rotation: 90 };
  assert.deepEqual(worldToPlan(a, 0, 0), { x: 0.5, y: 0.25 });
  const p = worldToPlan(a, 1, 0);
  assert.ok(Math.abs(p.x - 0.5) < 1e-9 && Math.abs(p.y - 0.35) < 1e-9);
});
