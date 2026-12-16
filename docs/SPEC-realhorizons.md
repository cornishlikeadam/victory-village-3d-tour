# SPEC: Real Horizons tour viewer, observed (Phase 2)

Status: written 15 Dec 2026 from Phase 1 capture evidence only. This is a clean-room spec. It describes what the reference viewer does and the numbers it runs at, in our own words. It holds none of their code, CSS, shaders, copy text, scan data, images or fonts.

- Reference (observe only): `studio.realhorizons.ai/tours/6f82bd2e-…/view`, a single-room cafe tour with 4 hotspots.
- Target: Victory Village unit tour, Sail 2106 (real Polycam scan, `src/data/splats.json`, Vercel Blob `tour-scans/`).
- Evidence root (called `CAP/` below): `/private/var/folders/29/pj_znr_907z2d85q1gp8xft00000gn/T/opencode/rh-capture/`. Every path cited below is relative to `CAP/`.
- Copies of the cited screenshots are in `docs/evidence/realhorizons/`. That folder is gitignored (see `.gitignore` line 22), so the copies stay local. Their file names flatten the capture path: `out-run2/shots/12-….png` becomes `out-run2__12-….png`.
- `UNKNOWN` marks anything the evidence does not measure. Nothing in this spec is guessed. Anything inferred is marked `INFERRED`, with its reasoning.
- How the capture was taken: runs 2–5 used headed Google Chrome 159 through Playwright, with the desktop viewport at 1440x900 and DPR 1 (`run2.mjs`–`run5.mjs`, line `chromium.launch({ channel: 'chrome', headless: false })`). The mobile pass emulated a 390x844 phone at DPR 3 in the same headed browser (`run4.mjs`, mobile context). `explore.mjs` (out-desktop) ran headless. Frame timings come from CDP screencast frames. I analysed them with my own frame-diff scripts: mean absolute grey delta per frame at 90x56 or 180x112.

---

## 0. Corrections to the Phase 1 "known facts"

| Brief said | Evidence says |
|---|---|
| Tour data is in `next-data.json` | `out-desktop/next-data.json` is `null`. The site is a Vite SPA, not Next.js: requests are `assets/*.js` with `__vite__mapDeps` and a `rolldown-runtime` chunk (`out-desktop/network.json` idx 16; `out-run2/scripts/misc_107.js` header). The tour data comes from a Supabase RPC, `get_public_project_for_viewer` (`out-desktop/network.json` idx 99). Its body is `out-desktop/bodies/misc_100.txt`. |
| Camera params are in `fiber-cameras.json` | That file is empty (`cameras: []`) because the viewer is not R3F. It runs on the PlayCanvas engine (section 1). Camera numbers come from the tour JSON and the engine chunk instead. |
| Flight easing is roughly `cubic-bezier(0.32,0.72,…)` | `cubic-bezier(0.32, 0.72, 0, 1)` is their **CSS UI** transition (buttons, strip, sidebar; `out-run2/ui-styles-desktop.json`). It is not the camera curve. The camera flight is a symmetric ease-in-out of about 2.2 s (section 4.3). |
| Loader gone about 1.2 s after commit (mobile) | `out-run4/mobile/mobile-events.json` `loader-gone.rel=1218` counts from a timer started 0.7 s after commit, and it only means a `<canvas>` exists and `.anim-fade` is gone (`run4.mjs` loop). The first scene pixels appear **4.83 s after `goto`** on mobile and **5.10 s** on desktop (frame brightness, `out-run4/mobile/frames-load`, `out-run3/frames/load`). |
| Drag and WASD move the camera before any click | Confirmed. Pressing W also switches into a **third-person avatar** walk (`out-run5/shots/after-wasd.png` shows the avatar). Arrow keys move too (`out-run5/frames/wasd` holds the ArrowUp cast, because the second cast overwrote the W cast in `run5.mjs`). |

---

## 1. Architecture

