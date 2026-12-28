# Tower journey — local implementation, 22 December 2026

The tour opens on a building explorer for Sand, Sail and Surf. The stage is a
three.js diorama of the selected building rather than a schematic drawing:
one finger or the mouse turns and tilts it, two fingers pinch and slide it, the
wheel zooms, and arrow keys, plus, minus and zero do the same (`src/tower/orbit.ts`).
Floor buttons or a click on a floor ride the camera there. The room directory comes from
the canonical Suite roster (295 rooms); Sail Floor 5 remains explicitly
field-check-required. No interior capture is implied for a room without one.

Choose a room to ride into its actual GLB model in the same stage (orbit,
pinch zoom), open its registered captured walkthrough, or open its exact Suite
record. The existing Sail 2106 point-cloud capture is still the only
registered captured room; other rooms use the local dollhouse GLBs in the
canonical Suite's render packs.

## Finish studio

Every room with a model opens with live finishes on its real GLB: 126 models are
covered, 125 of them registered here. How it works, and how to use it elsewhere,
is in [src/finish-studio/README.md](../src/finish-studio/README.md). In short:

- Surfaces are found by material name from `profiles.json`. Three material
  families cover all rooms: Sail (56), Sand 1101's (31) and other Sand (39).
- **Tile and not tile are kept apart.** Sail showers and bath floors, and the
  kitchen backsplash in seven Sand rooms, are tile. Fiberglass and acrylic
  showers and Sand's vinyl bath floors are not: they stay smooth until someone
  picks a tile shape, and the panel calls it a what-if.
- **Lamps are virtual.** No model has a light fixture. Lamps are placed from the
  mirrors, showers and kitchen counter, and the panel says so.
- **Sizes.** Tile repeats at real scale in metres. The recorded bath size (Sand
  1101: 7 ft 4 in × 5 ft 11.5 in) is shown with its source. Where the
  record does not say how a size was measured, the panel says so.
- Choices live in the page address. Reset clears them, Compare shows the model
  as built, and Copy link shares them. Nothing is saved to a server.
- Nothing here changes geometry, dimensions, the unit record or cloud state.

`scripts/sync-bath-records.ts` refreshes the recorded sizes from the Suite, and
`npm run check:finish-coverage` proves every model still resolves.

## Explore a captured room

- **Move things:** in a room, open Arrange (or a link with `?tool=arrange` or
  `?tool=hand`) to move furniture by touch, mouse, keys, buttons or a hand in front
  of the camera. See the README.
- **Guided:** use Next/Previous or Play/Pause to follow the saved tour stops.
- **Scroll to explore:** wheel or swipe on the canvas, or use the accessible
  slider. Camera positions follow paths through the scan occupancy grid;
  camera rotations interpolate between saved poses. Reversing input reverses
  the journey. Where a path cannot be verified, use individual stop views.
- **Free explore:** retain drag, walking keys, touch joystick and orbit view.

Reduced motion disables autoplay and continuous camera travel, including a
flight already running when the preference changes. Scroll selects discrete
stops. Panels retain their own scrolling; browser shortcuts are not intercepted.
The full-screen viewer keeps keyboard focus inside the dialog.

## Links and local configuration

- `#/tower/sail/3` — building and floor.
- `#/tower/sail/1/walk/sail-1-101` — on foot in a shared place; the address follows you.
- `#/tower/surf/4/walk/at/-25.4,17.92,-1.571` — on foot at one exact spot (x, z, heading). A camera's "Walk there" button uses it.
- `#/cameras/surf-1-court` — one simulated camera.
- `#/pad?tab=incident` — the incident wire, beside the Directory pad.
- `#/tower/sail/1/sail-2106` or `#/room/sail-2106` — room destination.
- `#/tower/sand/1/sand-1101?view=bath&shower=bcd2d8.gloss.hex` — a room with
  chosen finishes.
- `?explore=scroll#/tour/sail-2106` — captured viewer and exploration mode.
- Suite `?room=sail-2106#rooms` — the exact returning room selection.

