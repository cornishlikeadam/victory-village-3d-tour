import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateTour, manualFlightMs, autoplayFlightMs, autoplayEase, easeInOutCubic, pathLength, TOUR_VIEW_DEFAULTS, AUTOPLAY_DEFAULTS } from '../src/lib/tourData.ts';
import { validateSplats } from '../src/lib/splatRegistry.ts';
import { createDprGovernor, startDpr, DESKTOP_GOVERNOR, MOBILE_GOVERNOR } from '../src/lib/dprGovernor.ts';

const BASE = 'https://victory-village-suite.vercel.app';
const read = (f) => JSON.parse(readFileSync(new URL(`../src/data/${f}`, import.meta.url), 'utf8'));
const splats = () => validateSplats(read('splats.json'), BASE).splats;

test('manual flight: 700 ms + 120 ms per metre, held to 900–1600 ms', () => {
  assert.equal(manualFlightMs(0), 900);
  assert.equal(manualFlightMs(2), 940);
  assert.equal(manualFlightMs(5), 1300);
  assert.equal(manualFlightMs(50), 1600);
  assert.equal(manualFlightMs(-3), 900);
});

test('autoplay flight: 2100 ms + 220 ms per metre, held to 2100–5400 ms', () => {
  assert.equal(autoplayFlightMs(0), 2100);
  assert.equal(autoplayFlightMs(5), 3200);
  assert.equal(autoplayFlightMs(100), 5400);
});

test('easing curves start at 0, end at 1, are symmetric and never go backwards', () => {
  for (const ease of [easeInOutCubic, autoplayEase]) {
    assert.equal(ease(0), 0);
    assert.equal(ease(1), 1);
    assert.ok(Math.abs(ease(0.5) - 0.5) < 1e-9);
    let prev = 0;
    for (let i = 1; i <= 100; i++) {
      const v = ease(i / 100);
      assert.ok(v >= prev - 1e-12, 'monotonic');
      assert.ok(Math.abs(ease(i / 100) + ease(1 - i / 100) - 1) < 1e-9, 'symmetric');
      prev = v;
    }
  }
  // 65 % linear: autoplay moves visibly from the first frame, unlike the cubic.
  assert.ok(autoplayEase(0.1) > easeInOutCubic(0.1) * 5);
});

test('pathLength sums the polyline', () => {
  assert.equal(pathLength([[0, 0], [3, 4], [3, 10]]), 11);
  assert.equal(pathLength([[1, 1]]), 0);
});

test('shipped tour: 2106 strip holds all six stops (entry, living, both bedrooms, both baths); autoplay off', () => {
  const { tour, errors } = validateTour(read('tour.json'), splats());
  assert.deepEqual(errors, []);
  const ids = tour.guidedStops;
  for (const id of ['hs-2106-entrance', 'hs-2106-living', 'hs-2106-bedrooms', 'hs-2106-bedroom-b', 'hs-2106-bath-a', 'hs-2106-bath-b']) assert.ok(ids.includes(id), id);
  assert.equal(tour.autoplay.enabled, false);
  assert.ok(tour.autoplay.dwellMs >= 500);
  const s = tour.scenes.find((x) => x.id === 'sail-2106');
  assert.deepEqual(s.view, TOUR_VIEW_DEFAULTS);
  // Counter and wall art are never stops.
  assert.ok(!tour.hotspots.some((h) => /counter|wall-?art/i.test(h.id)));
});

test('view, transitionMs and autoplay are optional; bad values fall back with a sentence', () => {
  const base = read('tour.json');
  const plain = structuredClone(base);
  delete plain.autoplay;
  delete plain.scenes[0].view;
  let r = validateTour(plain, splats());
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.tour.autoplay, AUTOPLAY_DEFAULTS);
  assert.equal(r.tour.scenes[0].view, undefined);

  const bad = structuredClone(base);
  bad.autoplay = { enabled: 'yes', dwellMs: 10 };
  bad.scenes[0].view = { pitchMinDeg: 40, pitchMaxDeg: 10 };
  bad.hotspots[0].transitionMs = -5;
  r = validateTour(bad, splats());
  assert.equal(r.errors.length, 3);
  assert.match(r.errors.join('\n'), /autoplay/);
  assert.match(r.errors.join('\n'), /view needs/);
  assert.match(r.errors.join('\n'), /transitionMs/);
  assert.deepEqual(r.tour.autoplay, AUTOPLAY_DEFAULTS);
  assert.equal(r.tour.scenes[0].view, undefined);
  assert.equal(r.tour.hotspots.find((h) => h.id === bad.hotspots[0].id).transitionMs, undefined);

  const ok = structuredClone(base);
  ok.hotspots[0].transitionMs = 1200;
  r = validateTour(ok, splats());
  assert.equal(r.tour.hotspots.find((h) => h.id === ok.hotspots[0].id).transitionMs, 1200);
});

test('DPR governor: starts at min(dpr, 1.5), steps 0.25 down under 35 fps and up over 55, debounced', () => {
  assert.equal(startDpr(3, DESKTOP_GOVERNOR), 1.5);
  assert.equal(startDpr(1, DESKTOP_GOVERNOR), 1);
  assert.equal(startDpr(0.5, DESKTOP_GOVERNOR), 0.75);
  const g = createDprGovernor(1.5, DESKTOP_GOVERNOR);
  let now = 10_000;
  const feed = (fps, frames = DESKTOP_GOVERNOR.sampleFrames) => {
    let out = null;
    for (let i = 0; i < frames; i++) { now += 1000 / fps; const r = g.frame(1000 / fps, now); if (r !== null) out = r; }
    return out;
  };
  assert.equal(feed(25), 1.25);
  assert.equal(feed(34), null, 'debounced: 40 frames at 34 fps is under 1.5 s');
  now += 2000;
  assert.equal(feed(25), 1);
  now += 2000;
  assert.equal(feed(45), null, 'inside the band: hold');
  now += 2000;
  assert.equal(feed(60), 1.25);
  // Idle gaps (demand frameloop) reset the window instead of counting as slow frames.
  assert.equal(g.frame(5000, now), null);
  // Floor and ceiling.
  const low = createDprGovernor(0.75, DESKTOP_GOVERNOR);
  for (let i = 0; i < 200; i++) assert.equal(low.frame(100, 1e6 + i * 2000), null);
  assert.equal(MOBILE_GOVERNOR.downFps, 32);
  assert.equal(MOBILE_GOVERNOR.upFps, 52);
});