| Layer | Identified as | Version | Evidence | License (upstream) |
|---|---|---|---|---|
| 3D engine | PlayCanvas Engine, with WebGL2 and WebGPU device paths | 2.24.3 (rev `2e89103`) | `out-run2/scripts/misc_110.js`: the canvas gets a `data-engine` attribute naming the engine and version string. `out-desktop/network.json` idx 108–125: `PlayCanvasSplatViewer`, `application`, `entity`, `webgpu-graphics-device`, `compute-radix-sort`, `gsplatMinContribution`, `xr-manager`, `sogWebpTextureLoader` | MIT |
| Splat format | PlayCanvas SOG (`format: "sogs"`), WebP-texture-packed Gaussians, version-aware decode (`SOG_VERSION`, `means_l/means_u`, `sh_centroids`) | UNKNOWN SOG version | `out-run2/scripts/misc_113.js`; `out-desktop/bodies/misc_100.txt` `splat3d.files[0].format` | Format and tooling are open source (PlayCanvas splat-transform, MIT). We use only our own scan. |
| UI | React | 19.3.1 | `out-run2/scripts/misc_19.js` version check | MIT |
| State | zustand (devtools middleware strings) | UNKNOWN | `out-run2/scripts/misc_19.js` | MIT |
| Icons | lucide | UNKNOWN | `out-run2/scripts/misc_21.js`; sidebar close icon class in `out-run2/scenes-sidebar.html` | ISC |
| Toasts | sonner | UNKNOWN | `out-run2/scripts/misc_20.js` | MIT |
| Dialog and menu primitives | chunk names `dialog`, `dropdown-menu`, `vendor-ui` (`out-desktop/network.json` idx 48, 67, 11) | UNKNOWN | Possibly Radix, **UNVERIFIED**: the string "radix" in these bundles belongs to `compute-radix-sort`, not Radix UI. | UNKNOWN |
| Backend | Supabase (`supabase-js`); RPCs `get_public_project_for_viewer`, `get_published_project_viewer_branding`; edge functions `tour-analytics`, `tour-visitor-reframe` | supabase-js 2.120.0 | `out-run2/scripts/misc_18.js`; `out-desktop/network.json` idx 97, 99, 154, 162 | MIT |
| Error reporting | Sentry browser SDK | 11.24.0 | `out-run2/scripts/misc_19.js`; `network.json` idx 95 | MIT |
| Analytics | Cloudflare Web Analytics beacon (js 2026.10.1); Cloudflare bot challenge script | 2026.10.1 | `out-run2/scripts/misc_9.js`; `network.json` idx 9, 10, 23, 92 | Proprietary service |
| Build | Vite with the Rolldown runtime, hashed `assets/` chunks | UNKNOWN | `network.json` idx 16; `__vite__mapDeps` | MIT |
| Mesh decoders | Draco and Basis Universal (KTX2) wasm, served from `/model-decoders/` | UNKNOWN | `network.json` idx 156–159; `out-run2/scripts/misc_159.js`, `misc_162.js` | Apache-2.0 (both) |
| Avatar assets | glTF files written by glTF-Transform v4.4.1: idle, walk and jog animations plus a KTX2 avatar mesh | n/a | `out-desktop/bodies/misc_152.txt`, `misc_154.txt` (glTF JSON header) | Tool: MIT. The assets are theirs: **do not use**. |
| Font | Plus Jakarta Sans Variable (woff2, 27,348 B) | n/a | `network.json` idx 98; `ui-styles-desktop.json` `font` | OFL-1.1. **Not used**: we keep IBM Plex Sans. |
| three.js | Mapped in an import map for an embed/custom-page feature only. Not requested on the tour route. | n/a | `out-run2/scripts/misc_81.js`; absent from `network.json` | MIT |

The page console showed 3x `MutationObserver.observe` TypeErrors and nothing else (`out-desktop/console.json`). `out-desktop/globals.json` holds nothing useful: 4 standard browser globals.

**What this means for our build:** we keep our own stack: React 18, @react-three/fiber 8, three 0.180 and @sparkjsdev/spark 2.4. We do not switch to PlayCanvas. What we take from them is the behaviour and the budgets.

---

## 2. Scene loading

### 2.1 One scene, one file
- The tour has **one** splat file and one continuous scene. `splat3d.files` has length 1 (`out-desktop/bodies/misc_100.txt`). The "Scenes" strip holds 4 *hotspots* inside that one scene, not 4 scenes.
- The file is `export.sog`: 16,524,805 bytes on the wire (`content-length`) and 16,742,433 bytes recorded in the data (`files[0].size`). The data names it `splat_60000.sog` (`misc_100.txt`; `out-run2/after-wallart.json` `infoCardText`).
- It arrives as **one fetch, not streamed in LOD chunks.** `lodSettings.isLodFormat=false`, and the data also holds `lodDistances [5,10,20,40,80,150,300]`, `lodBaseDistance 5`, `lodMultiplier 2`. The engine has code for a `lod-meta.json` streaming format that this tour does not use (`out-run2/scripts/misc_107.js`).
- The data lists collision voxels (0.15 m, 60,888 B) and a collision mesh (2,273,712 B). Neither was fetched in either session: `collision.source="primitives"`, so 13 inline blocker primitives are used instead (`out-desktop/network.json` and `out-run4/mobile/mobile-net.json` hold no `collision`/`voxel` URL).

