// Copies the hall facts the directory pad shows from the Suite's unit record
// into src/data/directory.json, so the Suite stays the one place they are edited.
// Read-only on the Suite.
//
//   node scripts/sync-directory.mjs <suite-root>
//
// Left out on purpose: occupancy, winter-stay lists, inspection notes and
// anything about a resident. This site is public.
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const suite = process.argv[2];
if (!suite) { console.error('Usage: node scripts/sync-directory.mjs <suite-root>'); process.exit(2); }
const tour = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temp = mkdtempSync(join(tmpdir(), 'vv-directory-'));
const out = join(temp, 'data.mjs');
await build({ entryPoints: [resolve(suite, 'src/data/victoryVillageData.ts')], bundle: true, format: 'esm', outfile: out, logLevel: 'error' });
const { ARCHETYPE_CATALOG, BUILDINGS, MASTER_FURNITURE_CATALOG, generateInitialRooms } = await import(pathToFileURL(out).href);
rmSync(temp, { recursive: true });

const plain = (text) => text.replace(/\s*\([^()]*\)/g, '').replace(/\s*[—–-]\s*Verified.*$/i, '').replace(/\s{2,}/g, ' ').trim();
const spaces = (list) => list.map((s) => ({
  code: s.code, label: plain(s.label), lengthIn: s.lengthFt * 12 + s.lengthIn, widthIn: s.widthFt * 12 + s.widthIn,
})).filter((s) => s.lengthIn > 0 && s.widthIn > 0);

const layouts = {};
const rooms = {};
for (const room of generateInitialRooms()) {
  const type = ARCHETYPE_CATALOG[room.archetype];
  const own = spaces(room.subRooms);
  const shared = spaces(type.defaultSubRooms);
  // A room with its own recorded sizes gets its own layout entry.
  const key = JSON.stringify(own) === JSON.stringify(shared) ? room.archetype : `${room.archetype}:${room.roomNumber}`;
  layouts[key] ??= { building: room.building, beds: type.occupancyBeds, baths: type.bathrooms, spaces: own, measuredIn: room.fireMapVerified && key !== room.archetype ? room.roomNumber : null };
  rooms[room.id] = key;
}
const buildings = Object.fromEntries(Object.values(BUILDINGS).map((b) => [b.id, { name: b.name, address: b.address, floors: b.floors, style: plain(b.style), recordUnits: b.totalUnitsEstimate, recordBeds: b.totalBedsEstimate }]));
const furniture = MASTER_FURNITURE_CATALOG.filter((f) => f.includeInRender).map((f) => ({ id: f.id, scope: f.buildingScope, category: f.category, name: plain(f.name), widthIn: f.widthIn, depthIn: f.depthIn, heightIn: f.heightIn }));
writeFileSync(join(tour, 'src/data/directory.json'), `${JSON.stringify({ source: 'Victory Village Suite: src/data/victoryVillageData.ts, by scripts/sync-directory.mjs. Do not hand-edit.', buildings, layouts, rooms, furniture }, null, 1)}\n`);
for (const id of Object.keys(buildings)) {
  const mine = Object.entries(rooms).filter(([room]) => room.startsWith(id));
  const beds = mine.reduce((sum, [, key]) => sum + layouts[key].beds, 0);
  console.log(`${id}: ${mine.length} units (${buildings[id].recordUnits} on record), ${beds} beds (${buildings[id].recordBeds} on record)`);
}
