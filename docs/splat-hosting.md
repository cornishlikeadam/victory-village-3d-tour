# Splat hosting

Splat files are hosted off-git on the suite's Vercel Blob store, under the
`tour-scans/` prefix, in versioned, immutable files. Never commit `.spz`,
`.sog`, `.ply`, `.splat`, `.ksplat` or `.rad` files (`.gitignore` blocks them;
verify with `git ls-files | grep -Ei '\.(spz|sog|ply|splat|ksplat|rad)$'` —
it must print nothing).

Current entries (`src/data/splats.json`, verified 15 Dec 2026):

| Room | Kind | URL |
|---|---|---|
| sail-2106 | capture (Polycam LiDAR, 7 Dec 2026, converted point cloud → `.spz`) | `https://5uutrtiymlravrwz.public.blob.vercel-storage.com/tour-scans/sail-2106/sail-2106-polycam-2026-12-07-v1.spz` |

Demo/placeholder splats were removed 15 Dec 2026 at the owner's request.
Rooms without a capture show their GLB model. Do not add demo entries.

## Adding a capture

1. Export `.spz` (about 10× smaller than `.ply`) from Polycam/Luma/Scaniverse,
   crop floaters, and upload under a new versioned name
   (`<building>-<room>-v<N>.spz`). Never overwrite a name.
2. Check it:

   ```sh
   npm run check:splat-url -- https://<host>/<building>-<room>-v<N>.spz
   ```

   Expect `OK`, status 200 and `access-control-allow-origin *`. Blob does not
   send `accept-ranges` or `content-length` on HEAD, so the loader falls back
   to the registry `sizeMB`, labeled approximate.
3. Add one entry to `src/data/splats.json` (`kind: "capture"`, real label,
   `sizeMB`, poster, rotation, `startCamera` inside the room at eye height)
   and, if the room needs walk bounds or more stops, a scene/hotspots in
   `src/data/tour.json`. `npm test` validates both files.
4. Deploy. No code change is needed for a new entry.
