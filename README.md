# Victory Village 3D Tour

Interactive 3D tour site for SCAD Victory Village (Sand, Sail & Surf): floor-plan
maps, Gaussian splat captures, 3D apartment dollhouse models, and corridor
walkthroughs.

- **Data:** `src/data/tour3dPlan.ts` (architectural plan plates),
  `src/data/renderPacks.json` (room renders & GLB registry),
  `src/data/splats.json` (splat registry keyed by room id; validated by
  `src/lib/splatRegistry.ts`), `src/data/tour.json` (immersive tour scenes,
  hotspots, minimap alignment; `src/lib/tourData.ts`) and
  `src/data/floorplans.studio.json` (Spatial Studio plans and POIs;
  `src/lib/floorplans.ts`). All three are validated at load and in `npm test`.
- **Spatial Studio:** opened by link, not from the menu. `#/studio/<planId>/<poiId>` (e.g.
  `#/studio/sail-2107/living`) or `?poi=<poiId>` deep-links a stop.
  A light-themed vector floor plan with a guided stop-by-stop tour; each stop
  can open the 3D view (splat, else GLB, else the dollhouse image).
- **Full-screen tour:** `#/tour/<sceneId>` (e.g. `#/tour/sail-2106`) opens the
  viewer; the header **Tour** button and each room's "Open full-screen tour"
  link go there.
- **Mobile-first:** viewers lazy-load only when a room opens, with `dpr: 1`,
  reduced LOD scale on mobile/touch, on-demand rendering (`frameloop="demand"`),
  and a "Load photoreal (X MB)" tap gate on phones, splats over 30 MB, and
  Save-Data connections.

## Live on a phone (GitHub Pages)