### 2.2 Caching headers (`out-desktop/network.json`)
| Resource | `cache-control` | Notes |
|---|---|---|
| HTML document | `public, max-age=0, must-revalidate` | `cf-cache-status: DYNAMIC` |
| `assets/*.js/.css/.woff2` | `public, max-age=31536000, immutable` | Content-hashed names |
| `assets.realhorizons.ai` (sog, thumbnails, avatar, floorplan image) | `max-age=14400` (4 h) | `cf-cache-status: HIT`, `etag`, `accept-ranges: bytes`, CORS locked to the studio origin |
| Supabase RPC and functions | none, or `no-store` | |

### 2.3 Load order, desktop (`out-desktop/network.json` `timing.startTime` and `duration`, ms from navigation start; `out-run2/marks-desktop.json`)
1. Document, TTFB 370–524 ms (`perf-entries.json` `timing.ttfb=369.6`; `marks-desktop.json` `nav.ttfb=523.7`).
2. App shell JS at 377 ms (index, vendor-react, supabaseClient, sentry, vendor-ui, …).
3. Viewer route chunks at about 690–950 ms (`VirtualTourViewer`, `TourViewerRoute`, …).
4. **Supabase RPCs**, 841 → 2056/2207 ms: branding 1,215 ms, project 1,366 ms. This is the critical-path stall.
5. PlayCanvas viewer chunks, 2214–2416 ms.
6. Floor plan raster (1,034,909 B) and 4 hotspot thumbnails (21–28 KB each) at about 2241 ms.
7. `export.sog` from 2706 ms for 980 ms.
8. Avatar GLBs (1.84 MB total) from 3887 ms, then the Draco/Basis decoders.
9. `tour-visitor-reframe` at 4029 ms.
- Paint markers: first-paint 752–816 ms; FCP 2632–2768 ms (`perf-entries.json`, `marks-desktop.json`). The canvas is in the DOM at 2645 ms (`marks-desktop.json`).
- **First scene pixels: 5.10 s after `goto`.** A black-to-scene fade runs 5.10 → 5.25 s (about 150 ms). An opening camera move follows at 7.82–8.95 s, lasting 1.13 s (`out-run3/frames/load`, brightness steps; `out-run3/frame-analysis.json` `load.motion_segments`).
- Before the first frame there is a black screen with a small wireframe-cube loader and a percent readout (`out-desktop/shots/02-loading-mid.png`). The data sets `revealSettings.effect="magic"` (`misc_100.txt`).
- Total bytes, desktop: about 19.65 MB across 163 entries (`network.json`, content-length sum plus saved bodies). JS transfer is 1,613,833 B across 122 scripts and CSS is 102,266 B (`perf-entries.json`).

### 2.4 Mobile (`out-run4/mobile/mobile-net.json`)
- 162 responses, 18,614,055 B by content-length. Scripts report `content-length: 0` because they are compressed, so script bytes are under-counted there. The fetch share is 16,525,128 B (sog), XHR is 1,838,740 B (avatar) and images are 97,186 B.
- The mobile session loads the same single `export.sog` (at 2.75 s), so the scene gets no lighter on mobile. It also loads the same 1.44 MB avatar mesh.
- First scene pixels at 4.83 s after `goto`, with a fade of about 130 ms (`out-run4/mobile/frames-load`).

---

## 3. Tour schema

### 3.1 Their tour data, in our words (`out-desktop/bodies/misc_100.txt`)
One "project" record carries the tour metadata (name, status, views, publish timestamps, feature flags) and a `published_design` with three parts: `modules`, `tourConfig` (`modules: ["3d-splat"]`, `template: "custom"`) and `tourDetails` (theme colour, viewer template `horizon`, default render quality `retina`, language).

