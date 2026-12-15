// What a Spatial Studio stop's "View in 3D" opens: the room's Blender GLB model
// first (the discoverable default), else its splat (via the tour viewer), else
// its dollhouse image, else "Model coming".
// Pure (data passed in) so node tests cover every branch.
import type { PlanPoi } from './floorplans.ts';
import type { Vec3 } from './splatRegistry.ts';

type Pose = { position: Vec3; target: Vec3 };
export type View3dTarget =
  | { kind: 'splat'; sceneId: string; pose?: Pose; demoLabel?: string }
  | { kind: 'glb'; url: string; posterUrl?: string; roomLabel: string }
  | { kind: 'image'; url: string; roomLabel: string }
  | { kind: 'none'; roomLabel: string };

export interface View3dDeps {
  scenes: Array<{ id: string; roomKey?: string; kind?: string; label?: string }>;
  hotspots: Array<{ id: string; sceneId: string; cameraPose: Pose }>;
  packs: Record<string, { dir: string; v: string; dollhouseFile?: string; glbFile?: string; glbPath?: string }>;
  suiteBase: string;
}

export function resolveView3d(poi: PlanPoi, deps: View3dDeps): View3dTarget | null {
  const v = poi.view3d;
  if (!v) return null;
  const roomNumber = v.sceneId.split('-').slice(1).join('-') || v.sceneId;
  const roomLabel = `Room ${roomNumber}`;
  const scene = deps.scenes.find((s) => s.id === v.sceneId) ?? deps.scenes.find((s) => (s.roomKey ?? s.id) === v.sceneId);
  const packEarly = deps.packs[roomNumber];
  if (!packEarly?.glbFile && scene) {
    // cameraPose wins; else the named hotspot's pose, only if it belongs to this scene;
    // else the scene's own start camera (pose undefined).
    const hs = v.hotspotId ? deps.hotspots.find((h) => h.id === v.hotspotId && h.sceneId === scene.id) : undefined;
    return { kind: 'splat', sceneId: scene.id, pose: v.cameraPose ?? hs?.cameraPose, demoLabel: scene.kind === 'demo' ? scene.label : undefined };
  }
  const pack = packEarly;
  if (pack?.glbFile) {
    return {
      kind: 'glb',
      url: `${deps.suiteBase}${pack.glbPath ?? `${pack.dir}/${pack.glbFile}`}?${pack.v}`,
      posterUrl: pack.dollhouseFile ? `${deps.suiteBase}${pack.dir}/${pack.dollhouseFile}?${pack.v}` : undefined,
      roomLabel,
    };
  }
  if (pack?.dollhouseFile) return { kind: 'image', url: `${deps.suiteBase}${pack.dir}/${pack.dollhouseFile}?${pack.v}`, roomLabel };
  return { kind: 'none', roomLabel };
}