The working public build is
[cornishlikeadam.github.io/victory-village-3d-tour](https://cornishlikeadam.github.io/victory-village-3d-tour/)
served from the `gh-pages` branch. The Vercel deployments answer HTTP 402
while that hosting account is disabled, so Pages is the path to use.

```sh
npm run build:pages
# then copy dist/ (without renders/) over a gh-pages checkout and push it;
# keep renders/, asset-manifest.json, .nojekyll, classic/ and glass/
```

Room posters and GLBs on `gh-pages` come from the canonical Suite with
`node scripts/collect-assets.mjs <suite-root> <out-folder>`. Without the Suite
API, progress on the published site is kept in the device's localStorage.

### Which branch is which address

| Address | What it is | Built from |
| --- | --- | --- |
| [`/`](https://cornishlikeadam.github.io/victory-village-3d-tour/) | The main site: white, black, frosted glass and pearl | `feat/glass-edition` |
| [`/classic/`](https://cornishlikeadam.github.io/victory-village-3d-tour/classic/) | The earlier dark version, kept as it was | `feat/surf-estimates` |
| `/glass/` | Forwards to the main site, so links already shared keep working | one small page |

Do not publish `feat/surf-estimates` to the root: merge it into `feat/glass-edition` and build that.
The versions share one origin, so answers saved on a device show in either one.

To rebuild the dark version, from a checkout of its branch:

```sh
VITE_SUITE_URL=https://cornishlikeadam.github.io/victory-village-3d-tour VITE_ASSET_BASE=/victory-village-3d-tour \
npx vite build --base /victory-village-3d-tour/classic/
# then copy dist/ without renders/ to classic/ in the gh-pages checkout
```

### Surf estimates

All 115 Surf rooms use layouts estimated from the architect plans, shared by plan type
(`public/renders/surf-estimates`). They carry `"estimate": true` in `renderPacks.json`, show in red
in the building, and do not count as finished. A room loses its red when its number is added to
`src/data/surfChecks.json`, or, on the reviewer's own device, when Room Check has it saved as a match.
The models are the eight measured masters in Room Check's `checker/blender/masters.py` (and their mirror images).
Rebuild the building file with `node --experimental-strip-types scripts/build-tower-models.mjs <suite-root> surf`.
Rebuilding Sand also needs `src/arrange/mend.ts`, which is not in this repository.

### Sail

All 66 Sail rooms use eight room models and three mirror images, in `public/renders/sail-studio`. The 11 rooms whose
walls were worked out from photos and the plan instead of a scan (2114, 2501 and 2507 to 2515) carry `"estimate": true`
and show in red until someone matches them, the same way as Surf. The older `sail-NNNN` folders stay for `/classic/`.
Rebuild the building file with `node --experimental-strip-types scripts/build-tower-models.mjs <suite-root> sail`.

### Entry password

The site opens on a password gate before the app bundle loads. It is a
browser-side check only: the repository and `gh-pages` are public, so anyone
who reads the source can get past it and room files can still be fetched
directly. It keeps out casual visitors, not anyone determined; use a host
with real authentication for private material.

The password itself is not stored in the repository: `index.html` compares a
salted SHA-256 digest. An unlock lasts for the browser tab's session
(reloading keeps it; a new tab or a closed tab asks again). Spaces in the
typed password are ignored. To change the password, replace `ENTRY_HASH` in
`index.html` with the digest printed below, bump the stored session value
(`'v1'` in the head check and `ENTRY_SESSION` in the gate script), rebuild and
publish `gh-pages`:

```sh
node -e "console.log(require('crypto').createHash('sha256').update('victory-village-entry:v1:' + process.argv[1]).digest('hex'))" 'new-password'
```

The gate is part of every build. To drive it in Chromium and refresh
`docs/evidence/entry-gate/`:

```sh
ENTRY_PASSWORD='…' TOUR_URL=http://localhost:3477/ \
DEEP_LINK_HASH='#/tower/sail/2/sail-2201' DEEP_LINK_EXPECT=2201 \
PLAYWRIGHT=/path/to/node_modules/playwright node scripts/verify-entry-gate.mjs
```

The deep link defaults to Sand 1101, whose room files are on `gh-pages` but
not in `public/`; the two overrides above use a room the checkout has. Against
the live URL, omit them.

## Tower explorer and room journeys

The default view is a cinematic tower explorer for Sand, Sail and Surf, built on
the canonical 295-room Suite roster. The stage is a real three.js diorama:
one finger or the mouse turns and tilts the building, two fingers pinch and slide
it, the wheel zooms, a floor button or a click on a floor goes there, and choosing a room swaps the stage for that room's actual GLB model with orbit
controls. Every room with a model also opens the
[Finish studio](src/finish-studio/README.md): live colours, matte/satin/gloss,
five tile shapes with grout, six times of day, virtual lamps, compare, and a
link that carries the choices. These are previews, not the rooms' real
finishes. Captured tours still
offer Guided, Scroll to explore, and Free explore modes. Suite room links return
to the exact room record.

See [Tower journey implementation and verification](docs/TOWER-JOURNEY.md) for
routes, local environment settings, registry sync, and remaining media needs.

## Common areas on foot, and the camera wall

"Walk the common areas" opens lobbies, elevator lobbies, study rooms, laundry,
courtyards, sidewalks and Sail's parking decks, joined to the halls:
`#/tower/surf/1/walk/surf-1-150`. Walk with WASD, the arrow keys or the thumb
stick, or tap the floor. Tap a door to see that room.

- Sail and Surf follow the architect sheets, furniture included
  (`src/data/commonPlan.ts`). Colours are ours and nothing is checked on site.
- Sand has no sheet. Its shared rooms and their furniture are guesses, and the
  panel says so.

Outside, the grounds sit in the real street grid (`src/tower/neighborhood.ts`,
data in `src/data/neighborhood.osm.json`): OpenStreetMap road centrelines,
rail line, neighbouring houses, stores and blocks, translated onto each
building's plan so the other halls stand in their real places. Sidewalks,
lane paint, tree rows and lawns dress the streets, and the 45th & Bull block
is a fenced development site at an early podium stage. The map geometry is
real; materials, facade detail and planting are an illustration of the
district, not a survey.

`#/cameras` is a **simulated** camera wall: one, four or nine pictures drawn
from the same 3D model, by building and area. No real camera is connected. The
people are made up — articulated figures with a walk cycle, varied clothing,
hair and height (`src/tower/people.ts`) — and apartments are drawn as closed
blocks, so no picture shows inside one. Turn, zoom, name and save angles, or hang your own camera from
the walk view. Choices stay on the device (`vv.cameras.v1`). The Directory pad
has the same pictures as a panel.

One renderer draws every picture (`src/cameras/engine.ts`), because browsers
allow only a few 3D views at once. It stops when paused, hidden or off screen.

**Following a made-up person.** Everybody in a picture has a tag (`Sail 1-05` is
the fifth walker on Sail floor 1). Double-tap the tag or the person, or press
Enter on it, and a small panel stays with them: it changes to whichever camera
sees them best, lists the cameras they passed, and says when they are between
cameras. "Add to Directory" keeps them on the incident wire (`vv-sim-follow-v1`
on the device). `src/cameras/sight.ts` checks the line of sight against the same
wall and furniture boxes the pictures are drawn from. This only works on the
simulation: there is no real camera feed and no real person in it.

## Progress and room tools

Open `#/progress` for a room-by-room night view, counts by building and floor,
and a replay based on the dates of the current model files. Ask a question such
as “4-bed rooms on floor 3 in Surf” to highlight the matches. Field checks
made here stay on this device. Share creates a snapshot link others can open.

`#/furniture` lists the furniture recorded in the models and the beds in the
directory. The Furniture panel also works inside the Directory Pad.
`#/cards` opens the printable room cards with QR links to the tour.

Open a modeled room for **Arrange** (select and drag furniture along the floor
or nudge with arrow keys, rotate in 45° steps, see wall and overlap feedback,
remember layouts per room on that device, and share `?arrange=` links), daylight
by date and Savannah time, furniture placement, photo comparison, and a tabletop
AR preview on supported phones.

**Move things by hand.** While Arrange is open, the buttons on the picture turn a
piece, undo, unlock everything, and start the camera. "Unlock everything" also
frees the kitchen and bathroom pieces, which `src/room-tools/arrange/itemise.ts`
separates from the room model in the browser. "Use my hand"
(`#/tower/<building>/<floor>/<room>?tool=hand`) puts the camera picture behind the
room: pinch to pick up, open to put down, turn the wrist to turn a piece, pinch
empty space to turn the room, two fingers up to scroll closer or further. Touch,
mouse and keys keep working. Hand tracking is MediaPipe, served from
`public/hands/` (`npm run sync:hands` copies it from the package). The camera
picture stays in the page; nothing is recorded or sent. Browsers allow the camera
only on https or localhost.

**Ask the wiki** (`#/ops/wiki?ask=…`) answers questions from every record on the
site: rooms, furniture, repairs, inspections, costs, projects, shifts, contacts,
stock, hours, messages, surveys, sheets, notes and the simulated cameras. Topics
can be joined with "and" or picked as buttons for a building, floor or room. It is
a set of rules in `src/wiki/` (`parse.ts` reads the question, `answer.ts` looks it
up, `facts.ts` collects the records), not a language model, so it needs no key and
sends nothing. Each answer names its source: site record, saved on this device,
sample data, simulated, or not recorded. Real resident names and door entries are
not on this site; while Operations holds sample data, asking who stays in a room
gives the made-up sample roster, marked as such, and a repairs answer has a button
that drafts a text (or an email, if the question says "draft an email") to the
sample residents of those rooms.
Compare shows a drawing and render when both are available. Add a finished-room
photo to compare on your device. Fit results and daylight use the model
geometry, so room estimates still need field measurements.

## Directory pad (`#/pad`)

"Directory" in the header opens a pad that holds up to nine live panels at once: the
tower or any other page in a browser box, every room by floor, a room card,
sizes drawn to scale, two rooms compared, work, rounds, a morning brief, floor
plans, beds and notes. Wired panels share one selection. "Pop out tower" opens
the same browser box over any other page. See `docs/DIRECTORY-PAD.md`.

**Incident wire** (`#/pad?tab=incident`) is a second view beside the pad: one open
repair joined to its room, the nearest simulated hall camera, the room's sample
residents with a ready draft, and whoever is on shift. Followed characters sit
below it. The pad itself is unchanged.

A room's resident card also has "Rooms above and below", which picks everybody in
the vertical stack (`src/tower/stack.ts`, matched by footprint) and outlines those
rooms in the tower. In Sand that rests on worked-out room positions, not a plan.
Nothing is sent from the site: the composer logs to Teamchat and opens your own
Mail or Messages app. "Text layout to roommates" does the same with the link to
the furniture layout on screen.

The room facts come from the Suite and are copied in, never edited here:

```bash
npm run sync:directory -- /path/to/victory-village-suite
```

## Run / build / test

```sh
npm install
npm run dev                      # http://localhost:3457
npm run dev:pair                 # Suite on :3476 and tour on :3477, linked
npm test
npm run build
npm run verify:mobile            # phone sizes; run build:pages first, set PLAYWRIGHT and CHROME if needed
npm run check:finish-coverage    # every room model's surfaces are recognised
```

The live sites are currently down at the account level. See
[Hosting](docs/HOSTING.md) for the cause, the owner's steps, and how to serve
room files from somewhere else. Licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Hosting splats (Cloudflare R2 or Vercel Blob)

Splat files never go in git or `public/`: `.gitignore` blocks `*.spz *.sog
*.ply *.splat *.ksplat *.rad`, and this must print nothing:

```sh
git ls-files | grep -Ei '\.(spz|sog|ply|splat|ksplat|rad)$'
```

Export each capture as `.spz` (about 10x smaller than `.ply`) or `.sog`, upload
it, and put the resulting `https://` URL in `src/data/splats.json`.

> **Pilot status (15 Dec 2026):** the only splat entry is `sail-2106`, a real
> capture — a Polycam LiDAR scan (7 Dec 2026) converted to `.spz` and hosted on
> Vercel Blob under `tour-scans/sail-2106/`, with `"kind": "capture"`. Demo
> splats were removed at the owner's request: rooms without a real capture
> (2107/2109/2111 and all others) show their actual GLB 3D model instead of a
> placeholder splat. Nothing loads from sparkjs.dev. Add a capture by adding
> one `splats.json` entry (see `docs/splat-hosting.md`). 2106 also carries
> `scanGlb`, the textured Polycam mesh used for its Walk-inside view.

### 1. Upload with versioned filenames

Name every upload `<building>-<room>-v<N>.<ext>` (e.g. `sail-2106-v1.spz`) and
never overwrite a name: re-captures get `-v2`. That lets every file be cached
as immutable forever.

- **Cloudflare R2** (Wrangler):
  ```sh
  npx wrangler r2 object put victory-village-splats/sail-2106-v1.spz \
    --file ./sail-2106-v1.spz \
    --content-type application/octet-stream \
    --cache-control "public, max-age=31536000, immutable" --remote
  ```
  Then serve the bucket from a custom domain or the `r2.dev` public URL.
- **Vercel Blob** (`put()` from `@vercel/blob`, run from a Node script with
  `BLOB_READ_WRITE_TOKEN` set):
  ```js
  import { put } from '@vercel/blob';
  import { readFile } from 'node:fs/promises';
  const { url } = await put('splats/sail-2106-v1.spz', await readFile('./sail-2106-v1.spz'), {
    access: 'public',
    addRandomSuffix: false,
    contentType: 'application/octet-stream',
    cacheControlMaxAge: 31536000, // Blob's default is one month; versioned names make a year safe
  });
  console.log(url);
  ```
  Blob public URLs already send `Access-Control-Allow-Origin: *` and support
  `Range`. Blob sets `max-age` from `cacheControlMaxAge` but does not add
  `immutable`. The versioned filename is what makes long caching safe.

### 2. Required headers (check with `curl -I`)

R2 bucket CORS policy (Settings, CORS policy):

```json
[
  {
    "AllowedOrigins": [
      "https://victory-village-3d-tour.vercel.app",
      "http://localhost:3457"
    ],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["Range", "Content-Type"],
    "ExposeHeaders": ["Content-Length", "Content-Range", "Accept-Ranges", "ETag"],
    "MaxAgeSeconds": 86400
  }
]
```

```sh
curl -sI -H 'Origin: https://victory-village-3d-tour.vercel.app' -H 'Range: bytes=0-99' \
  https://<your-host>/sail-2106-v1.spz
```

The response must include:

- `HTTP/2 206` (Range honored) and `Accept-Ranges: bytes`. `.rad` paged
  streaming needs Range. The loader's "X of Y MB" readout needs
  `Content-Length` exposed to the page.
- `Access-Control-Allow-Origin: https://victory-village-3d-tour.vercel.app`
  (or `*`).
- `Cache-Control: public, max-age=31536000, immutable` (R2). On Vercel Blob,
  expect `max-age=31536000` without `immutable`. That's fine with versioned
  names.

URL rules (enforced by `src/lib/splatUrl.ts`, tested in
`tests/splatUrl.test.mjs`): absolute `https://` URLs are used unchanged,
relative paths are prefixed with the suite origin, `http:` and other schemes
are rejected, and the extension must be `spz`, `sog`, `ply`, `ksplat`, `splat`
or `rad`.

### 3. Register the splat (edit `src/data/splats.json` only)

One entry per room, keyed by room id. This alone makes the room's
"Open full-screen tour" link and the Spatial Studio "View in 3D" open the splat:

```json
"sail-2112": {
  "url": "https://<your-host>/sail-2112-v1.spz",
  "format": "spz",
  "label": "Captured Dec 2026",
  "kind": "capture",
  "sizeMB": 18.4,
  "poster": "/renders/sail-2112/Sail_2112_Dollhouse_3D.jpg",
  "rotation": [0, 0, 0],
  "startCamera": { "position": [0, 1.6, 1.5], "target": [0, 1.6, 0], "fov": 65 }
}
```

- `format` must match the URL's extension.
- `rotation` is in degrees (X, Y, Z). Most phone captures need `[180, 0, 0]`.
  Viewers can also use **Flip upside-down**, which is remembered per scene in
  their browser. Fix the data once you know the right value.
- `sizeMB` drives the "Load photoreal (X MB)" gate: splats over 30 MB, phones
  and Save-Data connections wait for a tap.
- `label` shows under the title: in amber for `"kind": "demo"`, in grey for
  captures. A demo entry is rejected unless its `label` says it is not a
  capture of the room (e.g. "Demo, not a capture of this room").
- `poster` (a JPG) is the backdrop for the loader and the fallback image when
  photoreal can't load. If the room has an entry in `src/data/renderPacks.json`,
  that pack's dollhouse JPG is used instead, and the fallback also offers
  **Open 3D model** (the pack's GLB). With no poster and no pack, the fallback
  says "No preview image exists for this room yet". It is never blank.

Optionally add a scene to `src/data/tour.json` to give it a title, walk bounds
and hotspots (without one, the room gets a default scene titled "Room 2112"):

```json
{
  "id": "sail-2112",
  "roomKey": "sail-2112",
  "title": "Room 2112 – 4-bed apartment",
  "cameraHeight": 1.6,
  "bounds": { "min": [-3, 0, -4], "max": [3, 2.6, 4] }
}
```

- `cameraHeight` is the eye height in splat units (about 1.6 for a
  metric-scale capture). `bounds` is the box the walk camera can't leave.

### 4. Add hotspots (tour stops)

Each hotspot is a labeled 3D marker and a stop in the Next/Previous order and
the thumbnail strip, in array order:

```json
{
  "id": "hs-2112-kitchen",
  "sceneId": "sail-2112",
  "title": "2112 · Kitchen",
  "description": "Galley kitchen with full-size fridge.",
  "icon": "kitchen",
  "position": [1.2, 1.4, -0.5],
  "cameraPose": { "position": [0.4, 1.6, 0.8], "target": [1.2, 1.4, -0.5] },
  "thumbnail": "/renders/sail-2112/Sail_2112_Dollhouse_3D.jpg"
}
```

`icon` is one of `door bed sofa bath kitchen stairs info`. Use the same
coordinates as the splat (the units of `startCamera`). `position` is where the
marker floats, and `cameraPose` is where the camera flies to when the hotspot
is clicked.

### 5. Place the scene on the floor-plan minimap

Add `floorplan.alignments["sail-2112"] = { "scale": 0.03, "offsetX": …,
"offsetZ": …, "rotation": 0 }`. Plan coordinates are 0–1 across the plate;
the offsets are the room's position from `src/data/tour3dPlan.ts`. Set
`floorplan.imageUrl` to an `https://` (or `/path`) plan image to replace the
schematic.

Run `npm test`. The validators name the exact field and entry if anything is
wrong (e.g. `splats.json "sail-2112": "format" is "ply" but the url ends in
.spz`, or `tour.json hotspots[3] "hs-x": sceneId "sail-9999" is not a scene in
tour.json`). Bad entries are dropped at runtime and logged as `[splats] …`,
`[tour] …` or `[floorplans] …` instead of breaking the page.

### 6. Spatial Studio plans and stops (edit `src/data/floorplans.studio.json` only)

Each plan is drawn from data: `walls`, `rooms` (filled, labeled), `windows`,
optional `fixtures` (light outlines) and `pois`, all in the plan's `viewBox`
units (`scale` real units per plan unit). Say where it came from in `note`
(the pilot says "Schematic from plans, not surveyed"). A stop:

```json
{
  "id": "kitchen-counter", "order": 2, "type": "counter", "label": "Kitchen counter",
  "x": 500, "y": 124, "description": "Single-run kitchen on the back wall.",
  "thumbnail": null, "roomId": "kitchen",
  "view3d": { "sceneId": "sail-2107", "hotspotId": null,
              "cameraPose": { "position": [0.7, 0.35, 0.9], "target": [0, 0.2, 0] } }
}
```

`type` is one of `entrance counter art window bathroom amenity stair elevator
other`. Stops run in `order`. `roomId` (optional) is the room tinted when the
stop is selected; without it, the room under (x, y) is used. `view3d` is
optional: its `cameraPose` is in the splat's own coordinates; without one, the
named tour `hotspotId`'s pose or the scene's start camera is used. If the room
has no splat, GLB or dollhouse image, the stop shows "Model coming".

### Capture checklist (per room)

- Lights all on, blinds in one fixed position, and nothing changes during the
  capture: no people walking through, no doors opening or closing.
- Phone at chest height, slow continuous walk along one route (about 1 step
  per second), with overlapping passes at two heights in each room.
- Pause 2–3 s at every doorway and turn slowly so rooms connect cleanly.
- Avoid or cover mirrors and big glossy surfaces; don't point straight at
  windows with the sun in them.
- Note the room number and date, and record the capture video too (it's the
  backup for re-processing).
- Export `.spz` and upload it as `<building>-<room>-v1.spz`. Don't email it or
  put it in git.
