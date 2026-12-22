// Run with the Suite's existing tsx executable; no dependency installation needed.
// Imports local manifests only. Does not copy assets or read/write cloud state.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const suite = process.argv[2];
if (!suite) throw new Error('Usage: <suite>/node_modules/.bin/tsx scripts/sync-journey.ts <suite-root>');
const suiteRoot = resolve(suite);
const tourRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { generateInitialRooms } = await import(pathToFileURL(resolve(suiteRoot, 'src/data/victoryVillageData.ts')).href);
const { SAND_OWN_RENDER_PACKS } = await import(pathToFileURL(resolve(suiteRoot, 'src/data/sandOwnRenders.ts')).href);
const rooms = generateInitialRooms().map((room: { id: string; building: string; floor: number; roomNumber: string }) => ({
  id: room.id, building: room.building, floor: room.floor, roomNumber: room.roomNumber,
  requiresFieldCheck: room.building === 'sail' && room.floor === 5,
}));
const write = (path: string, data: unknown) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
write(resolve(tourRoot, 'src/data/journeyRooms.json'), { source: 'Victory Village Suite canonical roster: src/data/victoryVillageData.ts', rooms });
const packPath = resolve(tourRoot, 'src/data/renderPacks.json');
const packs = JSON.parse(readFileSync(packPath, 'utf8'));
let added = 0;
for (const [code, pack] of Object.entries(SAND_OWN_RENDER_PACKS) as [string, { dir: string; v: string; dollhouseFile: string; glbFile: string }][]) {
  if (packs[code] || !pack.glbFile || !existsSync(resolve(suiteRoot, `public${pack.dir}/${pack.glbFile}`)) || !existsSync(resolve(suiteRoot, `public${pack.dir}/${pack.dollhouseFile}`))) continue;
  packs[code] = { code, dir: pack.dir, v: pack.v, dollhouseFile: pack.dollhouseFile, glbFile: pack.glbFile, glbPath: `${pack.dir}/${pack.glbFile}` };
  added++;
}
write(packPath, packs);
const tour = JSON.parse(readFileSync(resolve(tourRoot, 'src/data/tour.json'), 'utf8'));
const splats = JSON.parse(readFileSync(resolve(tourRoot, 'src/data/splats.json'), 'utf8'));
const roomIds = [...new Set([
  ...tour.scenes.filter((scene: { kind?: string }) => scene.kind !== 'demo').map((scene: { id: string; roomKey?: string }) => scene.roomKey ?? scene.id),
  ...Object.keys(splats).filter((id) => splats[id]?.kind === 'capture'),
])].filter((id) => rooms.some((room: { id: string }) => room.id === id));
write(resolve(suiteRoot, 'src/data/tourDestinations.json'), { source: 'Victory Village 3D Tour: tour.json and splats.json', roomIds });
console.log(`Synced ${rooms.length} rooms, ${roomIds.length} captured destinations; added ${added} locally verified model/poster pairs.`);
