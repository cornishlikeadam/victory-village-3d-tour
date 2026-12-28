# Finish studio

Restyle the surfaces of a room model in the browser: colour, gloss, tile shape,
grout, time of day and lamps. It works on any GLB whose materials have names.

It changes materials only. It never moves geometry, writes to the model file or
claims that a finish is the room's real one.

## Try it

From this repository:

```sh
npm run dev:pair
open http://localhost:3477/src/finish-studio/demo/index.html
```

The demo opens a made-up sample room. Open a `.glb` from your computer with the
file button, or pass an address: `demo/index.html?glb=https://…/room.glb` (the
server must allow cross-origin reads). The page lists which surfaces it found.
`demo/demo.tsx` is the smallest complete host, so it is also the code to copy.

## Use it in another site

Copy this folder. It needs `react` 18, `three` 0.180, `@react-three/fiber` 8 and
`lucide-react` (panel icons), and a bundler that imports JSON and CSS.

```tsx
import { Canvas } from '@react-three/fiber';
import { FinishModel, FinishPanel, FINISH_PROFILES, initialFinishState } from './finish-studio';

<Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 40 }}>
  <FinishModel key={gltf.scene.uuid} scene={gltf.scene} state={state} onReady={setInfo} />
</Canvas>
{info && <FinishPanel state={state} info={info} grouts={FINISH_PROFILES.grouts} roomLabel="Room"
  onChange={setState} onReset={() => setState(initialFinishState())} … />}
```

- Models are expected in metres with Y up. No texture coordinates are needed.
- Without React, use `prepareModel` and `createFinishStudio` from `studio.ts`
  with your own renderer. Call `step(dt)` each frame, and redraw the shadow map
  whenever it returns true.
- Colours are themed with the `--finish-*` CSS variables listed at the top of
  `finish-studio.css`.

## How surfaces are found

`profiles.json` holds all of it; the code has no room names in it. Each material
name is looked up in this order:

1. **Override** for this exact set of materials. The set is identified by a
   signature, a hash of the sorted names.
2. **Family**: a list of materials that identify a building's models.
3. **Heuristics**: words in the name (`Mat_Bath_Floor_Tile` → bath floor).

A wall, floor, counter or tile name that nothing can place is reported as
`unresolved`. It is never guessed.

To add a site, run the coverage script on its folder. If heuristics place
everything, there is nothing to do. Otherwise add a family:

```sh
npm run check:finish-coverage                    # the Suite's rooms
npm run check:finish-coverage -- /path/to/glbs   # any <room>/*_Clean.glb folders
```

It prints one line per room and exits 1 if anything is unresolved. After the
Suite's models change, add `--fixture src/finish-studio/tests/fixtures/glb-materials.json`
to refresh the names the tests use.

Other parts of the file:

- `tile` says whether a surface really is tile. `real` surfaces offer shapes
  directly. `preview` surfaces (fiberglass, acrylic, vinyl plank) keep their
  smooth finish until someone picks a shape, and the panel says it is a what-if.
- `baseColors` puts back colours that Blender's procedural materials lose on
  export. Every entry cites its source.

## Tile

Tile is drawn on a canvas at load time: colour, normal and roughness maps, with
grout set below the tile face and rougher than it. No image files are used. UVs
are projected from world positions in metres, so a 3 × 6 in tile is 3 × 6 in on
the model. The sizes are nominal preview sizes, not measurements of real tile.

Each surface holds at most one set of maps. Replaced maps are disposed.

## Lamps

**The Victory Village models contain no light fixtures**, so every lamp there is
a virtual point light. Its position is worked out from geometry that does exist:

| Lamp | Position |
|---|---|
| Vanity | just above and in front of each bathroom mirror |
| Shower | above each shower enclosure |
| Kitchen | above the counter that is away from the mirrors |

There are at most two of each, and a lamp with nothing to anchor to is not offered.

The panel says the lamps are virtual and their positions approximate. If a model
does contain a mesh named like a fixture (`Light_Vanity_1`), that mesh glows, the
light sits on it, and the lamp is reported as `source: "model"`.

To replace virtual lamps with real ones, add fixture meshes to the Blender build
scripts from measured positions, with those names. No code change is needed.

## Links

The state is stored after a `?` in the page's hash and holds only what changed:

```
#/any/route?light=sunset&lamps=vanity&view=bath&walls=b7c0ad.matte&tile=bcd2d8.gloss.hex.g-5d5a55
```

`fitFinishState` drops anything the opened room cannot show, so a link made for
one room is safe in another. Damaged values are ignored. Other room tools may
share the same query string alongside finish parameters (for example
`tool=wipe` and `arrange=`), and the finish decoder ignores keys it does not
own.

## Speed

- With `frameloop="demand"` an idle room draws nothing.
- The sun's shadow map is redrawn only while the light moves.
- Lamps stay in the scene at zero brightness, so toggling one compiles no shader.
- `reduceMotion` makes lights and camera jump instead of glide.

## Tests

```sh
npm test                                    # includes src/finish-studio/tests
PLAYWRIGHT=/path/to/node_modules/playwright node scripts/verify-finish-studio.mjs
```

See [NOTICE.md](NOTICE.md) for origins and licences.