The `splat3d` module holds:
- **files[]**: the splat URL, format, size and optional collision assets.
- **splatTransform**: a scale (uniform 0.88), a position and a quaternion that place the raw scan in world space.
- **hotspots[]** (4): each has an id, title, description, icon key, type `info`, a world `position` for the marker, a `focus` pair (`position` for the camera and `target` for the look-at point), a thumbnail URL and marker styling (size 0.7, billboard icon, text box on). **The camera-to-target distance is 2.43 for all four** (computed from the `focus` vectors). They tour in array order.
- **openingView**: a character spot on the floor plus heading, one camera pose for first person and one for third person (fov 83 for both), and a "captured mode" of third-person.
- **sceneSettings**: fov 83; `cameraHeight` 2.15 (scene units above `collision.baseFloor.y` = -1.848; checked: the first-person camera y is 0.302 = -1.848 + 2.15); zoom 0.5–50 with both limits switched off; collision controls on; character occlusion on; `splatType: "interior"`; adaptive label limit 20.
- **viewerSettings** (orbit): polar angle 5°–80°, distance 0.5–100, damping on with factor 0.05, auto-rotate off.
- **collision**: a base floor y, 13 polygon "blocker" walls (for example 2 x 2.4 x 0.2) and a section plane.
- **presentationMode**: `third-person`; `allowThirdPerson: true`.
- **colorAdjustments**: all neutral.

The `floorplans` module holds 2 plans. The active plan is a **raster image produced by an AI image model** from a clipped top-down orthographic render: `sourcePayload.source="ai-top-view"`, ortho camera fov 44.15, `orthoHeight` 6.49, world `bounds` X -8.50..7.73 and Z -7.33..5.66. One alignment record per scene (`scale 1, offset 0, rotation 0`). Labels are placed in world X/Z. Units are metric. A hand-drawn "manual" plan with 11 elements also exists.

Other modules (`maps`, `panorama`, `mediaGallery`, `ai`) are present but empty or disabled.

### 3.2 Our schema: what we already have, and how their concepts map onto it
We keep our three files. **Changes are additive and optional, so no existing field changes meaning.**

| Their concept | Ours today | File | Action |
|---|---|---|---|
| splat file, format, size | `url`, `format: "spz"`, `sizeMB: 7.08`, `splatCount`, `capturedOn`, `lastVerified` | `src/data/splats.json` (`sail-2106`) | Keep. |
| splatTransform | `rotation` [0,0,0] | `splats.json` | Keep. Add an optional `scale` only if a real alignment needs it. |
| openingView camera | `startCamera {position, target, fov: 70}` | `splats.json` | Keep. Their fov is 83, but our 70 stays until a test on the 2106 scan shows otherwise. |
| sceneSettings.cameraHeight | `cameraHeight: 1.6` | `src/data/tour.json` `scenes[0]` | Keep 1.6 m (real eye height). Their 2.15 is a third-person rig value. |
| collision blockers and bounds | `bounds {min,max}` + `navigation` occupancy grid (0.2 m cells) | `tour.json` | Keep. Our grid is finer-grained than their primitives. |
| hotspots[].position | `hotspots[].position` | `tour.json` | Same meaning. |
| hotspots[].focus.{position,target} | `hotspots[].cameraPose.{position,target}` | `tour.json` | Same meaning. |
| hotspot icon / title / description / thumbnail | `icon` (our enum), `title`, `description`, optional `thumbnail` | `tour.json` | Keep. A thumbnail must be our own render (`/renders/…`) or absent. |
| hotspot array order = autoplay order | `guidedStops[]` (5 of 6 hotspots) | `tour.json` | Keep. `guidedStops` is the autoplay order. |
| viewerSettings polar / zoom limits | none | — | **Add** optional `scenes[].view {pitchMinDeg, pitchMaxDeg, fovMinDeg, fovMaxDeg}`. Defaults are in section 4. |
| per-hotspot transition length | none (code const `FLIGHT_MS = 1050`) | `src/components/TourViewer.tsx:29` | **Add** optional `hotspots[].transitionMs`. Default comes from the distance formula in 4.3. |
| autoplay timing | none | — | **Add** optional top-level `autoplay {enabled: false, dwellMs}`. **Off by default** (HUD-quiet). |
| floor plan image + alignment | `floorplan.alignments["sail-2106"] {scale, scaleY, offsetX, offsetZ, rotation}`, `imageUrl: null` | `tour.json` | Keep. Our plan is **vector** and comes from `floorplans.studio.json` (traced from the LiDAR slice), not an AI raster. |
| floor plan labels / rooms | `plans[].rooms`, `walls`, POIs (null x/y = listed, not drawn) | `src/data/floorplans.studio.json` | Keep. |
| unplaced items | "Counter / Wall Art" are POIs with no coordinates; `unitDetails.json` `unplaced[]` | `floorplans.studio.json`, `src/data/unitDetails.json` | **Stay unplaced.** They get no `position` and no `cameraPose`, and are never added to `hotspots` or `guidedStops`. (Their tour has a "Wall Art" stop. That is unrelated and does not change this.) |

