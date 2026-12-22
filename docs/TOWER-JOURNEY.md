# Tower journey — local implementation, 22 December 2026

The tour opens on a building explorer for Sand, Sail and Surf. The stage is a
three.js diorama of the selected building rather than a schematic drawing:
the native scroll area rides the camera up the floors with an exponential
follow, the current floor glows, and clicking a slab selects it. Floor buttons
provide direct keyboard and touch navigation. The room directory comes from
the canonical Suite roster (295 rooms); Sail Floor 5 remains explicitly
field-check-required. No interior capture is implied for a room without one.

Choose a room to ride into its actual GLB model in the same stage (orbit,
pinch zoom), open its registered captured walkthrough, or open its exact Suite
record. The existing Sail 2106 point-cloud capture is still the only
registered captured room; other rooms use the local dollhouse GLBs in the
canonical Suite's render packs.

## Finish studio (Sand 1101)

Sand 1101 is the first room with live finishes layered on its real GLB:

- The panel groups the model's named materials into walls, wood floor, bath
  floor, tile, counters, and doors/joinery. It writes only colour and
  roughness (matte 0.86, satin 0.46, gloss 0.12) onto those materials.
- Tile surfaces (the kitchen backsplash and shower walls) can switch between a
  subway and a hex pattern drawn as a repeating texture.
- Six light rigs (morning, noon, cloudy, sunset, dusk, night) move one key
  light, one fill light and the window-glass tint. The room backdrop stays dark
  so the stage overlay remains legible.
- Nothing here changes geometry, dimensions, the unit record, or any cloud
  state. Reset restores the default palette and rig.

## Explore a captured room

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
- `#/tower/sail/1/sail-2106` or `#/room/sail-2106` — room destination.
- `?explore=scroll#/tour/sail-2106` — captured viewer and exploration mode.
- Suite `?room=sail-2106#rooms` — the exact returning room selection.

Set `VITE_SUITE_URL` on the tour and `VITE_TOUR_URL` on the Suite to connect
local or staging environments. Production URLs remain the defaults. Neither
setting adds a write path. Existing local Vite API proxies forward GET only.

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

The live Suite API returned HTTP 402 on `/api/state` and `/api/tour3d` during
the initial browser pass. The local fallback remained usable. Subsequent
isolated UI checks used a read-only `{ "exists": false }` response fixture for
those two endpoints; real model files and the real hosted 2106 scan still
loaded. Cloud progress persistence was not verified. No production deployment,
cloud state overwrite, original-asset deletion, or external messages occurred.

## Cinematic media still needed

The tower concept is adapted from the MIT-licensed MotionSites Alpine Tower
Ride reference, installed as the local `walk-in` skill. This implementation
uses the project's existing React/Three.js stack and room assets. It does not
include the alpine reference's footage, branding, building or amenity claims.

For a photographic tower ride, collect approved Victory Village exterior,
entrance and public lobby views, plus short steady connecting clips (exterior
→ entrance, entrance → lobby). Add measured/rendered building and floor views
only when available. Room-to-room scrolling already uses the actual scan and
saved poses, so it does not require a new video. No generated architecture or
invented dimensions were introduced.
