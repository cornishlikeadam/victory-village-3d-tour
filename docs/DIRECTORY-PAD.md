# Directory pad

`#/pad`, opened by "Directory" in the header. It follows the Suite's Pad (`src/canvas`,
`VillagePad.tsx` there) and uses the same board library, `@xyflow/react`.

- **Nine panels at most** (`MAX_PANELS` in `src/pad/state.ts`).
- **Wires share a selection.** Pick a room in any wired panel, the tower
  included, and the rest follow. Unwire a panel and it keeps its own room.
- **Requests are matched, not generated.** `src/pad/planner.ts` looks for room
  numbers, buildings, floors and topics and counts from the records. No AI model
  is connected, and the page says so. A count with a condition it cannot apply
  (“empty rooms”, “rooms with a balcony”) is refused, never answered with a total.
- **Browser boxes** are this site in a frame with `?embed=1`, which drops the
  header and footer. The page inside reports its address to the box
  (`src/pad/embed.ts`). Each tab gets its own frame. At most three stay live (two on phones); others pause.
- **Phones** show the same panels one at a time, with a dock to jump between them.
- **Cameras** is a panel with one or four simulated pictures. It follows the
  selected floor until a camera is picked.
- **Saved on the device**: the board (`vv3d-pad-v1`) and work items (the
  maintenance map's own list). Nothing is sent anywhere. Both pages change the
  list as saved, so they can be open together. Undo restores panels and wires, not
  older words or ticks.

## Where the facts come from

`npm run sync:directory -- <suite-root>` writes `src/data/directory.json` from
the Suite's `src/data/victoryVillageData.ts`. Occupancy, winter-stay lists,
inspection notes and resident details are left out because this site is public;
`tests/pad.test.mjs` fails if they appear.

Sizes are the record for a layout, not a tape measure in each room. Only 1102 has
its own. The panel says which one it is showing.
