import { readFileSync } from 'node:fs';
import { TOUR_FLOORS } from '../src/data/tour3dPlan.ts';
import { validateFloorPlans } from '../src/lib/floorplans.ts';
import { validateSplats } from '../src/lib/splatRegistry.ts';
import { checkSpatialLinks } from '../src/lib/spatialData.ts';
import { validateTour } from '../src/lib/tourData.ts';

const data = (file) => JSON.parse(readFileSync(new URL(`../src/data/${file}`, import.meta.url), 'utf8'));
const plans = validateFloorPlans(data('floorplans.studio.json'));
const scans = validateSplats(data('splats.json'));
const tour = validateTour(data('tour.json'), scans.splats);
const rooms = new Set(TOUR_FLOORS.flatMap((floor) => floor.units.map((unit) => `${floor.building}-${unit.id}`)));
const errors = [...plans.errors, ...scans.errors, ...tour.errors, ...checkSpatialLinks(plans.data.plans, tour.tour, scans.splats, rooms)];
if (errors.length) {
  errors.forEach((error) => console.error(error));
  process.exitCode = 1;
} else {
  console.log(`Validated ${plans.data.plans.length} plans, ${tour.tour.scenes.length} scenes, ${tour.tour.hotspots.length} saved poses and ${tour.tour.guidedStops.length} guided stops.`);
}
