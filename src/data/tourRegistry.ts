// The validated splat registry and tour, loaded once. Add a room's splat in
// splats.json, and scenes or hotspots in tour.json; nothing here needs to change.
import { SUITE_BASE } from '../config';
import splatsJson from './splats.json';
import tourJson from './tour.json';
import { validateSplats, type SplatRegistry } from '../lib/splatRegistry';
import { validateTour, type TourData, type TourHotspot, type TourScene } from '../lib/tourData';

const splatCheck = validateSplats(splatsJson, SUITE_BASE);
for (const e of splatCheck.errors) console.error(`[splats] ${e}`);
export const SPLATS: SplatRegistry = splatCheck.splats;

const { tour, errors } = validateTour(tourJson, SPLATS);
for (const e of errors) console.error(`[tour] ${e}`);

export const TOUR: TourData = tour;

export function sceneById(id: string | null | undefined): TourScene | undefined {
  return id ? TOUR.scenes.find((s) => s.id === id) : undefined;
}

export function sceneForRoom(roomKey: string): TourScene | undefined {
  return TOUR.scenes.find((s) => (s.roomKey ?? s.id) === roomKey);
}

export function hotspotsForScene(sceneId: string): TourHotspot[] {
  return TOUR.hotspots.filter((h) => h.sceneId === sceneId);
}

/** Order used by Next/Previous and the thumbnail strip. */
export const TOUR_STOPS: TourHotspot[] = TOUR.guidedStops.flatMap((id) => {
  const stop = TOUR.hotspots.find((h) => h.id === id);
  return stop ? [stop] : [];
});

export function openingStop(scene: TourScene, stopId?: string): TourHotspot | undefined {
  const stops = hotspotsForScene(scene.id);
  return stops.find((h) => h.id === stopId) ?? stops.find((h) => h.id === scene.startStopId);
}
