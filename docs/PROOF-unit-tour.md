# PROOF: Victory Village unit tour vs measured reference behaviour (Phase 4)

Clean-room reconstruction proof for the Sail 2106 unit tour, built from
[docs/SPEC-realhorizons.md](SPEC-realhorizons.md) (which describes the reference viewer in our own
words, from evidence only). Nothing here copies their code, CSS, shaders, scan files, images, fonts,
logos or copy text. Ours is original code in our stack (Vite + React + react-three-fiber + Spark).

## How ours was measured (same harness family as the reference capture)

- Playwright 1.66, headed Google Chrome 159, desktop 1440x900 DPR 1 and mobile emulation 390x844
  DPR 3 (Safari UA, touch), exactly like Phase 1 runs 2-5 (`rh-capture/run2.mjs` to `run5.mjs`).
- Ours was served from the production build (`npm run build` output) on a local static server, so
  network latency is ~0 ms. That flatters first-frame numbers; it is disclosed wherever used.
  Theirs was measured live in production. Byte counts and code paths are unaffected by this.
- Screenshots: ours are committed in `docs/evidence/unit-tour/ours-*.png`. Theirs stay in the
  gitignored `docs/evidence/realhorizons/` (local evidence copies only, never committed).
- Flight timing: CDP screencast frame-diff (mean absolute grey delta per frame), same method as
  the reference measurements in SPEC section 4.3.
- FPS: rAF frame counts over 5 s in-page (measures page frames, not GPU render frames).

## Comparison table

| Metric | Reference (measured live) | Ours (this build) | Verdict |
|---|---|---|---|
| First splat pixels after `goto` | 5.10 s desktop, 4.83 s mobile (SPEC s7) | 2.56 s desktop from the viewer's own first-frame timer; 2.75 s on mobile measured from the Load-scan tap (our mobile gate, below) | Faster, but ours is localhost-served and our timer starts at viewer mount. Directional only. |
| Page load (FCP) | 2.63-2.77 s | 0.44 s local (TTFB 2 ms on localhost) | Not comparable over real network; bundled JSON (no RPC) removes their ~1.4 s Supabase stall structurally. |
| Scene payload | 16.52 MB single `.sog` (84% of 19.65 MB total), 163 requests | 7.08 MB `.spz` (867,232 splats, `splats.json`); 19 requests on the tour route | 57% lighter scan; ~8x fewer requests. |
| JS on route | ~1.61 MB transferred (125 script requests) | Build gzip: index 78 KB + fiber 225 KB + TourViewer chunk 963 KB = ~1.27 MB gzip; uncompressed content-length sum 4.04 MB locally | Slightly lighter transferred; still chunky because Spark ships in the tour chunk. |
| Total bytes (route) | ~19.65 MB desktop, >=18.61 MB mobile | ~11.2 MB (splat 7.08 + JS/CSS/fonts/images ~4.1 MB uncompressed) | ~43% lighter overall. |
| FPS desktop idle / drag | 60.08 / 60.07 | 60.2 / 60.1 | Parity (both vsync-capped). |
| FPS mobile emulation | 30.0 unthrottled, 29.1 at 4x CPU throttle (SPEC s7; suspect a cap) | 60.2 unthrottled, 60.1 at 4x CPU throttle | Ours uncapped in emulation on this GPU; real low-end phones will differ. Our DPR governor (step 0.25, <35 down / >55 up) targets 50+ fps. |
| Manual flight to a stop | ~2.1-2.2 s, symmetric ease-in-out, peak speed ~1.15 s (SPEC s4.3) | Measured motion 0.05-1.37 s (peak 0.74 s) for Entrance/Living -> Bedroom A via strip; matches their distance-scaled variant (700 ms + 120 ms/unit, clamp 900-1600 ms) | Faster by design (their own fast variant). |
| Autoplay flight formula | 2100 ms + 220 ms/unit, clamp 2100-5400 ms; 65% linear + 35% quartic ease; ~7.5 s stop-to-stop | Same formula (`src/lib/tourData.ts` `autoplayFlightMs`, `autoplayEase`), dwell 5 s, **off by default**; active card tracks the stop (theirs did not) | Parity on motion; quieter and consistent. |
| Camera FOV | 83 deg (tour data) | 70 deg (per-scan `startCamera.fov` in `splats.json`) | Different scan framing, kept per-scan. |
| Eye height | 2.15 (scene units) third-person / collision-based | 1.6 m first-person walk (`cameraHeight`), grid collision from the LiDAR slice | Deliberate (SPEC s8.5): first-person only, no avatar. |

## UI states, side by side

Reference screenshots are the local evidence copies in `docs/evidence/realhorizons/`
(gitignored); ours are committed under `docs/evidence/unit-tour/`.

