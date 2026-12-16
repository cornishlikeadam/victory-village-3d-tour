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

## Capture quality (why 2106 looks speckled, and the fix)

The current 2106 `.spz` was converted from a Polycam **point cloud**
(1.08M LiDAR points). A point cloud has no trained, soft Gaussian splats, so
it renders grainy no matter the encoder settings. A voxel-smoothed re-encode
was tried 15 Dec and produced files that decode cleanly but render invisible
in Spark, so v1 remains live.

For a Google-Earth-clean interior, capture the room with a **trained**
Gaussian-splat app instead of LiDAR points:

- **Scaniverse** (iOS, free) or **Luma AI / Polycam Gaussian Splatting mode**
  where available: scan the room slowly, export `.spz` (or `.sog`/`.ply`
  with Gaussian attributes — not a point cloud).
- Upload under `tour-scans/<room>/<room>-v<N>.spz` (versioned, never overwrite).
- Run `npm run check:splat-url -- <url>`, then replace that room's entry in
  `src/data/splats.json` (`url`, `sizeMB`, label, `kind: "capture"`,
  `capturedOn`, `splatCount` from the export, `lastVerified`).
- Rooms without a trained capture show their GLB dollhouse model — never a
  demo splat (removed 15 Dec 2026).

The textured Polycam mesh (OBJ+textures → 1.8 MB GLB, hosted at
`tour-scans/sail-2106/sail-2106-scan-textured-v1.glb`) was evaluated for
Walk-inside and rejected: viewed from inside it is fragmented surface
patches, worse than the dollhouse GLB. It remains hosted for reference.

## Encoding experiments (15 Dec 2026, do not repeat blindly)

- `.splat` scale field is a **direct float** in Spark's decoder (not log):
  log-scales (−3.1) rendered invisible; direct 0.045 rendered as fog.
- PLY-route encodes (standard gaussian PLY → SPZ) timed out loading in the
  viewer (30 s loader timeout at 0%) despite decoding cleanly in Node.
- Voxel-averaged 3 cm points (267k gaussians) lost furniture detail vs the
  867k-point v1. **v1 remains the live file** until a trained capture arrives.

## Smoothed point-cloud variant (15 Dec 2026, branch `splat-smoothed-2106`)

`sail-2106-polycam-2026-12-07-v2-smoothed.spz` (5.26 MB, 619,481 gaussians)
is a cleaned re-encode of the same point cloud, registered as `smoothedUrl`
on the 2106 entry with `splatKind: "pointcloud"`. Diagnosis of v1: uniform
scale 0.005 m, opacity 0.922, median NN spacing 0.012 m. Smoothing: SOR k=16
(mean+2σ) removed 23,265; footprint crop +0.15 m removed 130,468; 1.5 cm
voxel merge; per-splat scale clamp(1.6×NN, 0.008–0.03 m), opacity 0.70.
The viewer defaults to Smoothed for this room; Raw stays one tap away.

### Dropping in a trained capture later (no code changes)

1. Export `.spz` from Scaniverse/Luma/Brush (trained Gaussians, not points).
2. Upload versioned: `tour-scans/sail-2106/sail-2106-v3.spz`; run
   `npm run check:splat-url -- <url>`.
3. In `splats.json` set the entry's `url` to the new file, `sizeMB`,
   `splatKind: "trained"`, `capturedOn`, `splatCount`, `lastVerified`.
   The chip becomes PHOTOREAL automatically; `smoothedUrl` may stay as the
   A/B point-cloud comparison or be removed.
