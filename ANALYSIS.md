# Victory Village — suite/tour analysis (Dec 2026)

Elaborate status analysis behind three decisions taken this session:
**(1)** the drawing-pad integration in the suite was wrong and has been
removed/restored, **(2)** the 3D Tour is a separate site (not merged into
the suite) with the suite API kept as a bridge, **(3)** the walkthrough is a
plan-based *demo* until real captures exist. Evidence is from live checks,
build outputs and a mobile-viewport browser test, not impressions.

## 1. What was actually wrong in the suite

### 1.1 The “drawing pad” became the front door
- Default home surface was the board **Canvas** (`localStorage vv-home`,
  default `'canvas'` in `src/App.tsx`), statically imported into the main
  bundle; the **tldraw Draw** layer was a switchable home surface (lazy
  chunk ≈1.93 MB) beside it.
- Measured bundle (before): main `index` ≈1,113 KB, `DrawHome` ≈1,929 KB,
  `SplatStage` ≈3,532 KB (lazy), plus tour-tab data once added. On mobile
  that meant a heavy eager bundle, a canvas-first UI, and a second
  multi-MB chunk one tap away — the reported crashing/slowing.
- Intent mismatch: the pad was meant as a *style* (mind-map cards applied to
  the existing campus/spatial views), not a separate full drawing surface.
  The classic `VillagePad` already was that style; Canvas/Draw duplicated it
  worse.

### 1.2 “Doesn’t have splat” everywhere was arithmetic, not data
- `SPLAT_PACKS` in the suite registry is **empty** (`{}`) and there are **no
  splat files** under `public/splats/`. `GaussianLayer` rendered a section
  with a “No splat yet” badge on *every* room, plus disclaimer sentences in
  the pack/empty branches. With an empty registry that is 100% of rooms —
  the wall of complaints seen on the site.

### 1.3 The 3D Tour had been merged against the original plan
- The tour tab + plan data (48 KB generated TS) + checker component were
  wired into the suite client. The original intent was a **separate site
  with its own Vercel project**, linkable later. The merged tab also showed
  flat schematic shapes, which read as a poor substitute for the intended
  3D/splat experience.

## 2. What changed (verified live)

### Suite (`victory-village-suite.vercel.app`)
- Draw (tldraw) surface **removed** (chunk 404s now); classic **Pad is home
  again** (a previously saved `canvas` preference is still honoured, but
  nothing defaults to it). Board canvas is **opt-in and lazy** (≈91 KB
  chunk, opened from the Pad), with its Draw button removed.
- 3D Tour tab/component **removed from the suite client**. Kept server-side
  as the bridge: `api/tour3d` + `server/tour3d-store` + `src/lib/tour3d` +
  plan data for validation (not in the client bundle).
- `GaussianLayer` now renders **nothing** when a room has neither splat nor
  render pack; pack captions dropped the splat disclaimer; inspector line
  shortened. Viewer mounts only when a splat actually exists.
- **CORS added** to `/api/tour3d` (incl. OPTIONS preflight, `*` origin —
  reads are public, writes still need the edit key, no cookies) and
  `Access-Control-Allow-Origin: *` on `/api/state` reads, so the standalone
  tour site can use the bridge cross-origin.
- Bundle after: main ≈760 KB, no Draw chunk, CanvasApp lazy 91 KB,
  SplatStage still lazy (≈3.5 MB, loads only via PhotorealPanel when a splat
  exists — currently never). Live checks: 295 rooms intact, 5 Surf
  accessible fixes intact, `/api/tour3d` GET 200, POST without key 401.

### Tour site (`victory-village-3d-tour.vercel.app`, own Vercel project)
- Mobile-first standalone: building/floor picker, plan schematic *finder*,
  grouped fieldwork checklist synced via the bridge (edit key, device-only
  fallback with explicit messaging), derived “finished model” from suite
  records.
- **RoomVisual priority:** registered splat (Spark viewer) → dollhouse GLB
  (three orbit viewer) → poster render → honest empty state. Assets are
  served from the suite (static files already send `Access-Control-Allow-
  Origin: *`). Checklists/views lazy-load; phone DPR is capped at 1.
- **Film slot** reserved per item (HyperFrames/HeyGen walkthrough, later) —
  visibly a slot, never faked footage.
- Bridge contract documented in `BRIDGE.md`; endpoints centralised in
  `src/config.ts` (`VITE_SUITE_URL` overridable).

### Walkthrough demo (plan-based plate)
- First-person walk of each floor plate from the 2019 plans: room blocks at
  plan positions (`ftX/ftY`), sized by type, ghost walls, labels, corridor
  pads + path, guided stops (commons/stairs/elevators), tap-block-to-open.
  Controls: drag-look + WASD/Shift, touch joystick on coarse pointers.
- **Cleared caveats (this session, browser-tested):**
  - *Tap-vs-drag selection:* clicks with >6 px pointer travel are ignored
    (fiber `event.delta`), so look-drags no longer open rooms.
  - *Wall collision:* axis-separated AABB push-out (radius 1.4 ft) for all
    solid blocks; hallway pads remain walkable; plate bounds clamped.
  - *Spawn/stop viewpoints:* collision-free point search around anchors
    (16 directions × 4 distances, preferring plate-centre side) — spawn and
    fly-tos can no longer land inside geometry.
  - *Rotation bugs found by screenshot:* fly-to used `Object3D.lookAt`
    (+Z convention) so the camera arrived looking **away** from the stop;
    spawn yaw was off by π. Both fixed (camera-convention `Matrix4.lookAt`;
    `yaw = atan2(-dx, -dz)`).
  - Verified with Playwright + headless Chromium at 390×844 (touch):
    canvas mounts, walk toggle + stop fly-to work, no page errors
    (one favicon 404). Served bundle ~221 KB main; walkthrough chunk ~10 KB
    (+ shared fiber/three ~838 KB, lazy), splat chunk ~2.7 MB loads only if
    a splat exists (none today).

