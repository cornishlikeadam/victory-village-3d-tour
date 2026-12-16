# Layer 0 report — Spatial Studio verification

Date: 15 Dec 2026. Site: https://victory-village-3d-tour.vercel.app
(final deploy `victory-village-3d-tour-7asvq9vdr-cornishlikeadams-projects.vercel.app`,
rollback: `victory-village-3d-tour-6biv7axtm-cornishlikeadams-projects.vercel.app`).
Repo: `~/.t3/scratch/victory-village-3d-tour`, branch `main`, no commits, no git remote.
All production checks below are read-only (GET only; the integrity harness aborts and
counts every non-GET request). Nothing was written to production data.

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Mobile overflow | PASS | integrity harness at 390×844: zero horizontal scroll, joystick on screen; screenshots `i1-phone-room-panel.png`, `i1-phone-walk-inside.png` |
| 2 | splats.json | PASS | `src/data/splats.json` + validator `src/lib/splatRegistry.ts`; bad-entry tests pass (`npm test` 15/15); `git ls-files \| grep -Ei '\.(spz\|sog\|ply\|splat\|ksplat\|rad)$'` prints nothing; one JSON entry opens a viewer with no code change (tested) |
| 3 | Floor-plan / POI data | PASS (updated) | `src/data/floorplans.json` now uses the real traced plans supplied 15 Dec: `sail-2106` traced from the 7 Dec Polycam LiDAR scan, `sail-2107`/`sail-l1-west-wing` traced from sheet A02-01e. Traced room ids normalized to lowercase; the `counter` POI has null x/y (listed as a stop, not drawn) and the validator accepts that explicitly. 2106 has 6 drawn POIs + 1 unplaced. "Counter / Wall Art" remains labeled unplaced — no Victory source for its position |
| 4 | Spatial Studio page | PASS | `#/studio/<planId>/<poiId>` survives reload (integrity: `sail-2107/bath-107a` → "Unit 107E bath A" at both sizes); screenshots `i4-studio-desktop-stop1.png`, `i4-studio-phone-stop1.png` |
| 5 | Tokens | PASS | computed styles + contrast checked in the studio run; amber-on-tint text uses `#92400E` (6.04:1) |
| 6 | Interactive plan + tour | PASS | keyboard Tab/Enter/Arrows, autoplay off by default (studio harness, 0 axe violations) |
| 7 | View in 3D | PASS | modal on desktop, full-screen sheet on mobile, Esc closes, focus returns; demo label visible on 2107/2109/2111 |
| 8 | Accessibility | PASS | axe: 0 serious/critical at 1440×900 and 390×844 (studio harness) |
| 9 | Existing features intact | PASS | integrity: 2106 GLB opens, 2107 demo splat opens with "Demo, not a capture of this room", 2114 shows "Model coming"; counts match `/api/state` per floor (Sail 176, Surf 217 spaces) |
| 10 | Verification run | PASS | integrity harness against the final deploy: **14/14 PASS**, zero console errors, zero failed requests, zero production writes. Screenshots in this folder |

## Fixes made in this pass (the interrupted Layer 0 run, finished)

1. **Honest demo labeling:** the room list badge said PHOTOREAL for every splat
   room. It now reads DEMO for `kind: "demo"` rooms (2107/2109/2111) and
   PHOTOREAL only for real captures (2106).
2. **Real scan live:** `sail-2106` loads the owner's Polycam scan converted to
   `.spz`, self-hosted on Vercel Blob (`tour-scans/sail-2106/…-v1.spz`, 7.08 MB),
   starting inside at 1.6 m eye height with walk bounds sized to the unit.
   The butterfly demo is mirrored to `tour-scans/demo/` — nothing loads from
   sparkjs.dev (verified: 0 occurrences in the live bundle; `npm run
   check:splat-url` OK for both files, Range requests return 206).
