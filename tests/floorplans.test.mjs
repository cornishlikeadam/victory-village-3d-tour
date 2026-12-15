import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateFloorPlans, POI_TYPES } from '../src/lib/floorplans.ts';
import { parseStudioHash, studioHash } from '../src/lib/studioRoute.ts';

const plansJson = () => JSON.parse(readFileSync(new URL('../src/data/floorplans.studio.json', import.meta.url), 'utf8'));

test('shipped floorplans.studio.json validates with no errors and has at least 5 POIs for the pilot', () => {
  const { data, errors } = validateFloorPlans(plansJson());
  assert.deepEqual(errors, []);
  // Pilot is sail-2106: traced from the 7 Dec 2026 LiDAR scan. The "counter" POI is
  // deliberately unplaced (x/y null) — listed as a stop, not drawn on the plan.
  const p = data.plans.find((x) => x.id === 'sail-2106');
  assert.ok(p);
  assert.ok(p.pois.length >= 5);
  assert.ok(p.pois.filter((q) => q.x !== null).length >= 5, 'at least 5 drawn POIs');
  for (const t of ['entrance', 'counter', 'window', 'bathroom']) assert.ok(p.pois.some((q) => q.type === t), `has a ${t} POI`);
  assert.equal(p.pois.find((q) => q.id === 'counter')?.x, null);
  assert.deepEqual(p.pois.map((q) => q.order), [...p.pois.map((q) => q.order)].sort((a, b) => a - b));
});

test('adding one more POI to the JSON adds one more stop, no code change', () => {
  const raw = plansJson();
  const before = validateFloorPlans(raw).data.plans[0].pois.length;
  raw.plans[0].pois.push({ id: 'sofa', order: 7, type: 'amenity', label: 'Sofa', x: 200, y: 140, description: 'Shared sofa.', thumbnail: null });
  const { data, errors } = validateFloorPlans(raw);
  assert.deepEqual(errors, []);
  assert.equal(data.plans[0].pois.length, before + 1);
  assert.equal(data.plans[0].pois.at(-1).id, 'sofa');
});

test('bad plan entries are dropped or coerced with a clear message', () => {
  const raw = plansJson();
  const pois = raw.plans[0].pois;
  pois.push({ id: 'off-plan', order: 9, type: 'other', label: 'x', x: 5000, y: 10, description: '' });
  pois.push({ id: 'odd-type', order: 10, type: 'fountain', label: 'Fountain', x: 10, y: 10, description: '' });
  pois.push({ id: 'bad-pose', order: 11, type: 'other', label: 'x', x: 10, y: 10, view3d: { sceneId: 'sail-2107', cameraPose: { position: [0, 1] } } });
  raw.plans[0].walls.push({ d: 'url(javascript:alert(1))' });
  const { data, errors } = validateFloorPlans(raw);
  assert.equal(errors.length, 4, errors.join(' | '));
  assert.ok(errors.some((e) => /walls\[\d+\].*SVG path/.test(e)), 'bad wall path named');
  assert.ok(errors.some((e) => /"off-plan".*inside the viewBox/.test(e)), 'off-plan POI named');
  assert.ok(errors.some((e) => /"odd-type".*showing it as "other"/.test(e)), 'odd type named');
  assert.ok(errors.some((e) => /"bad-pose".*cameraPose/.test(e)), 'bad pose named');
  const ids = data.plans[0].pois.map((q) => q.id);
  assert.ok(!ids.includes('off-plan'));
  assert.equal(data.plans[0].pois.find((q) => q.id === 'odd-type').type, 'other');
  assert.equal(data.plans[0].pois.find((q) => q.id === 'bad-pose').view3d, undefined);
  assert.ok(POI_TYPES.includes('elevator'));
});

test('studio hash routes parse and build', () => {
  assert.deepEqual(parseStudioHash('#/studio/sail-2107/entrance'), { planId: 'sail-2107', poiId: 'entrance' });
  assert.deepEqual(parseStudioHash('#/studio/sail-2107'), { planId: 'sail-2107', poiId: null });
  assert.deepEqual(parseStudioHash('#/studio'), { planId: null, poiId: null });
  assert.equal(parseStudioHash('#/tour/sail-2107'), null);
  assert.equal(studioHash('sail-2107', 'wall-art'), '#/studio/sail-2107/wall-art');
  assert.equal(studioHash('sail-2107', null), '#/studio/sail-2107');
});

test('View in 3D resolves Blender GLB -> splat -> dollhouse image -> Model coming', async () => {
  const { resolveView3d } = await import('../src/lib/view3d.ts');
  const deps = {
    scenes: [{ id: 'sail-2107', roomKey: 'sail-2107', kind: 'demo', label: 'Demo, not a capture of this room' }],
    hotspots: [
      { id: 'hs-2107', sceneId: 'sail-2107', cameraPose: { position: [0, 0.7, 1.4], target: [0, 0.15, 0] } },
      { id: 'hs-2109', sceneId: 'sail-2109', cameraPose: { position: [9, 9, 9], target: [0, 0, 0] } },
    ],
    packs: {
      '2106': { dir: '/renders/sail-2106', v: 'v=1', dollhouseFile: 'D.jpg', glbFile: 'M.glb' },
      '2201': { dir: '/renders/sail-2201', v: 'v=1', dollhouseFile: 'D.jpg' },
    },
    suiteBase: 'https://suite.example',
  };
  const poi = (view3d) => ({ id: 'p', order: 1, type: 'other', label: 'P', x: 0, y: 0, description: '', thumbnail: null, view3d });
  const pose = { position: [1, 2, 3], target: [0, 0, 0] };
  assert.deepEqual(resolveView3d(poi({ sceneId: 'sail-2107', hotspotId: null, cameraPose: pose }), deps), { kind: 'splat', sceneId: 'sail-2107', pose, demoLabel: 'Demo, not a capture of this room' });
  assert.deepEqual(resolveView3d(poi({ sceneId: 'sail-2107', hotspotId: 'hs-2107' }), deps).pose, deps.hotspots[0].cameraPose);
  assert.equal(resolveView3d(poi({ sceneId: 'sail-2107', hotspotId: 'hs-2109' }), deps).pose, undefined, "another scene's hotspot pose is not used");
  assert.deepEqual(resolveView3d(poi({ sceneId: 'sail-2106', hotspotId: null }), deps), { kind: 'glb', url: 'https://suite.example/renders/sail-2106/M.glb?v=1', posterUrl: 'https://suite.example/renders/sail-2106/D.jpg?v=1', roomLabel: 'Room 2106' });
  // A room with BOTH a splat scene and a Blender GLB opens the GLB (discoverable default).
  const depsBoth = { ...deps, scenes: [...deps.scenes, { id: 'sail-2106', roomKey: 'sail-2106', kind: 'capture', label: 'Scan of 2106' }] };
  assert.equal(resolveView3d(poi({ sceneId: 'sail-2106', hotspotId: null, cameraPose: pose }), depsBoth).kind, 'glb');
  assert.deepEqual(resolveView3d(poi({ sceneId: 'sail-2201', hotspotId: null }), deps), { kind: 'image', url: 'https://suite.example/renders/sail-2201/D.jpg?v=1', roomLabel: 'Room 2201' });
  assert.deepEqual(resolveView3d(poi({ sceneId: 'sail-2514', hotspotId: null }), deps), { kind: 'none', roomLabel: 'Room 2514' });
  assert.equal(resolveView3d(poi(undefined), deps), null);
});