## 3. Data inventory — have vs missing

| Asset | Have | Missing / notes |
|---|---|---|
| Architect plans (Sail/Surf) | 181 units (Sail 66, Surf 115), 60 scan commons, 38 hallway sections, 11 staff, 71 plan-only, stairs/elevators; sheet ft positions/dims | Per-room footprint polygons, door swings, wall orientation — blocks are axis-aligned estimates by type |
| Room records (live `/api/state`) | 295 rooms (Sand 114 + Sail 66 + Surf 115), status, ceiling heights, sub-room dims | Tour site currently uses status only; sub-room dims could size blocks per-room |
| Render packs | Sail 65 packs, 55 with GLB dollhouses (+posters) | **Surf: 0 packs** (suite registry excludes Surf) — biggest visual gap after splats |
| Gaussian splats | Viewer + registry plumbing (suite `SplatStage`, Spark) | **0 splat files exist.** Registry empty by construction |
| Interior photos | Posters/dollhouse where packs exist | No floor-plan-interior photo set per type yet |
| Film | Reserved slots | No HyperFrames/HeyGen assets; needs splats/footage first |

## 4. Inputs needed, ranked by unlock-per-effort

1. **One Polycam splat sample per type** (4-bed, 2-bed, studio, one common
   room). Drop in suite `public/splats/<roomId>/`, regenerate registry, copy
   it here — viewer lights up with no code change. Proves the whole capture
   pipeline; everything else is repetition.
2. **Surf render packs** (existing renderer lane/process that made Sail’s
   65). Closes the “Surf shows empty states” gap in both sites.
3. **Per-room measurements → footprints/orientation/doors.** Screams “next
   demo iteration”: derive block W×D from live sub-room dims, rotate edge
   rooms, cut door gaps so rooms can be entered (today walls are solid).
4. **Interior photos per type** (optional polish): poster/texture swatches in
   the walk and detail panels.
5. **Film pass** (later): HyperFrames render over real splats (preferred —
   deterministic, no hallucinated interiors) or HeyGen-guided capture; needs
   (1) first. Never generate “walkthroughs” of uncaptured rooms and label
   them as such.

## 5. Risks / debt worth knowing

- **Checkout sprawl:** deployed suite source is the `.gemini/…` checkout on
  `main` (ahead of origin, with uncommitted tour/pad changes + unrelated
  2107 render edits kept out of deploys via `/tmp` staging). Other copies
  (`~/.t3/scratch/victory-village-suite` on `feat/gaussian-splat`,
  `vv-ux-fixes`) are stale by branch. Tour site lives in
  `~/.t3/scratch/victory-village-3d-tour/` — **not yet a git repo**.
  *Nothing new is committed*; a lost laptop/tmp wipe loses the tour site
  source (deployed build survives only as Vercel output).
- **Staging-deploy pattern** (git archive + overlay) is safe but manual;
  recommend committing the suite changes and giving the tour site a repo +
  its own `main` before more features pile on.
- **Unverified:** real-device GLB/splat tap-through (headless SwiftShader
  only); edit-key POST round-trip from the tour origin with the real key
  (auth path unit-tested 8/8 in the suite suite, CORS preflight verified by
  curl, browser POST not yet exercised); iOS Safari Spark/WebGL2 behaviour.
- **Demo honesty:** walkthrough blocks are schematic (type-sized, unrotated,
  solid). It is labelled as such in-UI; keep it that way until captures land.

## 6. Roadmap

- **P0 (you, 2 min):** open the tour site on your phone → Walkthrough demo →
  joystick walk + a Stop fly-to; confirm feel/scale. Report block-size lies.
- **P1:** per-room footprints from `/api/state` sub-room dims + plan rotation
  for edge stacks; door gaps on corridor-facing walls; enterable rooms.
- **P2:** first splat sample end-to-end (suite `public/splats/` → registry →
  both sites) + Surf pack batch.
- **P3:** film pass over splats (HyperFrames), MP4/WebM parked in suite
  `public/films/`, slots wired.
- **P4:** link decision — deep-link card from suite Pad to tour site (bridge
  already open), or cut bridge if tour site becomes independent.
- **P5 (ops):** commit suite changes; git-init tour site; small CI =
  `tsc && vite build` + tour3d unit tests.

## 7. Verification log (this session)

- Suite: `tsc && vite build` clean; bundle inspected (no Draw/“3D Tour”
  strings, Canvas lazy); live `/api/state` (295 rooms, ADA fixes), `/api/tour3d`
  GET 200 / POST-no-key 401 / OPTIONS 204 with CORS; Draw chunk 404.
- Tour: `tsc && vite build` clean; tour3d logic tests 8/8 (suite); live
  poster+GLB URLs 200; Playwright mobile tap-through (390×844, touch):
  walk mounts, stop fly-to lands framed on Vestibule 100, no page errors.
- Not yet: real-device check, keyed POST from tour origin in-browser.
