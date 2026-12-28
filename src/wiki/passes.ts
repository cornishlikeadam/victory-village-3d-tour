// How often the simulated people pass a simulated camera. Nobody real is counted: these are the
// same walkers the camera wall draws, over one hour of its clock. Each walk from one end of a
// path to the other counts once, if any of it is in the picture.
import { walkersOf, WIDE, type Camera } from '../cameras/cameras.ts';
import { holds } from '../tower/commons.ts';
import type { BuildingLayout } from '../tower/layout.ts';

const HALF = Math.atan(Math.tan((WIDE * Math.PI) / 360) * (16 / 9));
const FAR = 30, STEP = 0.4;
export function passesPerHour(layout: BuildingLayout, camera: Camera): number {
  const floor = layout.floors.find((f) => f.level === camera.floor);
  if (!floor) return 0;
  const place = floor.commons.find((c) => c.id === camera.placeId);
  const [ux, uz] = [Math.sin(camera.yaw), Math.cos(camera.yaw)];
  const seen = (x: number, z: number) => {
    const [dx, dz] = [x - camera.x, z - camera.z], ahead = dx * ux + dz * uz, aside = dx * uz - dz * ux;
    if (ahead < 0.3 || Math.hypot(dx, dz) > FAR || Math.abs(Math.atan2(aside, ahead)) > HALF) return false;
    // Walls: someone in the same place, or in the same hall.
    return place ? place.rects.some((r) => holds(r, x, z)) : Math.abs(aside) < 1.6;
  };
  return walkersOf(floor).reduce((passes, { points: [a, b], length, speed }) => {
    const steps = Math.ceil(length / STEP);
    const inPicture = Array.from({ length: steps + 1 }, (_, i) => i / steps).some((t) => seen(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t));
    return passes + (inPicture ? Math.floor((3600 * speed) / length) : 0);
  }, 0);
}
