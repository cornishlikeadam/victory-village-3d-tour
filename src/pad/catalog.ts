// What a browser box can open: every page of this site, found by plain words.
import { BUILDING_NAMES, readTowerRoute, towerHash, type JourneyRoom } from '../lib/journey.ts';
import { BUILDING_IDS, type Directory } from './directory.ts';

export interface SitePage { title: string; hint: string; hash: string; words: string }
export interface TourRef { id: string; roomKey?: string; title: string }

export function sitePages(tours: TourRef[], studioHash: string | null): SitePage[] {
  return [
    ...BUILDING_IDS.map((id) => ({
      title: `${BUILDING_NAMES[id]} tower`, hint: 'See-through building in 3D', hash: towerHash({ building: id, floor: 1, view: 'building' }), words: `tower building 3d outside x-ray explorer ${id}`,
    })),
    { title: 'Floor map & room checker', hint: 'Sail and Surf, one room at a time', hash: '#/map', words: 'floor map checklist check rooms swipe directory plan sail surf' },
    { title: 'Maintenance map', hint: 'Log and track work by room', hash: '#/maintenance', words: 'maintenance work repair task fix dispatch report plumbing electrical' },
    { title: 'Furniture counts', hint: 'Beds, desks, chairs and more, by room', hash: '#/furniture', words: 'furniture count beds desks chairs wardrobes dressers sofas inventory csv' },
    { title: 'Door cards', hint: 'A card and QR code for every room', hash: '#/cards', words: 'door cards qr code print sign collect rooms' },
    ...tours.map((t) => ({ title: t.title, hint: 'Walk through the real room scan', hash: `#/tour/${t.id}`, words: `tour walk walkthrough scan real ${t.roomKey ?? ''}` })),
    ...(studioHash ? [{ title: 'Spatial studio', hint: 'Floor plan and 3D side by side', hash: studioHash, words: 'spatial studio floor plan points of interest' }] : []),
    { title: 'Data report', hint: 'What the site knows about each room file', hash: '#/data', words: 'data report files coverage sources' },
  ];
}

export function searchSite(query: string, pages: SitePage[], dir: Directory, limit = 7): SitePage[] {
  const q = query.trim().toLowerCase();
  if (!q) return pages.slice(0, limit);
  const out: SitePage[] = [];
  const digits = /\d{2,4}/.exec(q)?.[0];
  if (digits) {
    for (const u of dir.units) {
      if (!u.number.startsWith(digits)) continue;
      const name = `${BUILDING_NAMES[u.building]} ${u.number}`;
      if (u.hasModel && u.number === digits) out.push({ title: `Inside ${name}`, hint: 'The room model', hash: towerHash({ building: u.building, floor: u.floor, view: 'room', roomId: u.id }), words: '' });
      out.push({ title: `${name} in the tower`, hint: `Floor ${u.floor} · ${u.layoutName}`, hash: towerHash({ building: u.building, floor: u.floor, view: 'hall', roomId: u.id }), words: '' });
      if (out.length >= limit) break;
    }
  }
  const words = q.split(/\s+/).filter((w) => w && !/^\d+$/.test(w));
  if (words.length) {
    const scored = pages
      .map((p) => ({ p, score: words.filter((w) => `${p.title} ${p.words}`.toLowerCase().includes(w)).length }))
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score);
    out.push(...scored.map((s) => s.p));
  }
  return out.filter((p, i) => out.findIndex((o) => o.hash === p.hash) === i).slice(0, limit);
}

/** The address a browser box shows, in the same vv:// form the Suite's pad uses. */
export const addressOf = (hash: string) => `vv://${hash.replace(/^#\//, '').split('?')[0] || 'tower'}`;

export function pageTitle(hash: string, pages: SitePage[], rooms: JourneyRoom[]): string {
  const route = readTowerRoute(hash, rooms);
  if (route) {
    const name = BUILDING_NAMES[route.building];
    const room = rooms.find((r) => r.id === route.roomId);
    if (room) return `${name} ${room.roomNumber}`;
    return route.view === 'building' ? `${name} tower` : `${name} floor ${route.floor}`;
  }
  const path = hash.split('?')[0];
  return pages.find((p) => p.hash === path || path.startsWith(`${p.hash}/`))?.title ?? (path.startsWith('#/studio') ? 'Spatial studio' : 'Page');
}
