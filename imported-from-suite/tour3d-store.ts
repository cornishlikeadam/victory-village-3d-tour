import { get, put, BlobNotFoundError, BlobPreconditionFailedError } from '@vercel/blob';
import { normalizeTourState } from '../src/lib/tour3d.js';
import type { TourState } from '../src/lib/tour3d.js';
export class Tour3dConflict extends Error {}
export interface Tour3dStore {
  read(): Promise<{ data: TourState; etag: string } | null>;
  /** Write only if the stored copy still has this etag (no etag = create, fail if it exists). */
  write(data: TourState, etag?: string): Promise<void>;
}
// One small JSON blob. Progress is not sensitive (GET /api/tour3d is public), so it is stored as plain JSON.
// The blob URL itself is never sent to the browser; everything goes through the API.
const PATHNAME = 'vv-tour3d/state.json';
export const blobTour3dStore: Tour3dStore = {
  async read() {
    try {
      const blob = await get(PATHNAME, { access: 'public', useCache: false });
      if (!blob) return null;
      if (blob.statusCode !== 200) throw new Error('Could not read tour progress.');
      return { data: normalizeTourState(JSON.parse(await new Response(blob.stream).text())), etag: blob.blob.etag };
    } catch (error) { if (error instanceof BlobNotFoundError) return null; throw error; }
  },
  async write(data, etag) {
    try {
      await put(PATHNAME, JSON.stringify(data), {
        access: 'public', addRandomSuffix: false, allowOverwrite: Boolean(etag),
        ...(etag ? { ifMatch: etag } : {}), contentType: 'application/json', cacheControlMaxAge: 0,
      });
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError || (error instanceof Error && /already exists/i.test(error.message))) throw new Tour3dConflict('Tour progress changed.');
      throw error;
    }
  },
};
