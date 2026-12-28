export type ExploreMode = 'guided' | 'scroll' | 'free';
export type JourneyBuilding = 'sand' | 'sail' | 'surf';
export interface JourneyRoom {
  id: string;
  building: JourneyBuilding;
  floor: number;
  roomNumber: string;
  requiresFieldCheck: boolean;
}
/**
 * building: the whole see-through building.  #/tower/sail
 * floor:    one floor opened up.             #/tower/sail/3
 * hall:     walking that floor's hall.       #/tower/sail/3/hall/sail-2307
 * room:     inside one room.                 #/tower/sail/3/sail-2307
 * walk:     on foot in the shared areas.     #/tower/sail/1/walk/sail-1-101
 *           from one exact spot:            #/tower/sail/1/walk/at/3.2,-4,1.57
 */
export type TowerView = 'building' | 'floor' | 'hall' | 'room' | 'walk';
export interface TowerRoute { building: JourneyBuilding; floor: number; view: TowerView; roomId?: string; placeId?: string; /** On foot: an exact spot, x, z and heading. */ at?: [number, number, number] }
export const BUILDING_NAMES: Record<JourneyBuilding, string> = { sand: 'Sand', sail: 'Sail', surf: 'Surf' };
export const exploreMode = (value: string | null): ExploreMode => value === 'scroll' || value === 'guided' ? value : 'free';
export const clampProgress = (n: number) => Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
export function journeySegment(progress: number, count: number) {
  const value = clampProgress(progress) * Math.max(0, count - 1);
  const from = Math.min(Math.floor(value), Math.max(0, count - 2));
  return { from, to: Math.min(from + 1, Math.max(0, count - 1)), t: value - from, nearest: Math.round(value) };
}
export function towerHash({ building, floor, view, roomId, placeId, at }: TowerRoute) {
  if (view === 'building') return `#/tower/${building}`;
  if (view === 'walk') return `#/tower/${building}/${floor}/walk${at ? `/at/${at.map((n) => Math.round(n * 100) / 100).join(',')}` : placeId ? `/${placeId}` : ''}`;
  if (view === 'hall') return `#/tower/${building}/${floor}/hall${roomId ? `/${roomId}` : ''}`;
  return `#/tower/${building}/${floor}${view === 'room' && roomId ? `/${roomId}` : ''}`;
}
/** Anything after "?" belongs to the open room (its furniture layout) and does not affect the route. */
export function readTowerRoute(fullHash: string, rooms: JourneyRoom[]): TowerRoute | null {
  const hash = fullHash.split('?')[0];
  const roomLink = /^#\/room\/([a-z]+-\d+)$/.exec(hash);
  if (roomLink) {
    const room = rooms.find((r) => r.id === roomLink[1]);
    return room ? { building: room.building, floor: room.floor, view: 'room', roomId: room.id } : null;
  }
  // The place itself is looked up by the page: an unknown one starts at the floor's first place.
  const walk = /^#\/tower\/(sand|sail|surf)\/(\d+)\/walk(?:\/at\/(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)|\/([a-z0-9-]+))?$/.exec(hash);
  if (walk) {
    const at = { building: walk[1] as JourneyBuilding, floor: Number(walk[2]) };
    if (!rooms.some((r) => r.building === at.building && r.floor === at.floor)) return null;
    const spot = walk.slice(3, 6).map(Number);
    if (walk[3] && spot.every(Number.isFinite)) return { ...at, view: 'walk', at: spot as [number, number, number] };
    return walk[6] ? { ...at, view: 'walk', placeId: walk[6] } : { ...at, view: 'walk' };
  }
  const match = /^#\/tower(?:\/(sand|sail|surf)(?:\/(\d+)(?:\/(hall))?(?:\/([a-z]+-\d+))?)?)?$/.exec(hash);
  if (!match) return null;
  const building = (match[1] ?? 'sail') as JourneyBuilding;
  if (!match[2]) return { building, floor: 1, view: 'building' };
  const floor = Number(match[2]);
  if (!rooms.some((r) => r.building === building && r.floor === floor)) return null;
  const room = match[4] ? rooms.find((r) => r.id === match[4] && r.building === building && r.floor === floor) : undefined;
  if (match[4] && !room) return null;
  const view: TowerView = match[3] ? 'hall' : room ? 'room' : 'floor';
  return room ? { building, floor, view, roomId: room.id } : { building, floor, view };
}
export function suiteRoomUrl(base: string, roomId: string) {
  const url = new URL(base);
  url.searchParams.set('room', roomId);
  url.hash = 'rooms';
  return url.href;
}
