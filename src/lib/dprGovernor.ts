// Frame-rate governed device-pixel-ratio. Pure: the viewer feeds it frame times and
// applies the DPR it returns. Tuning (range, step, thresholds) follows the spec's
// observed numbers; the code is ours.

export interface DprGovernorOptions {
  min: number;
  max: number;
  step: number;
  /** Step down when the sampled rate falls below this. */
  downFps: number;
  /** Step up when the sampled rate rises above this. */
  upFps: number;
  /** Frames per sample window. */
  sampleFrames: number;
  /** Minimum time between two changes, ms. */
  debounceMs: number;
}

export const DESKTOP_GOVERNOR: DprGovernorOptions = { min: 0.75, max: 2, step: 0.25, downFps: 35, upFps: 55, sampleFrames: 40, debounceMs: 1500 };
export const MOBILE_GOVERNOR: DprGovernorOptions = { ...DESKTOP_GOVERNOR, downFps: 32, upFps: 52 };

/** Starting DPR: the device ratio, but never above 1.5 (or the governor ceiling). */
export const startDpr = (deviceDpr: number, opts: DprGovernorOptions) =>
  snap(Math.min(Math.max(deviceDpr || 1, opts.min), 1.5, opts.max), opts);

const snap = (v: number, o: DprGovernorOptions) => Math.round(v / o.step) * o.step;

export interface DprGovernor {
  /** Feed one continuous-frame interval (ms). Returns the new DPR when it should change. */
  frame: (intervalMs: number, now: number) => number | null;
  /** Forget the current window, e.g. after the loop went idle. */
  reset: () => void;
  readonly dpr: number;
}

export function createDprGovernor(initial: number, opts: DprGovernorOptions): DprGovernor {
  let dpr = Math.min(opts.max, Math.max(opts.min, snap(initial, opts)));
  let sum = 0;
  let count = 0;
  let lastChange = -Infinity;
  return {
    get dpr() { return dpr; },
    reset() { sum = 0; count = 0; },
    frame(intervalMs, now) {
      // Idle gaps (demand frameloop) and tab switches are not frame-rate evidence.
      if (!(intervalMs > 0) || intervalMs > 250) { sum = 0; count = 0; return null; }
      sum += intervalMs;
      count += 1;
      if (count < opts.sampleFrames) return null;
      const fps = 1000 / (sum / count);
      sum = 0;
      count = 0;
      if (now - lastChange < opts.debounceMs) return null;
      let next = dpr;
      if (fps < opts.downFps) next = Math.max(opts.min, dpr - opts.step);
      else if (fps > opts.upFps) next = Math.min(opts.max, dpr + opts.step);
      if (next === dpr) return null;
      dpr = next;
      lastChange = now;
      return dpr;
    },
  };
}