| State | Reference (local evidence) | Ours (committed) |
|---|---|---|
| Loading | `out-desktop__02-loading-mid.png` (dark screen, wireframe cube, percent) | `ours-01-loading-1440.png`, `ours-m0-loading-390.png` (poster + progress, brand slate) |
| First frame / opening | `out-run2__10-first-frame-settled.png` (opening move settles ~9 s after goto) | `ours-02-ready-1440.png` (first frame timer 2561 ms local) |
| Stop selected + info card | `out-run2__12-hotspot-wallart-selected.png` (card top-right, title + description) | `ours-03b-card-open-1440.png`: "Bedroom A (west, double) - Room 3.34 x 5.10 m - provisional; Flooring wood-look - provisional; 2 x Twin XL bed frame - verified 38.5 x 84.5 x 46.5 in (0.978 x 2.146 x 1.181 m), white wood frame". Marker-tap opens the card directly (SPEC s8.7). |
| Next stop | `out-run3/shots/r3-04-after-next.png` | `ours-04-next-stop-1440.png`; flight measured above |
| Reset | `out-run3/shots/r3-10-after-reset.png` (returns to opening, third-person) | `ours-05-after-reset-1440.png` ("Reset to this stop" restores the stop pose) |
| Minimap expanded | `out-run2__15-floorplan-expanded.png` (~640x500 measured overlay) | `ours-06-minimap-expanded-1440.png` (vector plan, live cone, POI pins) |
| Scenes strip | `out-run2__10-first-frame-settled.png` (strip open by default) | Strip present with 6 stops (`data-stop` buttons, Prev/Next, "Stop n of 6"); toggle via Scenes button |
| Quality | `out-run2__18-quality-menu.png` (Auto toggle + smoother/sharper slider; labels Balanced -> Sharp -> Fast) | "Render quality" menu with Auto/Fast/Sharp; Auto runs our DPR governor (measured thresholds follow SPEC s7) |
| Fullscreen desktop | `out-run2__20-fullscreen.png` (engages, layout unchanged) | Engages via Fullscreen API in Chrome; `ours-02-ready-1440.png` shows the button present at 1440 (screenshot taken pre-toggle) |
| Mobile first frame | `out-run4/mobile/m2-first-frame.png` (no fullscreen button; kebab menu; joystick bottom-left) | `ours-m1-ready-390.png`: joystick present (`data-testid=tour-joystick`), buttons reachable at 390x844; fullscreen button shown where the API exists (present in Chrome emulation), CSS full-viewport fallback where it does not (iPhone Safari hides it - SPEC s8.6) |
| Mobile info card | `out-run4/mobile/m3-hotspot-tapped.png` (extra "i" button; card does not open) | `ours-m2-infocard-390.png`: bottom sheet opens in one step; shows Living room card (2.90 x 6.48 m provisional; couch 3-seat provisional 75 x 32 x 31 in; 2 x armchair ...) |

Mobile notes, honestly: our phones are **gated** behind a Load-scan tap (`tour-load-button`),
like a data-saver stance - first-frame 2745 ms is measured from that tap, not from `goto`. The
reference has no gate but takes 4.83 s to first pixels. The gate screenshot is
`ours-m0-loading-390.png`. In the mobile capture run the strip tap landed on the opening stop, so
`ours-m2-infocard-390.png` shows the Living room card; the Bedroom A card content above is from
the desktop run of the same build.

## What ours does that the brief asked for

- One continuous Sail 2106 scan (`.spz`, Vercel Blob `tour-scans/`) with saved stops: Entrance,
  Living room, Bedroom A, Bedroom B, Bath A, Bath B (`src/data/tour.json`, guided order, bounds,
  navigation grid, `view` limits pitch +-80 deg / fov 30-90 deg).
- Smooth distance-scaled flights (manual 900-1600 ms, autoplay 2100-5400 ms when enabled),
  ease-in-out cubic; stop strip with Previous/Next and "Stop n of 6".
- Info cards with real unit data from `src/data/unitDetails.json`: every value carries a source
  and a status (verified / provisional / unknown). Bed, sofa, mini-fridge, kitchenette counter and
  flooring are included with their true statuses - e.g. Twin XL beds are `verified`
  (38.5 x 84.5 x 46.5 in, catalog `furn-sailsurf-bed`); the kitchenette counter run and mini-fridge
  sizes are `provisional` model values, labelled as such in the card.
