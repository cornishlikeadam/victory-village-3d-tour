import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createHash, timingSafeEqual } from 'node:crypto';
import { emptyTourState, mergeTourUpdate, MAX_BODY_CHARS, validateTourUpdate } from '../src/lib/tour3d.js';
import { blobTour3dStore, Tour3dConflict } from '../server/tour3d-store.js';
import type { Tour3dStore } from '../server/tour3d-store.js';
// 3D tour checklist. Reading is public (progress is not sensitive); changing an item needs the edit key.
// Each POST changes one item and is merged server-side, so two people ticking different items never overwrite each other.
export function createTour3dHandler(store: Tour3dStore, expectedKey = () => process.env.SUITE_EDIT_KEY || '', attempts = 3) {
  return async (req: VercelRequest, res: VercelResponse) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
    try {
      if (req.method === 'GET') return res.status(200).json({ data: (await store.read())?.data || emptyTourState() });
      const want = expectedKey();
      const given = typeof req.headers['x-edit-key'] === 'string' ? req.headers['x-edit-key'] : '';
      const hash = (v: string) => Uint8Array.from(createHash('sha256').update(v).digest());
      if (want.length < 24 || !timingSafeEqual(hash(want), hash(given))) return res.status(401).json({ error: 'Enter the edit key to check items.' });
      if (!String(req.headers['content-type'] || '').includes('application/json')) return res.status(415).json({ error: 'Send JSON.' });
      const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? '');
      if (raw.length > MAX_BODY_CHARS) return res.status(413).json({ error: 'This update is too large.' });
      let update;
      try { update = validateTourUpdate(typeof req.body === 'string' ? JSON.parse(req.body) : req.body); }
      catch (error) { return res.status(400).json({ error: error instanceof SyntaxError ? 'Send valid JSON.' : error instanceof Error ? error.message : 'Invalid update.' }); }
      // Read, merge this one item, write with the etag; on a simultaneous save, re-read and merge again.
      for (let i = 0; i < attempts; i += 1) {
        const existing = await store.read();
        const next = mergeTourUpdate(existing?.data || emptyTourState(), update);
        try {
          await store.write(next, existing?.etag);
          return res.status(200).json({ data: next });
        } catch (error) { if (!(error instanceof Tour3dConflict)) throw error; }
      }
      return res.status(409).json({ error: 'Someone saved at the same moment. Try again.' });
    } catch {
      // Do not expose blob URLs, credentials or storage internals.
      return res.status(503).json({ error: 'Tour progress is unavailable right now. Try again shortly.' });
    }
  };
}
export default createTour3dHandler(blobTour3dStore);
