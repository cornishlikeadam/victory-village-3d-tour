// The cameras a visitor has hung, turned or saved, kept on this device.
import { useSyncExternalStore } from 'react';
import type { JourneyBuilding } from '../lib/journey';
import { TOWER_MODELS } from '../tower/models';
import { buildLayout, type BuildingLayout } from '../tower/layout';
import type { PlacedCommon } from '../tower/commons';
import roster from '../data/journeyRooms.json';
import type { JourneyRoom } from '../lib/journey';
import { CAMERA_STORAGE, MAX_MINE, MAX_WALL, emptyCameras, hangHeight, listCameras, readCameras, startWall, tidyAngle, type Angle, type Camera, type CameraState } from './cameras';

const BUILDINGS: JourneyBuilding[] = ['surf', 'sail', 'sand'];
const layouts = new Map<JourneyBuilding, BuildingLayout>();
export function layoutOf(building: JourneyBuilding) {
  let layout = layouts.get(building);
  if (!layout) layouts.set(building, layout = buildLayout(building, roster.rooms as JourneyRoom[], TOWER_MODELS));
  return layout;
}
let built: Camera[] | null = null;
/** Every suggested camera, worked out once when first needed. */
export const suggested = () => (built ??= BUILDINGS.flatMap((b) => listCameras(layoutOf(b))));

const read = (): CameraState => { try {
  const kept = readCameras(JSON.parse(localStorage.getItem(CAMERA_STORAGE) || 'null'));
  // Cameras saved before the height was checked come down out of the floor above.
  return { ...kept, mine: kept.mine.map((c) => ({ ...c, y: Math.min(c.y, hangHeight(layoutOf(c.building), c.floor, c.x, c.z, c.outdoors)) })) };
} catch { return emptyCameras(); } };
let state = read();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let timer = 0;
const persist = () => { window.clearTimeout(timer); timer = 0; try { localStorage.setItem(CAMERA_STORAGE, JSON.stringify(state)); } catch { /* storage blocked: kept for this visit */ } };
const set = (next: CameraState) => { state = next; if (!timer) timer = window.setTimeout(persist, 250); emit(); };
window.addEventListener('pagehide', () => { if (timer) persist(); });
// The same site open in a pad box, or in another tab.
window.addEventListener('storage', (e) => { if (e.key === CAMERA_STORAGE || e.key === null) { state = read(); emit(); } });

export const cameraStore = {
  get: () => state,
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  all: () => [...state.mine, ...suggested()],
  find: (id: string) => state.mine.find((c) => c.id === id) ?? suggested().find((c) => c.id === id),
  /** How a camera is turned now: the visitor's angle, or the one it came with. */
  angle(c: Camera): Angle & { still?: true } { return state.angles[c.id] ?? c; },
  turn(id: string, angle: Angle, still?: boolean) { set({ ...state, angles: { ...state.angles, [id]: { ...tidyAngle(angle), ...(still ? { still: true as const } : {}) } } }); },
  straighten(id: string) { const angles = { ...state.angles }; delete angles[id]; set({ ...state, angles }); },
  saveAngle(c: Camera, name: string, { yaw, pitch, zoom }: Angle) {
    const n = 1 + Math.max(0, ...state.saved.map((s) => Number(s.id.split('-')[1]) || 0));
    set({ ...state, saved: [...state.saved, { id: `angle-${n}`, cameraId: c.id, name: name.trim().slice(0, 40) || `Angle ${state.saved.filter((s) => s.cameraId === c.id).length + 1}`, yaw, pitch, zoom }].slice(-200) });
  },
  dropAngle(id: string) { set({ ...state, saved: state.saved.filter((s) => s.id !== id) }); },
  hang({ building, floor, x, z, yaw, pitch, place }: { building: JourneyBuilding; floor: number; x: number; z: number; yaw: number; pitch: number; place?: PlacedCommon }): Camera | null {
    if (state.mine.length >= MAX_MINE) return null;
    const n = state.made + 1;
    const outdoors = Boolean(place?.outdoor && place.kind !== 'passage' && place.kind !== 'parking');
    const camera: Camera = {
      id: `my-${n}`, name: `${place?.title ?? `Floor ${floor} hall`}, my view`.slice(0, 40), building, floor, x, z, y: hangHeight(layoutOf(building), floor, x, z, outdoors), outdoors, mine: true, ...(place?.source === 'guess' ? { guess: true as const } : {}),
      area: !place ? 'halls' : place.kind === 'parking' || place.kind === 'drive' ? 'parking' : place.group === 'outside' ? 'outside' : place.group === 'lobby' ? 'lobbies' : 'rooms',
      // It hangs higher than the eye, so it looks down a little more.
      ...tidyAngle({ yaw, pitch: pitch + 0.14, zoom: 1 }), ...(place?.walkable ? { placeId: place.id } : {}),
    };
    set({ ...state, mine: [...state.mine, camera], made: n });
    persist();
    return camera;
  },
  rename(id: string, name: string) { set({ ...state, mine: state.mine.map((c) => (c.id === id ? { ...c, name: name.slice(0, 40) } : c)) }); },
  remove(id: string) {
    const angles = { ...state.angles };
    delete angles[id];
    set({ ...state, angles, mine: state.mine.filter((c) => c.id !== id), saved: state.saved.filter((s) => s.cameraId !== id), wall: state.wall?.filter((w) => w !== id) ?? null });
  },
  wall: () => (state.wall ?? startWall(suggested())).filter((id) => cameraStore.find(id)),
  /** False when all nine places are taken. */
  keepOnWall(id: string, on: boolean): boolean {
    const wall = cameraStore.wall().filter((w) => w !== id);
    if (on && wall.length >= MAX_WALL) return false;
    set({ ...state, wall: on ? [...wall, id] : wall });
    return true;
  },
};
export const useCameras = () => useSyncExternalStore(cameraStore.subscribe, cameraStore.get);
