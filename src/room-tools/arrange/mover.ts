// The one way to pick up, carry and put down a piece in the open 3D room. A finger, a mouse and
// a hand in front of the camera all go through here, so they follow the same rules.
export interface Mover {
  /** Pick up what is at this spot on the screen. Says what it was, or nothing. */
  grab(x: number, y: number): string | undefined;
  /** Carry it here. `turn` is added to the way it stood when it was picked up, radians. */
  carry(x: number, y: number, turn: number): void;
  drop(keep: boolean): void;
  /** What a pinch here would pick up. */
  over(x: number, y: number): string | undefined;
  /** Turn and tilt the room, in pixels of drag. */
  orbit(dx: number, dy: number): void;
  /** Above 1 comes closer. */
  zoom(by: number): void;
  redraw(): void;
}
let current: Mover | undefined;
/** Set by the open room while furniture can be moved. */
export const setMover = (mover?: Mover) => { current = mover; };
export const theMover = () => current;
