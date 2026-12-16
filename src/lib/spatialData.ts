import { parseViewBox, type FloorPlan } from './floorplans.ts';
import { scanCell } from './scanNavigation.ts';
import { isVec3, type SplatRegistry } from './splatRegistry.ts';
import { worldToPlan, type TourData, type TourScene, type Vec3 } from './tourData.ts';

export const scanBadge = (kind?: TourScene['kind']) => kind === 'capture' ? 'PHOTOREAL' : kind === 'demo' ? 'DEMO' : undefined;

/** Badge for a scene: a LiDAR point-cloud splat is not a trained photoreal splat. */
export const sceneBadge = (scene?: Pick<TourScene, 'kind' | 'splatKind'>) =>
  scene?.splatKind === 'pointcloud' ? 'Point-cloud scan' : scanBadge(scene?.kind);

const IS_DATE = /^\d{4}-\d{2}-\d{2}$/;
const inBounds = (p: Vec3, bounds: NonNullable<TourScene['bounds']>) =>
  p.every((v, i) => v >= bounds.min[i] && v <= bounds.max[i]);

export function checkSpatialLinks(plans: FloorPlan[], tour: TourData, splats: SplatRegistry, roomKeys: Set<string>): string[] {
  const errors: string[] = [];
  const scenes = new Map(tour.scenes.map((scene) => [scene.id, scene]));
  const stops = new Map(tour.hotspots.map((stop) => [stop.id, stop]));
  const kindsByUrl = new Map<string, TourScene['kind']>();

  for (const [room, asset] of Object.entries(splats)) {
    if (!roomKeys.has(room)) errors.push(`${room}: missing directory room.`);
    const url = new URL(asset.url, 'https://invalid.example');
    if (!url.hostname.endsWith('.public.blob.vercel-storage.com') || !url.pathname.startsWith('/tour-scans/')) {
      errors.push(`${room}: splat must be hosted under the Blob tour-scans/ prefix.`);
    }
    const isDemoFile = url.pathname.startsWith('/tour-scans/demo/');
    if (isDemoFile !== (asset.kind === 'demo') || (kindsByUrl.has(asset.url) && kindsByUrl.get(asset.url) !== asset.kind)) {
      errors.push(`${room}: ${scanBadge(asset.kind)} disagrees with the file's classification.`);
    }
    kindsByUrl.set(asset.url, asset.kind);
    if (asset.kind === 'capture' && (!IS_DATE.test(asset.capturedOn ?? '') || !asset.splatCount || !IS_DATE.test(asset.lastVerified ?? ''))) {
      errors.push(`${room}: capture date, point count and verification date are required.`);
    }
  }

  if (new Set(tour.guidedStops).size !== tour.guidedStops.length || tour.guidedStops.some((id) => !stops.has(id))) {
    errors.push('Guided stops need unique IDs that exist in tour.json.');
  }

  for (const scene of tour.scenes) {
    const { id, bounds, navigation, startStopId } = scene;
    if (startStopId && stops.get(startStopId)?.sceneId !== id) errors.push(`${id}: start stop belongs to another or missing scene.`);
    if (scene.orbitRadius !== undefined && (!isVec3(scene.orbitCenter) || !Number.isFinite(scene.orbitRadius) || scene.orbitRadius <= 0)) {
      errors.push(`${id}: orbit needs a finite center and positive radius.`);
    }
    if (scene.kind === 'capture') {
      const alignment = tour.floorplan.alignments[id];
      if (!bounds || !alignment || !plans.some((p) => p.id === alignment.planId)) errors.push(`${id}: capture needs walk bounds and a published plan alignment.`);
      if (!navigation?.rows.length || navigation.cellSize <= 0 ||
          navigation.rows.some((row) => row.length !== navigation.rows[0].length || /[^.w#]/.test(row))) {
        errors.push(`${id}: capture needs a valid scan occupancy grid.`);
      }
    }
    const poses = [{ id: 'startCamera', cameraPose: scene.startCamera }, ...tour.hotspots.filter((h) => h.sceneId === id)];
    for (const { id: poseId, cameraPose } of poses) {
      if (bounds && !inBounds(cameraPose.position, bounds)) errors.push(`${id}/${poseId}: pose is outside walk bounds.`);
      if (navigation && scanCell(navigation, cameraPose.position[0], cameraPose.position[2]) !== '.') {
        errors.push(`${id}/${poseId}: pose is in an occupied scan cell.`);
      }
    }
    const opening = startStopId && stops.get(startStopId);
    if (opening && (JSON.stringify(opening.cameraPose.position) !== JSON.stringify(scene.startCamera.position) ||
      JSON.stringify(opening.cameraPose.target) !== JSON.stringify(scene.startCamera.target))) {
      errors.push(`${id}: opening stop and start camera disagree.`);
    }
  }

  for (const plan of plans) {
    const [x0, y0, w, h] = parseViewBox(plan.viewBox)!;
    for (const poi of plan.pois) {
      const view = poi.view3d;
      if (!view) continue;
      const scene = scenes.get(view.sceneId);
      if (!scene && !roomKeys.has(view.sceneId)) errors.push(`${plan.id}/${poi.id}: missing room ${view.sceneId}.`);
      const stop = view.hotspotId ? stops.get(view.hotspotId) : undefined;
      if (view.hotspotId && (!stop || stop.sceneId !== scene?.id)) {
        errors.push(`${plan.id}/${poi.id}: stop belongs to another or missing scene.`);
        continue;
      }
      if (scene?.kind !== 'capture' || !stop || poi.x === null || poi.y === null) continue;
      const alignment = tour.floorplan.alignments[scene.id];
      if (!alignment || alignment.planId !== plan.id) continue;
      const mapped = worldToPlan(alignment, stop.position[0], stop.position[2]);
      if (Math.hypot(mapped.x - (poi.x - x0) / w, mapped.y - (poi.y - y0) / h) > 0.001) {
        errors.push(`${plan.id}/${poi.id}: plan point and scene hotspot disagree.`);
      }
    }
  }
  return errors;
}
