// The sun in plain words, and what the light does at each height. Pure.
import { sunOn, sunTimes, type Day, type SunPosition } from './solar.ts';
import { sunOnWindow } from './bearing.ts';

export const clock = (minutes: number) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = (bearing: number) => POINTS[Math.round((((bearing % 360) + 360) % 360) / 45) % 8];

/** The published sunrise and sunset sit a little below the flat horizon, because air bends light. */
const UP = -0.833;
export function sunWords({ altitude, azimuth }: SunPosition, direction = true): string {
  if (altitude < -12) return 'it is night';
  if (altitude < UP) return azimuth < 180 ? 'it is getting light' : 'it is getting dark';
  const height = altitude < 6 ? 'very low' : altitude < 25 ? 'low' : altitude < 50 ? 'part way up' : 'high';
  return `sun is ${height}${direction ? ` in the ${compass(azimuth)}` : ''}`;
}

/** Spells in the day, to the nearest five minutes, when the sun stands in front of at least one window. */
export function directSun(day: Day, bearings: number[]): [number, number][] {
  const spells: [number, number][] = [];
  const { sunrise, sunset } = sunTimes(day);
  for (let m = Math.ceil(sunrise / 5) * 5; m <= sunset; m += 5) {
    const sun = sunOn(day, m);
    // Under about three degrees the light only grazes the glass.
    if (!bearings.some((b) => sunOnWindow(sun, b) > 0.05)) continue;
    const last = spells[spells.length - 1];
    if (last && m - last[1] === 5) last[1] = m;
    else spells.push([m, m]);
  }
  return spells.filter(([from, to]) => to > from);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (from: number, to: number, v: number) => { const t = Math.max(0, Math.min(1, (v - from) / (to - from))); return t * t * (3 - 2 * t); };
type Rgb = [number, number, number];
type Stops = [altitude: number, colour: Rgb][];
const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
function mix(stops: Stops, altitude: number): string {
  const i = stops.findIndex(([a]) => a >= altitude);
  const [low, high] = i < 0 ? [stops[stops.length - 1], stops[stops.length - 1]] : [stops[Math.max(0, i - 1)], stops[i]];
  const t = high[0] === low[0] ? 0 : (altitude - low[0]) / (high[0] - low[0]);
  return `#${low[1].map((v, k) => Math.round(lerp(v, high[1][k], t)).toString(16).padStart(2, '0')).join('')}`;
}
const stops = (...list: [number, string][]): Stops => list.map(([a, h]) => [a, hex(h)]);
const SUN = stops([-1, '#ff6a2a'], [5, '#ff9348'], [14, '#ffc285'], [30, '#ffe3bf'], [60, '#fff3e2']);
const SKY = stops([-12, '#6d8bd0'], [-4, '#8f8fcb'], [2, '#d9b3b0'], [12, '#e8e2da'], [40, '#eaf0f5']);
const BACK = stops([-12, '#0c111b'], [-4, '#1d1c2b'], [2, '#3a2a28'], [14, '#3b3631'], [40, '#403d38']);
const GLASS = stops([-12, '#16233d'], [-4, '#4b4f7c'], [2, '#e09a72'], [14, '#c4d9e4'], [40, '#cfe6f2']);

export interface Light { sun: string; sunPower: number; sky: string; skyPower: number; back: string; glass: string; glow: number; reflections: number; exposure: number; /** 0 off, 1 fully on. */ lamps: number }
export function lightFor(altitude: number): Light {
  const day = ramp(-8, 14, altitude);
  return {
    sun: mix(SUN, altitude), sunPower: ramp(UP - 0.4, 14, altitude) * 5.5 + ramp(UP - 0.4, 1.5, altitude) * 2.5,
    sky: mix(SKY, altitude), skyPower: lerp(0.16, 0.62, day),
    back: mix(BACK, altitude), glass: mix(GLASS, altitude), glow: lerp(0.25, 0.5, day),
    reflections: lerp(0.035, 0.3, day), exposure: 1.05,
    lamps: 1 - ramp(-4, 5, altitude),
  };
}
