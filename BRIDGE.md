# Bridge to the suite (kept open, not merged)

This is a **separate Vercel site** (`victory-village-3d-tour`). It does not
merge into the Victory Village suite app. The suite keeps serving three
things this site links to — that is the whole bridge:

| Need | Suite endpoint | Used here for |
|---|---|---|
| Tour progress | `GET/POST /api/tour3d` (public read, edit-key write) | checklist ticks (`src/config.ts` → `TOUR_READ_API`, writes to `TOUR_API`) |
| Room records | `GET /api/state` | derived “finished model” check + future room metadata |
| 3D assets | static files under `/renders/…` (splats on R2/Vercel Blob) | GLB/poster URLs, from `ASSET_BASE`; splat URLs from `src/data/splats.json`, shown by `TourViewer` |

## What stayed in the suite (architecture, no UI)

- `api/tour3d.ts` + `server/tour3d-store.ts` — the progress API/store.
- `src/lib/tour3d.ts` + `src/data/tour3dPlan.ts` — server-side validation of
  item ids/check keys (kept out of the suite's client bundle; the 3D Tour tab
  and its component were removed from the suite).
- (Splat registry no longer lives in the suite: this site reads
  `src/data/splats.json` (plus optional scenes/hotspots in `src/data/tour.json`),
  with splats hosted on R2/Vercel Blob — see README.)

## How a splat lights up here

1. Export the capture as `.spz` and upload it to R2/Vercel Blob with a
   versioned name (never into git or `public/`; see README "Hosting splats").
2. Add the room to `src/data/splats.json` (and optionally a scene and hotspots to
   `src/data/tour.json`); run `npm test`.
3. Deploy this site. The room panel (`RoomVisual`) gains an "Open full-screen
   tour" link and the room's Spatial Studio stops gain "View in 3D"; both open
   the Spark splat in `TourViewer`. Without a splat, the panel shows the GLB
   model, then the poster, then an honest "Model coming" state. No placeholder
   imagery is ever presented as 3D.

## Film pass (later, reserved slots)

Each item panel has a dashed **walkthrough film** slot. Plan: render the
splat fly-through with HyperFrames (or capture with HeyGen) once real splats
exist, store the MP4/WebM in the suite's `public/`, and point the slot at it.
The slot is visible-but-honest until then.

## Cutting the bridge later

Set `VITE_ASSET_BASE` to another host for the room files ([docs/HOSTING.md](docs/HOSTING.md)),
or `VITE_SUITE_URL` to a mirror, or bundle assets into this site's `public/`
and replace `TOUR_API` with a local function mirroring
`createTour3dHandler`. Nothing else depends on the suite UI — the link can be
made (or removed) without restructuring either app.

## Splat walkthrough films (splat-walkthrough pipeline)

Films are rendered offline with the vendored skill in `vendor/splat-walkthrough`
(setup verdict on this Mac: ready, 1 warning — subtitle burn-in needs
`brew install ffmpeg-full`; no voiceover tools installed). Flow once a real
`.ply` exists: `tools/new_scan.py` project beside the scan → survey (scale from
plan/room measurements) → blocked walk → draft review → sound (footsteps from
the walk; voice optional) → masters. Publish each finished film to the suite at
`public/films/<building>-<itemId>.mp4` (e.g. `sail-2107.mp4`, `sail-sail-1-101.mp4`);
the tour site's film slot plays it automatically and shows the reserved-slot
message otherwise. No Victory `.ply` exists on this machine yet (Polycam
exports here are OBJ mesh zips) — export a Gaussian Splat `.ply` from Polycam
for one room per type to start the pipeline.
