// The one copy of the joined hall records the pad and the pop-out box use.
import directoryFile from '../data/directory.json';
import roster from '../data/journeyRooms.json';
import renderPacks from '../data/renderPacks.json';
import { PLANS } from '../data/floorplanRegistry';
import { TOUR } from '../data/tourRegistry';
import type { JourneyRoom } from '../lib/journey';
import { studioHash } from '../lib/studioRoute';
import { sitePages } from './catalog';
import { makeDirectory, type DirectoryFile, type PackFile } from './directory';

export const ROOMS = roster.rooms as JourneyRoom[];
export const DIR = makeDirectory(directoryFile as unknown as DirectoryFile, ROOMS, renderPacks as Record<string, PackFile>);
export const PAGES = sitePages(
  TOUR.scenes.map((s) => ({ id: s.id, roomKey: s.roomKey, title: s.title })),
  PLANS[0] ? studioHash(PLANS[0].id, PLANS[0].pois[0]?.id ?? null) : null,
);