3. **Real camera stops:** 2106 now has 6 stops (Entrance, Living, Bedroom A,
   Bedroom B, Bath A, Bath B) with poses from the traced plan, plus a
   `?authoring=1` "Copy pose" tool in the viewer (absent without the query).
   Reset flies back to the stop you opened ("Reset to this stop"), falling
   back to the scene start view. Stop thumbnails use the room's real
   dollhouse render (the earlier `/stops/*.jpg` paths 404'd).
4. **Black first frame fixed:** opening 2106 reached "ready" but presented a
   black canvas until the visitor touched the view (Spark finishes its upload
   after `initialized`; the demand frameloop then idled). Bounded redraws at
   300/800/1500 ms after load settle it. Verified live: interior visible on
   open, 0 console errors (`sail-2106-real-scan-live.png`).
5. **Mobile polish:** tour/list controls raised to ≥44px (`min-h-11`/`h-11
   w-11`); phone plan labels show only the selected stop (no overlap);
   full-screen tour on phones via "Open full-screen tour".
6. **Films gated:** no room has a hosted film (all 404 on 15 Dec), so the film
   slot now only renders for rooms listed in `src/data/films.json` (empty) —
   no failing requests.
7. Docs: `docs/splat-hosting.md` written (was referenced but missing);
   README pilot status updated.

Note on the pilot harness (`/tmp/pwwalk/pilot.mjs`, not in this repo): its
"idle draw calls = 0 in 4 s" assertion now measures during the 1.5 s settle
redraws after a real scan loads, so it can report 1 draw where the demo
reported 0. The focused live check above (ready + visible + 0 errors) is the
accurate signal; the harness assertion should wait out the settle window.

## Carry-overs (mapped to layers)

- **Layer 1:** `docs/data-model.md`, room adapter, `check:data` script — not done.
- **Layer 2:** dimension lines, POI collision beyond phone-selected-label, plan drawer — partially done in the studio run.
- **Layer 3:** panel Details link, tour/explore toggle — not done.
- **Layer 4:** waypoint spline flights, hotspot distance fade, loader timeout/Retry variants, minimap cone — pose tool + stops done; rest not done.
- **Layer 5:** bottom sheet snap points, perf budget run — 44px targets + mobile gate done; sheet not done.
- **Layer 6:** Reports tab / metrics — not done. Empty-state files (`maintenance.json`) not created.
- Real per-stop thumbnail crops (from splat screenshots) and more real scans
  (one per Sail/Surf room type) are capture work, not code: drop a `.spz` on
  Blob, add one `splats.json` entry, flip `kind` to `capture`.

## Addendum — 15 Dec evening (owner screenshots)

Owner flagged three problems from the live site; disposition:

1. **Butterfly demo popping up instead of the actual 3D — FIXED.** Demo splat
   scenes (2107/2109/2111) removed from `splats.json`/`tour.json`. Those rooms
   now show their real GLB models (verified live: 2111 panel, zero errors).
   The old integrity harness's "2107 demo splat" check is obsolete by design.
2. **Floor map glyphs — FIXED.** `FloorMap` redrawn as a cream block plan:
   plate, corridor bands, labeled apartment rectangles sized by type
   (evidence: `floorplan-blockplan-live.png`).
3. **Splat looks speckled — PARTIAL.** The 2106 splat is a Polycam point cloud
   converted to gaussians; a point cloud has no trained soft splats, so it
   renders grainy. A voxel-smoothed re-encode (267k gaussians, 2.3 MB) was
   built three ways (.splat/.ply/PLy→SPZ) but rendered invisible in Spark
   while decoding cleanly in Node — abandoned rather than ship a broken file;
   v1 remains live. The textured scan mesh GLB (1.8 MB, hosted) was also
   tried for Walk-inside and rejected: from inside it's fragmented patches,
   worse than the dollhouse GLB. **Real fix:** capture with a trained-GS app
   (Scaniverse/Luma export `.spz`) per room type — the viewer accepts such a
   file with one `splats.json` entry, no code change. See `docs/splat-hosting.md`.

Note: a second agent session was editing this folder concurrently
(18:16–18:33, incl. a new TourViewer/studio/report build). This addendum's
changes were made on top of that tree after it went quiet; tests 15/15 and
`validate:spatial` pass on the combined tree.

## Addendum 2 — Blender-first (owner request, 15 Dec evening)

Per owner direction ("just use the blender render as long as its discoverable
and not just a bunch of splats"): the Blender GLB is now the primary,
discoverable 3D everywhere it exists —
- directory list badge shows **3D** before any splat badge;
- room panel opens on the Blender model (button labeled "Blender 3D model"),
  with Walk-inside and Cutaway image beside it; the photoreal scan is a quiet
  text link below the buttons (2106 only);
- Spatial Studio "View in 3D" resolves GLB before splat (test added).
The splat tour remains available for the one scanned room via that link and
the header Tour button. Evidence: `sail-2106-blender-first-live.png` (0 errors).

## Addendum 3 — Reference-tour framing pass (15 Dec evening, local, NOT deployed)

Owner: tour should perform like the Real Horizons reference; splat looked
splotchy and the frame of reference inaccurate.

**Splat encoding (diagnosed, experiments rejected):** Spark's `.splat`
decoder treats scale as a direct float. v2 (log-scales −3.1) rendered
invisible; v3 (direct 0.045) rendered as fog; v8 (direct 0.02, alpha 200)
still foggy near the camera; v6/v9 (PLY route) timed out loading in the
viewer despite decoding cleanly in Node. V9 voxel-smoothed (267k gaussians)
rendered but lost furniture detail vs v1 (867k points). **Decision: v1
stays live** — it is the most readable rendering of this point cloud.
Reference-grade quality still requires a trained-GS capture (Scaniverse/
Luma `.spz`) per room type; the viewer accepts it with one data entry.

**Frame of reference (fixed and verified locally):**
- Tour now opens on the **Living room** stop (was Entrance inside the narrow
  hall): `startStopId` + scene `startCamera` set to the Living pose exactly
  (validator: opening stop and start camera must agree).
- Bedroom B camera moved to a diagonal corner view (both beds + wardrobes in
  frame, marker on the far bed, minimap cone matches); Bedroom A kept its
  proven pose after a diagonal variant landed inside a wardrobe (validator
  also rejected that cell as occupied).
- Evidence: `tour2106-opening-living.png`, `tour2106-bedroom-a.png`,
  `tour2106-bedroom-b.png` — minimap cone/room highlight match each view.

**Verification (local preview, not production):** `npm test` 15/15,
`validate:spatial` pass (3 plans, 1 scene, 6 poses, 5 guided stops), build
clean, headless screenshots above with 0 console errors.
**Deploy: waiting on owner approval** (see dashboard).

## Addendum 4 — Smoothed point-cloud splat + A/B toggle (15 Dec, branch `splat-smoothed-2106`, NOT deployed)

Diagnosis (spec step 1, measured from the files): v1 = uniform scale
0.0050 m, opacity 0.922, median NN spacing 0.0120 m (scale/spacing 0.42 →
speckle gaps). The earlier invisible 267k re-encode had **all-zero scales**
(Spark's `.splat` decoder treats scale as a direct float; log-scale values
were clamped to 0) — bbox/axes/opacity were identical to v1.

Smoothed file (`...-v2-smoothed.spz`, 5.26 MB on Blob, v1 untouched):
SOR k=16 dropped 23,265 points (2.68%); footprint crop (traced plan bbox
inverse-mapped via the tour alignment, +0.15 m, Y −0.1–3.0) dropped 130,468;
1.5 cm voxel merge → 619,481 gaussians; per-splat scale
clamp(1.6×NN distance, 0.008–0.03 m), median 0.022 m; opacity 0.70.

Viewer: Raw/Smoothed toggle in the tour secondary controls and in the room
panel (link carries `?splat=`); default **Smoothed** (clearly better at
entrance/living/bedroom screenshots). Chip reads "Point-cloud scan
(smoothed|raw)"; PHOTOREAL reserved for trained captures. DPR caps
1.5 phone / 2 desktop, antialias on. #/data page documents both versions.

Verification (local preview): screenshots raw vs smoothed × entrance/living/
bedroom-A × 1440/390 in this folder (`cmp-*` shots copied as `raw-*`/
`smoothed-*`), 0 console errors both modes/viewports; phone rAF 60 fps
(headless display-capped, both modes — not a GPU benchmark); tests 21/21,
`validate:spatial` pass. Committed on branch `splat-smoothed-2106` only;
**deploy waiting on owner** (dashboard).
