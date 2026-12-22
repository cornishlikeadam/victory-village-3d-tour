# Notice

**Origin.** Written from scratch for the Victory Village tour. The idea of
swapping finishes live from a fixed camera came from watching a public video
clip by ty_kra_lab. No code, model, texture or image from that clip was
available or used.

**Inspiration only.** The MIT-licensed
[MotionSites walk-in skill](https://github.com/Motionsites-AI/walk-in-skill) was
known to the project. Nothing in this folder is copied or adapted from it. The
tower explorer elsewhere in the tour site is; see that repository's
`THIRD_PARTY_NOTICES.md`.

**No third-party code or assets are included in this folder.**

| Item | Source |
|---|---|
| Tile, grout and normal maps | Drawn in code by `tiles.ts` |
| Reflections | Generated at run time by three.js `RoomEnvironment` |
| Demo room | Built in code by `demo/sampleRoom.ts`; not a real room |
| Colours in `profiles.json` | Preview choices, except `baseColors`, which cite their sources |

**Dependencies**, installed separately and not included: three, react,
react-dom and @react-three/fiber (MIT), lucide-react (ISC). `demo/` also uses
three's meshopt decoder (MIT).

**What the result is not.** Colours and tile chosen here are previews, not the
room's real finishes. Tile sizes are nominal. Lamp positions are approximate
unless the model contains fixture meshes.
