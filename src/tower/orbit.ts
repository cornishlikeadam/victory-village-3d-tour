// How a finger, a mouse or the keys move the tower camera. No three.js and no DOM here,
// so the feel of it can be tested on its own.

/** The visitor's own view, on top of the pose the building asks for. */
export interface Look {
  /** Around the building, radians. */
  turn: number;
  /** Up and down, radians. */
  tilt: number;
  /** 1 is the framed view, larger is closer. */
  zoom: number;
  /** What the camera looks at, moved over the ground in metres. */
  panX: number;
  panZ: number;
}

export type Place = 'outside' | 'hall';

export const straight = (): Look => ({ turn: 0, tilt: 0, zoom: 1, panX: 0, panZ: 0 });

/** Radians for each pixel of drag. The same on every screen, so a phone is not twitchy and a desktop is not stiff. */
export const SPEED: Record<Place, { turn: number; tilt: number }> = {
  outside: { turn: 0.0044, tilt: 0.003 },
  hall: { turn: 0.0032, tilt: 0.0022 },
};
export const LIMITS: Record<Place, { tilt: [number, number]; zoom: [number, number] }> = {
  outside: { tilt: [-0.2, 0.85], zoom: [0.7, 2.6] },
  hall: { tilt: [-0.5, 0.5], zoom: [1, 2.2] },
};

const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v));

/** One finger or the mouse. Closer in, the same drag turns less, so detail stays easy to hold. */
export function dragLook(from: Look, dx: number, dy: number, place: Place): Pick<Look, 'turn' | 'tilt'> {
  const fine = 1 / Math.max(1, from.zoom) ** 0.6;
  const side = place === 'hall' ? 1 : -1;
  return {
    turn: from.turn + side * dx * SPEED[place].turn * fine,
    tilt: clamp(from.tilt + dy * SPEED[place].tilt * fine, LIMITS[place].tilt),
  };
}

export const zoomLook = (zoom: number, by: number, place: Place) => clamp(zoom * by, LIMITS[place].zoom);

/** Slide what is being looked at with the fingers. `metres` is how much ground one pixel covers. */
export function panLook(from: Look, dx: number, dy: number, azimuth: number, metres: number, reach: { x: number; z: number }): Pick<Look, 'panX' | 'panZ'> {
  const cos = Math.cos(azimuth), sin = Math.sin(azimuth);
  return {
    panX: clamp(from.panX + (-cos * dx - sin * dy) * metres, [-reach.x, reach.x]),
    panZ: clamp(from.panZ + (sin * dx - cos * dy) * metres, [-reach.z, reach.z]),
  };
}

/** A flick carries on a little: radians added to the goal when the finger lifts, never more than a gentle turn. */
export const glideTurn = (radiansPerSecond: number) => clamp(radiansPerSecond * 0.16, [-0.55, 0.55]);

/** The same direction with whole turns taken off, so going back to straight never spins the building. */
export const shortTurn = (turn: number) => Math.atan2(Math.sin(turn), Math.cos(turn));
