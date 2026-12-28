// Which way each building really stands, and so which way a room's windows look.
//
// How the bearings were found: the building outlines on OpenStreetMap (Sand is way
// 846268639, Sail way 849614503, Surf way 847381891, read 28 Dec 2026). Every wall of
// each outline was measured, weighted by its length and folded onto one right-angled
// grid. The grid is turned clockwise from true north by 17.0, 16.6 and 17.4 degrees.
// West Victory Drive itself, which the buildings stand along, runs 16.7 to 17.7 degrees
// off due east-west on the same map. The handedness of the plan sheets was checked too:
// Sail's outline is a U open to the south, as on its sheets, and the 2106 scan plan calls
// the window wall north, which is where the plan puts it. Outlines drawn from aerial
// photos are good to a degree or so; the panel says "about 2 degrees".
//
// Layout axes (src/tower/layout.ts): +x runs along Victory Drive to the east, +z away from it.
import type { JourneyBuilding } from '../../lib/journey.ts';
import type { SunPosition } from './solar.ts';

export const TURN: Record<JourneyBuilding, number> = { sand: 17, sail: 16.6, surf: 17.4 };
/** Flipped copies whose short window wall lands against the next room. Which way round they are is not settled. */
export const IN_DOUBT = new Set(['1121', '1321']);

const RAD = Math.PI / 180;
export type Flat = [x: number, z: number];
/** three.js rotation.y, as the layout uses it. */
const turn = ([x, z]: Flat, yaw: number): Flat => [x * Math.cos(yaw) + z * Math.sin(yaw), z * Math.cos(yaw) - x * Math.sin(yaw)];

/** Unit vector from the room towards the sun, in the room model's own axes. */
export function sunInRoom({ altitude, azimuth }: SunPosition, building: JourneyBuilding, yaw: number): [number, number, number] {
  const a = (azimuth - 90 - TURN[building]) * RAD;
  const [x, z] = turn([Math.cos(a), Math.sin(a)], -yaw);
  const flat = Math.cos(altitude * RAD);
  return [x * flat, Math.sin(altitude * RAD), z * flat];
}
/** True bearing of a direction given in the room model's own axes. */
export function bearingOf(direction: Flat, building: JourneyBuilding, yaw: number): number {
  const [x, z] = turn(direction, yaw);
  return (((Math.atan2(z, x) / RAD + 90 + TURN[building]) % 360) + 360) % 360;
}
/** How squarely the sun meets a window that looks towards `bearing`: 0 when it is behind the wall or down, 1 head on. */
export function sunOnWindow({ altitude, azimuth }: SunPosition, bearing: number): number {
  return altitude <= 0 ? 0 : Math.max(0, Math.cos(altitude * RAD) * Math.cos((azimuth - bearing) * RAD));
}