[REAL-DATA] rule for the new fields: `view.*` and `autoplay.*` are UI parameters, not facts about the unit, so defaults are allowed. No new field may carry a measurement of the unit unless that measurement has a source.

---

## 4. Camera system

### 4.1 Projection
- Tour fov **83°** (sceneSettings, openingView). The camera created at startup has fov 85°, near 0.1 and far 1000. A clip-plane adjuster raises the near plane to at least far/2048 (`out-run2/scripts/misc_107.js`). That the tour's fov 83 overrides the startup 85 is `INFERRED` (the tour data wins; the exact override point is UNKNOWN).
- Floor plan capture camera: orthographic top-down, fov 44.15 (`misc_100.txt` `referenceImage.camera`).

### 4.2 Modes
| Mode | What it does | Evidence |
|---|---|---|
| Orbit / hotspot focus (default after load) | The camera sits at the hotspot `focus.position` and looks at `focus.target`. While a hotspot is focused, **wheel zoom and vertical drag gave no visible change**: zoom diff profile all 0.0 over 10.3 s, and the shots are identical. | `out-run3/frame-analysis.json` `zoom.motion_segments: []`; `out-run3/shots/r3-04-after-next.png` vs `r3-05-zoomed-in.png`, `r3-08-pitch-down.png` |
| Free look before any click | A horizontal drag of 560 px turned or moved the camera a lot; the frame ended in a blurry close-up. The camera damps out about 0.15–0.2 s after mouse-up (diff 3.3 → 0.13). | `out-run5/frames/drag` (my diff sequence); `out-run5/shots/after-drag.png` |
| Third-person walk (W, arrows, or "Return to walk mode") | An avatar appears and the camera follows behind and above it. Holding a key ramps speed up gradually: per-frame diff 0.84 → 2.8 over 2 s with no clear plateau. Release decays in about 0.35 s (2.78 → 0.1). The quality label changes to "Fast" in this mode. | `out-run5/frames/wasd` (ArrowUp); `out-run4/frame-analysis.json` `walk-wasd`; `out-run3/walk-buttons.json`; `out-run3/shots/r3-09-walk-mode.png`, `out-run4/shots/r4-02-after-walk-wasd.png` |
| Reset to starting view | Returns to the opening view, which is third person (avatar visible). | `out-run3/shots/r3-10-after-reset.png`; `misc_100.txt` `openingView.capturedMode` |
| Mobile | A virtual joystick sits bottom-left. Component defaults in their bundle: 100 px pad, 40 px stick, 24 px sprint band. | `out-run4/mobile/m2-first-frame.png`; `misc_107.js` |

### 4.3 Flights (hotspot to hotspot)
- **Measured, "Next hotspot" click** (`out-run3/frames/flight`, my diff sequence from the click event at 1797378861.451): motion starts at about 0.07 s, speed peaks at about 1.15–1.20 s, and the frame diff falls below 0.02 at about 2.2 s. **Duration ≈ 2.1–2.2 s.** The speed profile is a symmetric ease-in-out: 10 bins `[3, 11, 67, 241, 538, 896, 808, 401, 160, 48]`.
- **Measured, marker click while already nearby** (`out-run4/frames/flight-marker`): UI changes in the first 0.35 s, then a short camera move from about 0.62 to about 2.25 s with its peak at about 1.3 s (`out-run4/frame-analysis.json` holds the diff samples).
- Bundle constants, which match the measurement (`out-run2/scripts/misc_107.js`, described here and not copied):
  - The default manual transition is **2200 ms**.
  - A distance-scaled variant uses **700 ms + 120 ms per unit of distance, clamped to 900–1600 ms**.
  - Autoplay transitions use **2100 ms + 220 ms per unit, clamped to 2100–5400 ms**. An alternate (UNKNOWN trigger) uses **1400 + 220 ms per unit, clamped to 1400–4200 ms**.
  - Autoplay easing is **65 % linear blended with 35 % quartic ease-in-out**. The manual easing function lives in another chunk and is UNKNOWN by name. Its measured shape is symmetric ease-in-out.
- Rest pose: camera at `focus.position`, 2.43 units from `focus.target` (all 4 hotspots).

