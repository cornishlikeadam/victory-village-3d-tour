// Collects every record the site holds into one place the wiki can look through.
import { useMemo } from 'react';
import directoryFile from '../data/directory.json';
import renderPacks from '../data/renderPacks.json';
import { sceneForRoom } from '../data/tourRegistry';
import { COUNT_ROOMS } from '../furniture/data';
import { readTasks } from '../lib/maintenance';
import type { JourneyBuilding } from '../lib/journey';
import { useRoomMarks } from '../lib/roomChecks';
import { useCheckedRooms } from '../lib/surfChecks';
import { cameraStore, layoutOf } from '../cameras/store';
import type { OpsState } from '../ops/types';
import { DIR, PAGES } from '../pad/data';
import { roomLights } from '../progress/progress';
import { getResidentRoster } from '../lib/residentStore';
import type { CameraFact, Facts } from './answer';
import { passesPerHour } from './passes';

const PACKS = renderPacks as Record<string, { v: string; glbFile?: string }>;
const FILES = Object.fromEntries(Object.entries(PACKS).flatMap(([number, pack]) => (pack.glbFile ? [[number, pack.glbFile]] : [])));
const HOMES = (directoryFile as unknown as { buildings: Record<JourneyBuilding, { address: string }> }).buildings;
const ADDRESSES = Object.fromEntries(Object.entries(HOMES).map(([id, b]) => [id, b.address])) as Record<JourneyBuilding, string>;
const WALKTHROUGHS = new Set(DIR.units.filter((u) => sceneForRoom(u.id)).map((u) => u.id));

function arranged(): string[] {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith('vv3d-arrange:') && (JSON.parse(localStorage.getItem(k) ?? 'null') as { layout?: string } | null)?.layout).map((k) => k.slice('vv3d-arrange:'.length));
  } catch { return []; }
}
const counted = new Map<string, number>();
/** Only worked out when a question needs it: following the walkers takes a moment. */
function cameras(): CameraFact[] {
  const wall = cameraStore.wall(), all = cameraStore.all();
  return [...wall.flatMap((id) => all.find((c) => c.id === id) ?? []), ...all.filter((c) => !wall.includes(c.id))].map((c) => {
    const yaw = cameraStore.angle(c).yaw, key = `${c.id} ${c.x} ${c.z} ${yaw}`;
    if (!counted.has(key)) counted.set(key, passesPerHour(layoutOf(c.building), { ...c, yaw }));
    return { id: c.id, name: c.name, building: c.building, floor: c.floor, onWall: wall.includes(c.id), perHour: counted.get(key)! };
  });
}
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };

/** Returns a reader, so a question sees what was saved a moment ago in another part of the site. */
export function useFacts(ops: OpsState): (withCameras?: boolean) => Facts {
  const marks = useRoomMarks(), checked = useCheckedRooms();
  return useMemo(() => {
    const lights = roomLights(DIR.units, PACKS, checked);
    return (withCameras = false) => ({
      today: today(), dir: DIR, addresses: ADDRESSES, lights, furniture: COUNT_ROOMS, files: FILES, repairs: readTasks(), marks, arranged: arranged(), walkthroughs: WALKTHROUGHS, ops, pages: PAGES,
      ...(ops.isSample ? { residents: getResidentRoster() } : {}),
      ...(withCameras ? { cameras: cameras() } : {}),
    });
  }, [ops, marks, checked]);
}
