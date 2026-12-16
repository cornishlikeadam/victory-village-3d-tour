// The validated unit details (src/data/unitDetails.json), loaded once and checked
// against the tour's hotspots. Edit the JSON only.
import detailsJson from './unitDetails.json';
import { TOUR } from './tourRegistry';
import { validateUnitDetails, type UnitDetailsFile } from '../lib/unitDetails';

const { details, errors } = validateUnitDetails(detailsJson, new Map(TOUR.hotspots.map((h) => [h.id, h.sceneId])));
for (const e of errors) console.error(`[unitDetails] ${e}`);

export const UNIT_DETAILS: UnitDetailsFile = details;