- **Counter and Wall art stay unplaced**: both are listed in `unitDetails.json` `unplaced[]` with
  status `unknown` ("Not labeled on sheet A02-01e and not identified in the 2106 scan. Listed, not
  placed.") and render in the card's unplaced line only - no marker, no position.
- Minimap with live view cone from the vector floor plan (`src/data/floorplans.studio.json`),
  POI pins that fly to stops, expand-to-modal with focus trap.
- "Reset to this stop" (or starting view when no stop is active), fullscreen on phone where the
  API exists with a CSS full-viewport fallback, loading timeout + retry + never-blank fallback
  (poster / GLB model), walk + orbit modes, mobile joystick, 390 px layout.

## Provenance: every new/changed file and its origin

Written fresh for this work (no reference code, CSS, shaders, copy, images, fonts or scan data):

| File | Origin |
|---|---|
| `docs/SPEC-realhorizons.md` | Written fresh from Phase 1 measurements (network logs, DOM, tour JSON read as data, frame-diff analysis). Describes their system in our words; no copied text. |
| `docs/PROOF-unit-tour.md` | This file. Written fresh. |
| `docs/evidence/unit-tour/ours-*.png` | Screenshots of **our** tour, captured with Playwright from our build. Safe to commit. |
| `src/data/unitDetails.json` | Compiled fresh from our own sources (Furniture Master Catalog CSV, tracker sheet, drawings CSV row 2106, 2106 furniture list, scan specs, floorplans). Every value sourced and statused. |
| `src/lib/unitDetails.ts`, `src/data/unitDetailsRegistry.ts` | Fresh validation/access code + tests. |
| `src/components/StopInfoCard.tsx` | Fresh card UI in Spatial Studio tokens (cream/slate/amber, IBM Plex Sans, pill controls). |
| `src/lib/dprGovernor.ts` | Fresh DPR governor; tuning constants are measured facts from SPEC s7, code is ours. |
| `src/lib/fullscreen.ts` | Fresh Fullscreen API wrapper (standard + webkit fallback, CSS-full caller). |
| `src/lib/tourData.ts` (additions) | Fresh schema extensions: `view` limits, per-stop `transitionMs`, `autoplay`, flight formulas. |
| `src/components/TourViewer.tsx` (rewrite of interactions) | Our viewer extended: strip/step/autoplay, card toggling, governor, fullscreen fallback. Original code built on our pre-existing viewer. |
| `src/components/VControls.tsx` (small diff) | Our orbit-controls wrapper; pitch-limit plumbing. |
| `src/data/tour.json` (additions) | Our tour data: `view` block, Bath B added to guided stops, `autoplay` off/5000 ms. |
| `tests/unitDetails.test.mjs`, `tests/tourMotion.test.mjs` | Fresh tests (validator drops unsourced values; flight formulas). |
| `.gitignore` (addition) | Ignores `docs/evidence/realhorizons/` (their screenshots, local-only). |
| `package.json` (test script only) | Adds the two new test files to `npm test`. No new dependencies. |

Open-source libraries used (pre-existing dependencies of this repo, under their upstream licenses;
none of their proprietary code): three.js (MIT), @react-three/fiber (MIT), @sparkjsdev/spark
(MIT), lucide-react (ISC), React (MIT). The reference viewer itself runs PlayCanvas Engine 2.24.3
(MIT) behind a proprietary app - we do not use PlayCanvas; our engine is Spark/R3F already in tree.

Reference screenshots under `docs/evidence/realhorizons/` are gitignored and are **not** in the
repo. The 26.6 KB tour JSON body captured in Phase 1 (`rh-capture/out-desktop/bodies/misc_100.txt`)
stays outside the repo entirely; the SPEC describes its schema in our own words.

## What we could not / did not replicate (and why)

- **Third-person avatar walk** (their "Leonard" GLB + idle/walk/jog animations, ~1.8 MB): deliberate
  omission (SPEC s8.5). Ours is first-person at 1.6 m; keys/drag move the camera directly.
- **AI-generated floor-plan raster** (~1 MB PNG, generated from a top-down scan render): deliberate.
  Ours is the traced vector plan (already in `floorplans.studio.json`); honest geometry, no invented
  furniture.
- **Supabase RPC tour delivery** (`get_public_project_for_viewer`): deliberate. Our tour data is
  bundled JSON, so there is no backend round trip in the critical path (their stall: ~1.4 s).
- **SOG streaming / sorted-splat LOD**: different format pipeline. Ours loads one 7.08 MB `.spz`
  wholly (Spark paged/LOD as configured in `SplatLayer`); 57% lighter than their file.
- **Their exact manual-flight easing function name, autoplay dwell constant, walk pitch limits,
  wall-collision response, mobile frame-cap constant**: UNKNOWN in the evidence (SPEC s8 unknowns);
  we use measured shapes/durations instead and say so.
- **Expanded floor-plan exact size, sidebar-open geometry, loader element styles**: not cleanly
  measurable from the capture (SPEC s8); matched approximately from screenshots where relevant.
- **Their hotspot-focus input lock** (wheel/drag ignored at a focused stop): deliberately not
  replicated - ours lets wheel/pinch adjust FOV 30-90 deg at a stop (SPEC s8.8).

## Verification

- `npm test`: 28/28 pass (includes `unitDetails.test.mjs`, `tourMotion.test.mjs`).
- `npm run build`: passes; spatial validation reports 3 plans, 1 scene, 6 saved poses, 6 guided stops.
- Screenshots above captured from that build at 1440x900 and 390x844.
- Nothing deployed. Production release waits on the owner's approval (earlier report).
