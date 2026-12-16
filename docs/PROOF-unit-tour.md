# PROOF: Victory Village unit tour vs measured reference behaviour (Phase 4)

Clean-room reconstruction proof for the Sail 2106 unit tour, built from
[docs/SPEC-realhorizons.md](SPEC-realhorizons.md) (which describes the reference viewer in our own
words, from evidence only). Nothing here copies their code, CSS, shaders, scan files, images, fonts,
logos or copy text. Ours is original code in our stack (Vite + React + react-three-fiber + Spark).

## How ours was measured

Original pass (screenshots below): Playwright 1.66, headed Google Chrome 159, desktop 1440x900
DPR 1 and mobile emulation 390x844 DPR 3, served from the local production build. Those
localhost first-frame numbers (2.56 s desktop) are superseded by the fair production runs.

Fair runs (16 Dec 2026, table above): both sites live on their production URLs, same machine and
network, fresh browser contexts (cold cache), 3 runs each, medians reported. Desktop 1440x900
unthrottled; phone 390x844 DPR 3 with CDP network throttling at 1.6 Mbps down / 150 ms RTT and
QUIC disabled (their assets ride HTTP/3, which otherwise bypasses throttling — verified: with
QUIC on, their mobile "ready" falsely fired at 10.5 s before the splat request even started).
First pixels: ours = in-page first-frame timer; theirs = screencast brightness jump from the
black loader (Phase 1 method). Bytes from response headers/bodies; flights by screencast
frame-diff; FPS = rAF page frames over 5 s idle. Discarded definitions (DOM ready-state polls
that false-fired, documented in `docs/HANDOFF.md`) are not used anywhere in the table.
The same numbers appear in the app at `#/data` ("Fair speed check").

## Comparison table

| Metric | Reference (measured live) | Ours (production, fair runs 2026-12-16) | Verdict |
|---|---|---|---|
| First splat pixels, desktop | 3.64 s median of 3 (screencast brightness jump; runs 3.24–3.64 s) | 3.04 s median in-page first-frame timer (ready wall 4.06 s) | Slightly faster |
| First splat pixels, phone 4G (1.6 Mbps) | 88.7 s median (loader black until the 16.5 MB `.sog` finishes; no progressive paint) | 37.3 s median to ready, incl. ~6.9 s to the Load-scan gate tap under throttle; whole 7.08 MB scan loads before first frame | 2.4× faster; dominated by scan size |
| Scene payload | 16.52 MB single `.sog`; totals 20.37 MB desktop / 19.33 MB mobile, 163/162 requests | 7.08 MB single `.spz` (867,232 splats); totals 7.35 MB both configs, 19/18 requests | ~64% lighter; ~9× fewer requests |
| JS on route | ~1.61 MB transferred (125 script requests) | Build gzip ~1.27 MB (index 78 KB + fiber 225 KB + TourViewer 963 KB) inside the 7.35 MB total above | Lighter transferred; Spark dominates our tour chunk |
| FPS (page rAF, 5 s idle) | 60.1 desktop / 60.1 phone in these runs (Phase 1 read 30 on mobile emulation under autoplay conditions) | 60.2 desktop / 60.2 phone | Parity at vsync; rAF counts page frames, not GPU frames |
| Manual flight to a stop | 2.05 s median both configs (screencast frame-diff motion span) | 1.38 s median desktop; ~1.3 s single-run phone profile | Faster by design (their own distance-scaled variant, 900–1600 ms) |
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
