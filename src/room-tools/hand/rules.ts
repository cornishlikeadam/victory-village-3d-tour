// What a hand is asking for. Takes where the hand is, says pick up, move, put down or scroll.
// Pure: no camera, no three.js, no page, so every rule here can be tested with plain numbers.
//
// Grown from the gesture rules in KJ's habitat-os room: a pinch always wins, letting go needs the
// fingers clearly apart for a moment, and a pause follows so one pinch is never read as two.

export interface Point { x: number; y: number }
export interface HandSample extends Point {
  /** Thumb tip to finger tip, as a share of the palm. */
  pinch: number;
  /** First two fingers up, the others folded: the scroll sign. */
  scroll: boolean;
  /** Which way the hand points on the picture, radians. */
  angle: number;
}
export type HandAction =
  | { type: 'grab' | 'move'; x: number; y: number; /** How far the wrist has turned since the grab. */ twist: number }
  | { type: 'drop' }
  | { type: 'scroll'; dx: number; dy: number };

export const PINCH_CLOSED = 0.4;
export const PINCH_OPEN = 0.62;
/** Past this the fingers are opening, and the middle of the pinch wanders, so the piece waits. */
const PINCH_LOOSE = 0.52;
const HOLD_BEFORE_GRAB = 70, HOLD_BEFORE_DROP = 70, HOLD_BEFORE_SCROLL = 120, REST = 260;
/** A hand lost for less than this is a blink of the tracker, not a hand taken away. */
const LOST = 450;
/** A wrist is never still. It has to turn this far before the piece does. */
const TWIST_SLACK = (14 * Math.PI) / 180;

const short = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export class HandRules {
  private holding = false;
  private pinchSince: { at: number; x: number; y: number } | null = null;
  private openSince: number | null = null;
  private lostSince: number | null = null;
  private scrollSince: number | null = null;
  private scrollFrom: Point | null = null;
  private restUntil = -Infinity;
  private angle = 0;
  private turned = 0;
  private slack = 0;

  get isHolding() { return this.holding; }

  update(hand: HandSample | null, now: number): HandAction | null {
    if (!hand) {
      this.pinchSince = null; this.scrollSince = null; this.scrollFrom = null;
      if (!this.holding) return null;
      this.lostSince ??= now;
      return now - this.lostSince >= LOST ? this.drop(now) : null;
    }
    this.lostSince = null;
    if (this.holding) {
      if (hand.pinch > PINCH_OPEN) {
        this.openSince ??= now;
        return now - this.openSince >= HOLD_BEFORE_DROP ? this.drop(now) : null;
      }
      this.openSince = null;
      if (hand.pinch > PINCH_LOOSE) return null;
      // Added up step by step, so a half turn does not jump the other way round.
      this.turned += short(hand.angle - this.angle);
      this.angle = hand.angle;
      if (this.turned - this.slack > TWIST_SLACK) this.slack = this.turned - TWIST_SLACK;
      if (this.turned - this.slack < -TWIST_SLACK) this.slack = this.turned + TWIST_SLACK;
      return { type: 'move', x: hand.x, y: hand.y, twist: this.slack };
    }
    if (now < this.restUntil) return null;
    if (hand.pinch < PINCH_CLOSED) {
      this.scrollSince = null; this.scrollFrom = null;
      this.pinchSince ??= { at: now, x: hand.x, y: hand.y };
      if (now - this.pinchSince.at < HOLD_BEFORE_GRAB) return null;
      const { x, y } = this.pinchSince;
      this.holding = true; this.openSince = null; this.angle = hand.angle; this.turned = 0; this.slack = 0; this.pinchSince = null;
      // Where the fingers closed, not where they have drifted to since.
      return { type: 'grab', x, y, twist: 0 };
    }
    this.pinchSince = null;
    if (!hand.scroll) { this.scrollSince = null; this.scrollFrom = null; return null; }
    this.scrollSince ??= now;
    if (now - this.scrollSince < HOLD_BEFORE_SCROLL) return null;
    const from = this.scrollFrom;
    this.scrollFrom = { x: hand.x, y: hand.y };
    return from ? { type: 'scroll', dx: hand.x - from.x, dy: hand.y - from.y } : null;
  }

  private drop(now: number): HandAction {
    this.holding = false; this.openSince = null; this.lostSince = null; this.restUntil = now + REST;
    return { type: 'drop' };
  }
}

/** The one-euro filter: steady when the hand is still, quick when it moves. */
export class Steady {
  private at: number | null = null;
  private value = 0;
  private speed = 0;
  private readonly calm: number;
  private readonly quick: number;
  constructor(calm = 1.4, quick = 0.012) { this.calm = calm; this.quick = quick; }
  next(raw: number, now: number): number {
    if (this.at === null || now - this.at > 400) { this.at = now; this.value = raw; this.speed = 0; return raw; }
    const dt = Math.max(1, now - this.at) / 1000;
    const share = (cut: number) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
    this.speed += share(1) * ((raw - this.value) / dt - this.speed);
    this.value += share(this.calm + this.quick * Math.abs(this.speed)) * (raw - this.value);
    this.at = now;
    return this.value;
  }
}

/** Where a camera picture of one shape lands when it fills a stage of another, and back. */
export interface Fit { scale: number; left: number; top: number; width: number; height: number; mirrored: boolean }
export function coverFit(video: { width: number; height: number }, stage: { width: number; height: number }, mirrored: boolean): Fit {
  const scale = Math.max(stage.width / Math.max(1, video.width), stage.height / Math.max(1, video.height));
  const width = video.width * scale, height = video.height * scale;
  return { scale, left: (stage.width - width) / 2, top: (stage.height - height) / 2, width, height, mirrored };
}
export const onStage = ({ x, y }: Point, fit: Fit): Point => ({ x: fit.left + (fit.mirrored ? 1 - x : x) * fit.width, y: fit.top + y * fit.height });

const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** Read the 21 points of a hand, already placed on the stage in pixels. */
export function readHand(points: Point[]): HandSample {
  const wrist = points[0];
  // The palm looks short from the side, so its width stands in for its length.
  const palm = Math.max(far(wrist, points[9]), far(points[5], points[17]) * 1.25, 1);
  const up = (tip: number, joint: number) => far(points[tip], wrist) > far(points[joint], wrist) * 1.15;
  const folded = (tip: number, joint: number) => far(points[tip], wrist) < far(points[joint], wrist) * 1.05;
  return {
    x: (points[4].x + points[8].x) / 2,
    y: (points[4].y + points[8].y) / 2,
    pinch: far(points[4], points[8]) / palm,
    scroll: up(8, 6) && up(12, 10) && folded(16, 14) && folded(20, 18),
    angle: Math.atan2(points[9].y - wrist.y, points[9].x - wrist.x),
  };
}
