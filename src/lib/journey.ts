export type ExploreMode = 'guided' | 'scroll' | 'free';
export type JourneyBuilding = 'sand' | 'sail' | 'surf';
export interface JourneyRoom {
  id: string;
  building: JourneyBuilding;
  floor: number;
  roomNumber: string;
  requiresFieldCheck: boolean;
}
export interface TowerRoute { building: JourneyBuilding; floor: number; roomId?: string }
export const BUILDING_NAMES: Record<JourneyBuilding, string> = { sand: 'Sand', sail: 'Sail', surf: 'Surf' };
export const exploreMode = (value: string | null): ExploreMode => value === 'scroll' || value === 'guided' ? value : 'free';
export const clampProgress = (n: number) => Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
export function journeySegment(progress: number, count: number) {
  const value = clampProgress(progress) * Math.max(0, count - 1);
  const from = Math.min(Math.floor(value), Math.max(0, count - 2));
  return { from, to: Math.min(from + 1, Math.max(0, count - 1)), t: value - from, nearest: Math.round(value) };
}
export function towerHash(route: TowerRoute) {
  return `#/tower/${route.building}/${route.floor}${route.roomId ? `/${route.roomId}` : ''}`;
}
/** Anything after "?" belongs to the finish studio and does not affect the route. */
export function readTowerRoute(fullHash: string, rooms: JourneyRoom[]): TowerRoute | null {
  const hash = fullHash.split('?')[0];
  const roomLink = /^#\/room\/([a-z]+-\d+)$/.exec(hash);
  if (roomLink) {
    const room = rooms.find((r) => r.id === roomLink[1]);
    return room ? { building: room.building, floor: room.floor, roomId: room.id } : null;
  }
  const match = /^#\/tower(?:\/(sand|sail|surf)\/(\d+)(?:\/([a-z]+-\d+))?)?$/.exec(hash);
  if (!match) return null;
  const building = (match[1] ?? 'sail') as JourneyBuilding;
  const floor = Number(match[2] ?? 1);
  if (!rooms.some((r) => r.building === building && r.floor === floor)) return null;
  const room = match[3] ? rooms.find((r) => r.id === match[3] && r.building === building && r.floor === floor) : undefined;
  if (match[3] && !room) return null;
  return { building, floor, roomId: room?.id };
}
export function suiteRoomUrl(base: string, roomId: string) {
  const url = new URL(base);
  url.searchParams.set('room', roomId);
  url.hash = 'rooms';
  return url.href;
}