Set `VITE_SUITE_URL` on the tour and `VITE_TOUR_URL` on the Suite to connect
local or staging environments; `npm run dev:pair` does both. Production URLs
remain the defaults. The local Vite proxies used for reading forward GET only.
Saving a progress tick posts straight to the Suite address in `VITE_SUITE_URL`
and needs the edit key, as before.

The changed Suite checkout is the canonical one identified by the engineering
kit: `/Users/kjcornish/.gemini/antigravity/scratch/victory-village-suite`.
The separate `.t3/scratch/victory-village-suite` checkout was left untouched.

## Synchronize local registries

From this tour repository, use the Suite's existing tsx executable:

```sh
<suite-root>/node_modules/.bin/tsx scripts/sync-journey.ts <suite-root>
```

This regenerates `journeyRooms.json`, adds locally present model/poster pairs
to `renderPacks.json` without replacing registered entries, and regenerates
the Suite's `tourDestinations.json` from the captured scenes/splats. It neither
copies room files nor changes cloud state. Run the builds and tests afterward.

## Verification

- Tour `npm test`: existing checks plus roster, all room routes, scroll bounds
  and direction, and 101 walkable-path samples per 2106 segment.
- Tour `npm run build`: spatial validation, TypeScript, Vite.
- Canonical Suite `npm run build`: TypeScript, Vite.
- Browser: desktop forward/reverse scrolling, mode switching, guided Play/Pause,
  Suite → tour → exact Suite room, floor navigation and Floor 5 warning,
  mobile 390/320px, reduced-motion behavior, focus containment, free-mode
  joystick, and loading the existing Sand 1101 model.
- Local screenshots are in ignored `output/playwright/`.
- Finish studio: `scripts/verify-finish-studio.mjs` drives Chromium at 1440×900
  and 390×844 and WebKit at 390×844. Results and screenshots are in
  [evidence/finish-studio](evidence/finish-studio/results.txt). Phone runs are
  emulated; a real iPhone has not been tested.

The live Suite API returned HTTP 402 on `/api/state` and `/api/tour3d` during
the initial browser pass. The local fallback remained usable. Subsequent
isolated UI checks used a read-only `{ "exists": false }` response fixture for
those two endpoints; real model files and the real hosted 2106 scan still
loaded. Cloud progress persistence was not verified. No production deployment,
cloud state overwrite, original-asset deletion, or external messages occurred.

## Cinematic media still needed

The tower concept is adapted from the MIT-licensed MotionSites Alpine Tower
Ride reference, installed as the local `walk-in` skill (licence in
[THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)). This implementation
uses the project's existing React/Three.js stack and room assets. It does not
include the alpine reference's footage, branding, building or amenity claims.

For a photographic tower ride, collect approved Victory Village exterior,
entrance and public lobby views, plus short steady connecting clips (exterior
→ entrance, entrance → lobby). None exists in the repository today, so for each
of Sand, Sail and Surf the full list is missing:

| Shot | Type |
|---|---|
| Building exterior | approved still |
| Entrance | approved still |
| Public lobby | approved still |
| Exterior → entrance | short steady clip |
| Entrance → lobby | short steady clip |

Rooms are missing media too:

- **Captures:** only Sail 2106 has one, from LiDAR points. Its sharper
  replacement needs the 10-minute recording in
  [SCAN-UPGRADE-CHECKLIST.md](SCAN-UPGRADE-CHECKLIST.md).
- **Models:** every Sand room has one; 44 of them are flipped copies of a scanned
  room, made by `scripts/add-sand-mirrors.py`. All 115 Surf rooms use estimates.
  11 rooms in Sail have none registered (2114, 2501, 2507–2515). A model for Sail 2501 exists in the
  Suite but is left out because its identity is still provisional.

Sand has no architect sheet. Its U comes from the map outline and aerial photo,
and its rooms are placed by door number, site-photo GPS and compass, and scanned
widths (`SAND_RUNS` in `src/tower/layout.ts`). Stairs, lifts and exact doors are unmeasured.

Add measured/rendered building and floor views only when available. Room-to-room scrolling already uses the actual scan and
saved poses, so it does not require a new video. No generated architecture or
invented dimensions were introduced.
