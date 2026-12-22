// Copies each room's recorded bathroom size from the Suite's unit record into
// src/data/bathRecords.json. Read-only on the Suite; nothing is inferred: a room
// without a recorded bath size is left out.
//
//   <suite>/node_modules/.bin/tsx scripts/sync-bath-records.ts <suite-root>
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

interface SubRoom { id: string; label: string; lengthFt: number; lengthIn: number; widthFt: number; widthIn: number }
interface Room { id: string; subRooms?: SubRoom[] }

const suite = process.argv[2];
if (!suite) throw new Error('Usage: <suite>/node_modules/.bin/tsx scripts/sync-bath-records.ts <suite-root>');
const tourRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function main() {
  const { generateInitialRooms } = await import(pathToFileURL(resolve(suite, 'src/data/victoryVillageData.ts')).href);
  const records = new Map<string, { widthIn: number; depthIn: number; tapedIn: string | null; rooms: string[] }>();
  const skipped: string[] = [];
  for (const room of generateInitialRooms() as Room[]) {
    const bath = room.subRooms?.find((s) => /^bath/i.test(s.id));
    const widthIn = bath ? bath.lengthFt * 12 + bath.lengthIn : 0;
    const depthIn = bath ? bath.widthFt * 12 + bath.widthIn : 0;
    if (!bath || !(widthIn > 0) || !(depthIn > 0)) { skipped.push(room.id); continue; }
    // Most rooms carry a size taped in one representative unit; the label names it.
    const tapedIn = /verified\s+(\d{4})/i.exec(bath.label)?.[1] ?? null;
    const key = `${widthIn}x${depthIn}/${tapedIn}`;
    const record = records.get(key) ?? { widthIn, depthIn, tapedIn, rooms: [] };
    record.rooms.push(room.id);
    records.set(key, record);
  }
  const data = {
    source: 'Victory Village Suite unit record: src/data/victoryVillageData.ts, first bathroom of each room. tapedIn = the unit named in the record as measured; null = the record names none.',
    records: [...records.values()],
  };
  writeFileSync(resolve(tourRoot, 'src/data/bathRecords.json'), `${JSON.stringify(data)}\n`);
  for (const r of records.values()) console.log(`${r.widthIn} x ${r.depthIn} in, taped in ${r.tapedIn ?? '(not stated)'}: ${r.rooms.length} rooms`);
  console.log(`${skipped.length} rooms without a recorded bath size`);
}
void main();