### 4.4 Limits and bounds
- Orbit polar angle 5°–80°; orbit distance 0.5–100; damping factor 0.05 (`misc_100.txt` `viewerSettings`). Zoom 0.5–50, both limits switched off (`sceneSettings`).
- Walk height `cameraHeight` 2.15 above the base floor (scene units). Their scene unit is metres according to the collision field names (`resolutionM`, `incrementM`). The splat itself is scaled 0.88. Whether 2.15 equals real metres for this scan is UNKNOWN.
- Bounds: 13 polygon blockers on the base floor, plus camera collision depth 1.5 (`sceneSettings.cameraCollisionDepth`). Behaviour at a wall was not exercised: UNKNOWN.
- Pitch limits in walk mode: UNKNOWN. The drag-look test was horizontal only (`run4.mjs` walk-look), and its frames show stepped updates every 4–5 frames (`out-run4/frame-analysis.json` `walk-look.first_motion_profile`). The cause is UNKNOWN.

---

## 5. UI states (desktop 1440x900, `out-run2/ui-styles-desktop.json` unless noted)

Shared motion tokens from their CSS (described, not copied):
- Controls: 140 ms, curve (0.32, 0.72, 0, 1).
- Strip: fade 240 ms; slide 420 ms, curve (0.22, 1, 0.36, 1).
- Control bar: fade and slide 520 ms, curve (0.22, 1, 0.36, 1).
- Sidebar: slide 420 ms, fade 240 ms.
- Stop cards: 240 ms.
- Hotspot markers: filter 160 ms.

| State | Layout and behaviour | Evidence |
|---|---|---|
| Loading | Black page with a small centred wireframe-cube loader and a percent readout. The loader selector was not found in the style probe (`loaderRoot: null`). | `out-desktop/shots/02-loading-mid.png` |
| First frame | Fade from black in about 150 ms, then the opening camera move (1.13 s). Header row 72 px tall (padding 16/24) with the title at 14 px / 600, left-aligned. Top-right quality and fullscreen buttons are 40x40, radius 12, 6 px apart, 16 px from the top, 24 px from the right. | `out-run3/frames/load`; `out-run2/shots/10-first-frame-settled.png` |
| Control bar | A pill centred at the bottom, 271x50, 20 px from the bottom, padding 6, gap 4. Contents: a white "Scenes" pill (97x36) followed by 36x36 icon buttons: floor plan, reset, walk mode, autoplay. Icons are 64 % white; the surface is dark translucent with blur. | `ui-styles-desktop.json` `controlBar*`, `scenesBtn`, `*Btn` |
| Stop strip (Scenes) | 650x104, centred, sitting 5 px above the control bar. Surface radius 18, padding 8, gap 8. **Cards are 152x86**, radius 12, with an 11 px / 600 label over a bottom scrim. The active card is lifted 2 px with a 2 px inset white ring. "Toggle Scenes" shows and hides the strip. | `ui-styles-desktop.json` `strip*`, `card*`; `out-run2/shots/10-first-frame-settled.png` |
| Hotspot marker | A 44x44 billboard icon plus a pill label (115x35, 11 px / 500, dark 70 % with blur) above it. | `ui-styles-desktop.json` `hotspotMarker`, `hotspotImg`; `out-run3/markers-before-flight.json` |
| Selected stop + info card | Clicking a marker, card or prev/next flies to the stop and opens a dark card at top right with title and description. A "Collapse hotspot" control appears. Prev/next arrow buttons sit mid-left and mid-right. | `out-run2/shots/12-hotspot-wallart-selected.png`; `out-run2/after-wallart.json`; `out-run4/after-marker-flight.json` |
| Right "About this scene" sidebar | 320x720 at top 84, glass radius 18. Closed by default (opacity 0, shifted 32 px). It shows the scene file name and "no description". It is not the stop list. | `out-run2/scenes-sidebar.html`; `ui-styles-desktop.json` `rightSidebar*` |
| Floor plan minimap | Card of 384x308 at the bottom right, 24 px from the right edge and 76 px from the bottom. Holds the plan raster, hotspot pins, a **blue view cone** at the camera, and expand and close buttons (36x36). | `ui-styles-desktop.json` `minimap*`; `out-run2/shots/10-first-frame-settled.png` |
| Floor plan expanded | A large centred overlay of about 640x500 at a 1440 viewport (measured from the screenshot). The scene stays visible around it. | `out-run2/shots/15-floorplan-expanded.png` |
| Floor plan hidden | The minimap goes; the button label flips to "Show floor plan". | `out-run2/shots/17-floorplan-hidden.png`; `out-run2/floorplan-buttons.json` |
| Autoplay | **On at load** (button reads "Pause hotspot autoplay"). Over 150 s with no input it cycled through the stops in data-array order. Flight starts were 7.0–8.4 s apart (mean ≈ 7.5 s) at 17.5, 24.5, 32.3, 39.5, 47.9, 55.5, 62.3 and 69.9 s. Each flight showed 1.6–3.5 s of visible motion, with a slow hover drift between flights. **The strip's active card did not update during autoplay** (it stayed "Service Counter" in all 252 samples), so autoplay and the strip disagree. Clicking a hotspot stops autoplay (button flips to "Start"). | `out-run4/frames/autoplay-long` (my segment scan); `derived__autoplay-long-montage.png`; `out-run4/autoplay-long.json`; `out-run3/autoplay-cycle.json`; `out-run2/autoplay-desktop.json` |
| Quality menu | A popover from the top-right button with an "Auto" toggle and a two-ended slider (smoother ↔ sharper). The trigger shows an "HD" badge. Labels seen: Balanced (2.26 s), Sharp (2.57 s, after the canvas appears), Fast (walk mode). | `out-run2/shots/18-quality-menu.png`; `out-run2/quality-menu.txt`; `out-run3/load-states.json`; `out-run3/walk-buttons.json` |
| Fullscreen (desktop) | The Fullscreen API engages at 1440x900, and the layout is unchanged. | `out-run2/fullscreen-state.json`; `out-run2/shots/20-fullscreen.png` |

