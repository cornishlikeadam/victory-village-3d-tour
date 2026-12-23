/**
 * The bridge to the Victory Village suite. This site is standalone (its own
 * Vercel project) and deliberately does NOT merge into the suite yet.
 * Room facts for the directory pad are copied from it (npm run sync:directory).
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

/**
 * Static hosting (GitHub Pages) has no Victory Village API behind it, and the
 * Suite deployment is disabled (HTTP 402). On those origins the app keeps
 * progress on the device instead of firing requests that can only fail.
 */
export const LOCAL_ONLY: boolean =
  import.meta.env.VITE_LOCAL_ONLY === '1' ||
  (typeof window !== 'undefined' && /\.github\.io$/.test(window.location.hostname));

/**
 * Where /renders, /films and relative splat paths are served from.
 * Set VITE_ASSET_BASE to a bucket or CDN holding the same paths to move
 * the files without touching anything else (docs/HOSTING.md).
 *
 * Dev uses this server. A production build uses the same origin, including
 * the GitHub Pages project path, because the suite host answers 402.
 * An empty string means paths stay root-absolute (`/renders/...`).
 */
function publishedAssetBase(): string {
  const raw = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return raw === '/' ? '' : raw;
}
export const ASSET_BASE: string = (import.meta.env.VITE_ASSET_BASE as string | undefined)?.replace(/\/$/, '')
  || (import.meta.env.DEV ? '' : publishedAssetBase());

/**
 * `vite dev` reads records through its own /api proxy (vite.config.ts), which
 * answers "no records" instead of an error when the live API is down. Built
 * sites read the suite directly. Writes always go to the suite, as before.
 */
const READ_BASE = import.meta.env.DEV ? '' : SUITE_BASE;
export const TOUR_READ_API = `${READ_BASE}/api/tour3d`;
export const STATE_API = `${READ_BASE}/api/state`;
export const TOUR_API = `${SUITE_BASE}/api/tour3d`;
/**
 * The full directory site. Usually the Suite, but it is not the asset host:
 * on GitHub Pages the room files are local while the directory stays the
 * Suite deployment, so this is kept separate from SUITE_BASE.
 */
export const DIRECTORY_URL: string =
  (import.meta.env.VITE_DIRECTORY_URL as string | undefined)?.replace(/\/$/, '') ?? SUITE_BASE;
export const SUITE_HOME = `${DIRECTORY_URL}/`;
