// The validated Spatial Studio plans, loaded once. Edit floorplans.studio.json only.
import plansJson from './floorplans.studio.json';
import { validateFloorPlans, type FloorPlan } from '../lib/floorplans';

const { data, errors } = validateFloorPlans(plansJson);
for (const e of errors) console.error(`[floorplans] ${e}`);

export const PLANS: FloorPlan[] = data.plans;
export const planById = (id: string | null | undefined) => (id ? PLANS.find((p) => p.id === id) : undefined);
