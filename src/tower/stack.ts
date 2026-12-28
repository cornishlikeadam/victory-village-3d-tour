// The rooms straight above and below one room, matched by their footprints. A
// leak follows the pipes, so this is who to tell. Pure module.
import type { BuildingLayout, PlacedRoom } from './layout.ts';

/** How much of the smaller footprint has to line up. */
const SHARE = 0.6;
const overlap = (a: PlacedRoom, b: PlacedRoom) => {
  const span = (p: number, pw: number, q: number, qw: number) => Math.max(0, Math.min(p + pw / 2, q + qw / 2) - Math.max(p - pw / 2, q - qw / 2));
  return (span(a.x, a.width, b.x, b.width) * span(a.z, a.depth, b.z, b.depth)) / Math.min(a.width * a.depth, b.width * b.depth);
};
/** Room ids from the bottom up, the room itself among them. Stops where nothing lines up. */
export function stackOf(layout: BuildingLayout, roomId: string): string[] {
  const at = layout.floors.findIndex((f) => f.rooms.some((r) => r.id === roomId));
  const room = layout.floors[at]?.rooms.find((r) => r.id === roomId);
  if (!room) return [];
  const match = (i: number) => layout.floors[i]?.rooms.map((r) => ({ id: r.id, share: overlap(r, room) })).filter((m) => m.share >= SHARE).sort((a, b) => b.share - a.share)[0]?.id;
  const ids = [roomId];
  for (let i = at - 1, id; i >= 0 && (id = match(i)); i--) ids.unshift(id);
  for (let i = at + 1, id; i < layout.floors.length && (id = match(i)); i++) ids.push(id);
  return ids;
}