---

## 6. Mobile (390x844, DPR 3; `out-run4/mobile/mobile-ui.json`)
- Top: the title is truncated, with a kebab "More tour options" button (40x40 at 338,8). **There is no Full screen button.** The locator timed out (`fullscreen-error.txt`), `document.fullscreenEnabled` was true, and the page was not fullscreen (`mobile-fullscreen.json`).
- Bottom control bar at y 776, h 48, holding 36x36 buttons: Scenes, floor plan, reset, walk, autoplay, and quality ("HD"). Quality moves into the bar on mobile.
- The strip (14,701, 363x79) with **116x65 cards** is hidden until Scenes is tapped. It scrolls horizontally, with a "Scroll thumbnails right" button (`m4-scenes.png`, `mobile-scenes.json`).
- The minimap is absent at load (`minimap: null`); the floor plan button reads "Show".
- Prev/next 40x40 buttons are vertically centred at 12 px and 338 px.
- A virtual joystick sits bottom-left (`m2-first-frame.png`).
- Tapping a hotspot marker kept the active stop and added a round info "i" button at the top right. The info card did not open by itself (`m3-hotspot-tapped.png`, `mobile-after-tap.json`).
- Loading: black screen (`m1-loading.png`). First pixels at 4.83 s (section 2.4).

---

## 7. Performance

| Metric | Value | Evidence |
|---|---|---|
| Desktop TTFB | 370–524 ms | `perf-entries.json`, `marks-desktop.json` |
| Desktop FCP | 2.63–2.77 s | same |
| Desktop first scene pixel | 5.10 s from goto | `out-run3/frames/load` |
| Mobile first scene pixel | 4.83 s from goto | `out-run4/mobile/frames-load` |
| Bytes, desktop | ≈ 19.65 MB, 163 requests; splat 16.52 MB (84 %) | `out-desktop/network.json` |
| Bytes, mobile | ≥ 18.61 MB, 162 responses (same splat, same avatar) | `mobile-net.json` |
| FPS, desktop idle / drag | 60.08 / 60.07 (rAF count over 5 s, headed Chrome) | `out-run2/fps-idle-desktop.json`, `fps-drag-desktop.json` |
| FPS, mobile emulation | 30.0 unthrottled, 29.1 with 4x CPU throttle | `mobile-fps-unthrottled.json`, `mobile-fps-cpu4x.json` |
| Screencast cadence in walk / autoplay | 33–49 fps | `out-run4/frame-analysis.json`; autoplay-long 31.6 |

Notes:
- **The mobile rate is the same with and without CPU throttling, which suggests a frame cap rather than CPU load.** This is `INFERRED`; no cap constant was found.
- rAF counts measure page frames, not GPU render frames.
- Adaptive quality, from the bundle (`misc_107.js`, parameters described, not copied):
  - An FPS-governed device-pixel-ratio scaler is on by default.
  - DPR range 0.75–2 in 0.25 steps; target 50 fps.
  - Steps down below about 35 fps and up above about 55 fps.
  - Samples 30–45 frames, re-evaluated every 900 ms, with a 1500 ms debounce.
  - Mobile thresholds are lower: decline 32 / incline 52.
  - Floor scale: 0.72 on Android, 0.78 on other mobile, 0.85 on desktop.
  - Four quality tiers with DPR ranges: about 0.5–1, 0.75–1.5, 1–2 and 1–2.5. On mobile the two lowest tiers have lower ceilings.
  - The engine caps its own pixel ratio at min(1, devicePixelRatio) until the app raises it (`misc_110.js`).

