// Reference values: US Naval Observatory, aa.usno.navy.mil, for 32.08 N 81.09 W,
// read 28 Dec 2026 (rstt/oneday for times, celnav for geometric altitude and azimuth).
import assert from 'node:assert/strict';
import test from 'node:test';
import { savannahClock, savannahOffset, sunOn, sunPosition, sunTimes, SAVANNAH } from '../src/room-tools/sun/solar.ts';
import { bearingOf, sunInRoom, sunOnWindow, TURN } from '../src/room-tools/sun/bearing.ts';
import { clock, compass, directSun, lightFor, sunWords } from '../src/room-tools/sun/words.ts';
import { makeStore } from '../src/room-tools/sun/makeStore.ts';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not within ${by} of ${b}`);
const hm = (text) => { const [h, m] = text.split(':').map(Number); return h * 60 + m; };
const day = (month, d) => ({ year: 2026, month, day: d });

test('altitude and azimuth match the Naval Observatory', () => {
  for (const [when, altitude, azimuth] of [
    ['2026-06-21T17:26Z', 81.357, 179.653], ['2026-12-21T21:10Z', 12.351, 231.844], ['2026-03-21T13:00Z', 18.817, 101.866], ['2026-09-21T22:00Z', 16.516, 259.818],
  ]) {
    const sun = sunPosition(Date.parse(when));
    near(sun.altitude, altitude, 0.03, `${when} altitude`);
    near(sun.azimuth, azimuth, 0.15, `${when} azimuth`);
  }
});

test('sunrise, noon and sunset match the published times to two minutes, on the local clock', () => {
  // Published in standard time (UTC-5); the clock in Savannah reads an hour later in daylight saving time.
  for (const [d, saving, rise, noon, set] of [[day(3, 21), 60, '06:27', '12:31', '18:37'], [day(6, 21), 60, '05:19', '12:26', '19:34'], [day(9, 21), 60, '06:12', '12:17', '18:22'], [day(12, 21), 0, '07:21', '12:23', '17:24']]) {
    const t = sunTimes(d);
    near(t.sunrise, hm(rise) + saving, 2, `${d.month} sunrise`);
    near(t.noon, hm(noon) + saving, 1, `${d.month} noon`);
    near(t.sunset, hm(set) + saving, 2, `${d.month} sunset`);
  }
});

test('noon height is 90 minus latitude, plus or minus the tilt of the Earth', () => {
  const noon = (d) => sunOn(d, sunTimes(d).noon);
  near(noon(day(6, 21)).altitude, 90 - SAVANNAH.lat + 23.44, 0.05, 'June');
  near(noon(day(12, 21)).altitude, 90 - SAVANNAH.lat - 23.44, 0.05, 'December');
  near(noon({ year: 2026, month: 3, day: 20 }).altitude, 90 - SAVANNAH.lat, 0.3, 'equinox');
  near(noon(day(12, 21)).azimuth, 180, 0.2, 'due south');
});

test('daylight saving time follows New York, whatever clock the phone is on', () => {
  assert.equal(savannahOffset(day(6, 21)), -240);
  assert.equal(savannahOffset(day(12, 21)), -300);
  assert.equal(savannahOffset(day(3, 7)), -300);
  assert.equal(savannahOffset(day(3, 8)), -240);
  assert.equal(savannahOffset(day(11, 1)), -300);
  assert.deepEqual(savannahClock(Date.parse('2026-12-29T03:30Z')), { year: 2026, month: 12, day: 28, minutes: 22 * 60 + 30 });
});

test('a sun square to a wall comes straight at it in the room, however the room is turned', () => {
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) for (const building of ['sand', 'sail', 'surf']) for (const wall of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const bearing = bearingOf(wall, building, yaw);
    const [x, y, z] = sunInRoom({ altitude: 0, azimuth: bearing }, building, yaw);
    near(x, wall[0], 1e-9, 'x'); near(z, wall[1], 1e-9, 'z'); near(y, 0, 1e-9, 'y');
  }
  near(bearingOf([1, 0], 'sand', 0), 90 + TURN.sand, 1e-9, 'plan right is a little south of east');
  near(bearingOf([0, -1], 'sail', 0), TURN.sail, 1e-9, 'plan up is a little east of north');
  // Turned a quarter (+z to +x), a wall on the model's +z side looks along the building's +x.
  near(bearingOf([0, 1], 'surf', Math.PI / 2), 90 + TURN.surf, 1e-9, 'yaw');
  near(sunInRoom({ altitude: 90, azimuth: 0 }, 'sand', 0)[1], 1, 1e-9, 'overhead');
});

test('a window only gets sun from in front', () => {
  assert.equal(sunOnWindow({ altitude: 30, azimuth: 0 }, 180), 0);
  assert.equal(sunOnWindow({ altitude: -2, azimuth: 180 }, 180), 0);
  near(sunOnWindow({ altitude: 0.001, azimuth: 180 }, 180), 1, 1e-6, 'head on');
  // North-side rooms: early and late in June, never in December.
  assert.equal(directSun(day(12, 21), [17]).length, 0);
  const june = directSun(day(6, 21), [17]);
  assert.ok(june.length >= 1 && june[0][0] < hm('07:00'), JSON.stringify(june));
  const [south] = directSun(day(12, 21), [197]);
  assert.ok(south[0] > hm('07:20') && south[1] < hm('17:26') && south[1] - south[0] > 480, JSON.stringify(south));
});

test('plain words', () => {
  assert.equal(clock(16 * 60 + 10), '4:10 pm');
  assert.equal(clock(0), '12:00 am');
  assert.equal(clock(720), '12:00 pm');
  assert.equal(compass(359), 'north');
  assert.equal(compass(232), 'south-west');
  assert.equal(sunWords({ altitude: 12, azimuth: 262 }), 'sun is low in the west');
  assert.equal(sunWords({ altitude: 12, azimuth: 262 }, false), 'sun is low');
  assert.equal(sunWords({ altitude: -40, azimuth: 300 }), 'it is night');
});

test('light: no sun after dark, lamps on after dark, and no jumps on the way', () => {
  assert.equal(lightFor(-5).sunPower, 0);
  assert.equal(lightFor(-10).lamps, 1);
  assert.equal(lightFor(20).lamps, 0);
  for (let a = -20; a < 82; a += 0.25) {
    near(lightFor(a).sunPower, lightFor(a + 0.25).sunPower, 0.5, `sun at ${a}`);
    assert.match(lightFor(a).sun + lightFor(a).back, /^#[0-9a-f]{6}#[0-9a-f]{6}$/);
  }
});

test('the store tells listeners only about real changes', () => {
  const store = makeStore({ a: 1, b: 2 });
  let calls = 0;
  const stop = store.subscribe(() => { calls += 1; });
  store.set({ a: 1 }); store.set({ a: 3 }); stop(); store.set({ a: 4 });
  assert.equal(calls, 1);
  assert.deepEqual(store.get(), { a: 4, b: 2 });
});
