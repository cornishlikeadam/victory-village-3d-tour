/**
 * The bridge to the Victory Village suite. This site is standalone (its own
 * Vercel project) and deliberately does NOT merge into the suite yet.
 *
 * - Room records + render/splat assets are served by the suite deployment
 *   (SUITE_BASE). When a splat lands in the suite at public/splats/<roomId>/,
 *   host it on R2/Vercel Blob and add the room to src/data/splats.json (see the
 *   README hosting section) — the viewer picks it up with no other change.
 * - Tour progress is read/written through the suite's /api/tour3d function
 *   (kept live in the suite as the bridge; see BRIDGE.md). Writes need the
 *   same edit key as the suite.
 *
 * To cut the bridge later (fully independent site), point SUITE_BASE at a
 * mirror or bundle the assets into public/ and swap TOUR_API for a local
 * function. Nothing else in the app depends on the suite's UI.
 */
export const SUITE_BASE: string =
  (import.meta.env.VITE_SUITE_URL as string | undefined)?.replace(/\/$/, '') ??
  'https://victory-village-suite.vercel.app';

export const TOUR_API = `${SUITE_BASE}/api/tour3d`;
export const STATE_API = `${SUITE_BASE}/api/state`;
export const SUITE_HOME = `${SUITE_BASE}/`;