### Our budget (targets, not measurements)
- [MOBILE-LIGHT] Splat at most 8 MB on mobile. Sail 2106 is 7.08 MB (`splats.json` `sizeMB`), already 57 % lighter than theirs.
- No avatar, no extra GLBs and no decoder wasm on the tour route.
- First scene pixel ≤ 3.5 s from goto on the same cable/Wi-Fi class (they took 4.8–5.1 s). Start the splat fetch right after the HTML, in parallel with JS; we have no RPC in the critical path because the data is bundled JSON.
- JS on the route ≤ 600 KB transferred (they ship 1.61 MB).
- Frame rate: 60 fps on desktop. On mobile, hold ≥ 30 fps with a DPR governor of our own: start at min(devicePixelRatio, 1.5), step 0.25, range 0.75–2. Thresholds follow their observed ones (down < 35, up > 55) because those are tuning facts, not code. The render loop renders on demand when idle (we already invalidate on demand in R3F).

---

## 8. Gaps, and what we will do better

1. **Payload:** one 7 MB scan versus their 16.5 MB, plus no 1.8 MB avatar and no 1 MB AI floor plan raster. Our plan is vector (`floorplans.studio.json`).
2. **Critical path:** no backend round trip before the engine starts (they stall about 1.4 s on two Supabase RPCs).
3. **Honest data:** the floor plan is traced from the LiDAR slice, not generated by an image model. Unknown dimensions stay unknown (`unitDetails.json` statuses). Counter and Wall Art stay unplaced.
4. **Autoplay off by default** [HUD-QUIET]. When a visitor turns it on, the active stop card **must** track the current stop. Theirs does not (section 5).
5. **First-person only, at 1.6 m eye height.** No avatar mode, no W-key mode switch. Keys and drag move the first-person camera directly.
6. **Mobile fullscreen:** offer fullscreen where the API exists and hide the button where it does not (iOS Safari). Do not tuck it behind a kebab menu.
7. **Mobile tap on a marker** opens the stop's info card directly. Theirs adds an extra "i" step.
8. **Focused-stop input:** we let wheel and pinch adjust fov (30–90°, already in `TourViewer.tsx`) at a stop, instead of ignoring input.
9. **Our look:** IBM Plex Sans; Spatial Studio cream/slate/amber; pill controls; no blur-glass clone, no decorative gradients, no emoji. We copy their *spacing logic* (bottom-centred bar, strip above it, minimap bottom-right), not their surfaces.
10. Flight length: move from our fixed `FLIGHT_MS = 1050` to a distance-scaled duration of 900–1600 ms (`700 + 120·d`) with symmetric ease-in-out (our `easeInOutCubic` already fits). Use 2200 ms only for autoplay, if it is turned on.

### Unknowns (not measured)
- Manual-flight easing function by name (only its shape is measured).
- Autoplay dwell constant (only the 7.5 s mean flight-to-flight interval is measured).
- Pitch limits in walk mode; wall-collision response.
- The mode that triggers the alternate autoplay duration range.
- Whether their scene units equal real metres for this scan.
- Frame-cap constant on mobile.
- Exact expanded floor plan size (estimated from the screenshot only), sidebar open position, loader element styles.
- Radix UI use (unverified) and the versions of zustand, lucide and sonner.
- The real SOG version, and splat count beyond the file name hint (`splat_60000`).

## Doc vs code inconsistencies found in our repo (for the orchestrator)
- The brief says the Spatial Studio "cream/slate/amber" tokens are in `tailwind.config.js`. That file defines only `graphite` and `amber` (plus Plex fonts). The cream/slate tokens live as `--st-*` CSS variables in `src/index.css` (lines 118–137). Following the code, the builder should use `--st-*`.
- The brief says branch `unit-tour`. The working tree is on `splat-smoothed-2106`, with uncommitted changes to `.gitignore`, `package.json` and `src/data/splats.json`. This doc touched none of them.
- The brief says the `docs/evidence/realhorizons/` gitignore entry may be missing. It is already present (`.gitignore` line 22).
