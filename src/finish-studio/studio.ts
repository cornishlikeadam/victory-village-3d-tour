// The controller: takes a loaded GLB, works out its surfaces, and applies a
// FinishState to the real materials. Plain three.js, so it can sit inside React
// Three Fiber or a bare renderer. The host owns the canvas and the frame loop.
//
// It changes colour, roughness, clearcoat and texture maps. It never moves a
// vertex, renames anything or writes back to the file.
import * as THREE from 'three';
import { DEFAULT_GROUT, originalFinishes, type FinishLevel, type FinishState, type LampId, type SlotStyle, type ViewId } from './state.ts';
import { tileMapKey, makeTileMaps, type TileMaps } from './tiles.ts';
import { panelSlots, type FinishProfiles, type ResolvedProfile, type ResolvedSlot, resolveProfile } from './profiles.ts';
import { lightRig, placeLamps, type LampPlacement } from './lights.ts';
import {
  bestView, boxCenter, colorMaterial, groupMaterialsByName, nearestBox, slotClusters, withMetreUVs,
  type CameraView, type MaterialGroup,
} from './surfaces.ts';

export const ROUGHNESS: Record<FinishLevel, number> = { matte: 0.86, satin: 0.46, gloss: 0.12 };
export const FINISH_LABELS: Record<FinishLevel, string> = { matte: 'Matte', satin: 'Satin', gloss: 'Gloss' };
/** Clearcoat only exists on physical materials; without this a matte finish keeps its lacquer. */
const CLEARCOAT: Record<FinishLevel, number> = { matte: 0, satin: 0.12, gloss: 0.6 };

interface Baseline {
  color: THREE.Color;
  roughness: number;
  clearcoat: number;
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
}

export interface PreparedModel {
  root: THREE.Object3D;
  size: THREE.Vector3;
}

/**
 * Clone a loaded scene with its own materials (names kept), centre it on the
 * origin and shrink any studio backdrop to the footprint. Geometry stays shared
 * with the loader cache.
 */
export function prepareModel(source: THREE.Object3D, backdrop = /backdrop|ground_plane/i): PreparedModel {
  const root = source.clone(true);
  const copies = new Map<THREE.Material, THREE.Material>();
  const own = (material: THREE.Material) => {
    let copy = copies.get(material);
    if (!copy) {
      copy = material.clone();
      copy.name = material.name;
      copies.set(material, copy);
    }
    return copy;
  };
  const meshes: THREE.Mesh[] = [];
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
    meshes.push(mesh);
  });
  root.updateMatrixWorld(true);

  const unit = new THREE.Box3();
  const all = new THREE.Box3();
  const planes: THREE.Mesh[] = [];
  for (const mesh of meshes) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    if (!box) continue;
    const world = box.clone().applyMatrix4(mesh.matrixWorld);
    all.union(world);
    if (backdrop.test(mesh.name)) planes.push(mesh);
    else unit.union(world);
  }
  const box = unit.isEmpty() ? all : unit;
  const center = box.isEmpty() ? new THREE.Vector3() : boxCenter(box);
  const size = box.isEmpty() ? new THREE.Vector3(6, 2.5, 6) : box.getSize(new THREE.Vector3());
  for (const mesh of meshes) {
    const see = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mesh.receiveShadow = true;
    mesh.castShadow = !planes.includes(mesh) && !see.some((m) => m.transparent || /window/i.test(m.name));
  }
  for (const mesh of planes) {
    const bounds = mesh.geometry.boundingBox;
    if (!bounds) continue;
    const plane = bounds.getSize(new THREE.Vector3());
    const w = Math.max(plane.x * Math.abs(mesh.scale.x), 0.01);
    const d = Math.max(plane.z * Math.abs(mesh.scale.z), 0.01);
    if (w > size.x * 1.35 || d > size.z * 1.35) {
      mesh.scale.x *= (size.x + 0.8) / w;
      mesh.scale.z *= (size.z + 0.8) / d;
      // The plane's own middle, not its pivot, belongs under the room.
      mesh.updateWorldMatrix(true, false);
      const middle = boxCenter(bounds.clone().applyMatrix4(mesh.matrixWorld));
      mesh.position.x += center.x - middle.x;
      mesh.position.z += center.z - middle.z;
    }
  }
  root.position.sub(center);
  root.updateMatrixWorld(true);
  return { root, size };
}

/** Paint colour and roughness onto every material in a slot. Returns how many were painted. */
export function applySlotStyle(groups: Map<string, MaterialGroup>, slot: { materials: string[] }, style: SlotStyle): number {
  let painted = 0;
  for (const name of slot.materials) {
    for (const material of groups.get(name)?.materials ?? []) {
      const standard = colorMaterial(material);
      if (!standard) continue;
      if (style.hex) standard.color.set(style.hex);
      if (style.finish) {
        standard.roughness = ROUGHNESS[style.finish];
        const physical = standard as THREE.MeshPhysicalMaterial;
        if (physical.isMeshPhysicalMaterial) physical.clearcoat = CLEARCOAT[style.finish];
      }
      painted += 1;
    }
  }
  return painted;
}

export interface StudioInfo {
  profile: ResolvedProfile;
  lamps: Pick<LampPlacement, 'id' | 'label' | 'source'>[];
  views: ViewId[];
  /** Modelled colour per slot, for the "As modelled" swatch. */
  modelled: Record<string, string>;
}

export interface FinishStudio {
  info: StudioInfo;
  /** Add to the scene at the origin: key, fill, ambient and lamp lights. */
  lights: THREE.Group;
  /** Eased towards the current rig by step(); the host copies them onto its renderer and scene. */
  look: { exposure: number; environment: number; sky: THREE.Color };
  apply(state: FinishState): void;
  /** Ease lights towards their targets. Returns true if anything changed, so false means nothing left to draw. */
  step(dt: number, instant?: boolean): boolean;
  view(id: ViewId, fovDegrees: number, aspect: number): CameraView;
  /** Number of live tile textures; stays bounded however many finishes are tried. */
  textureCount(): number;
  /** Free every GPU resource this controller created. Safe to call twice. */
  dispose(): void;
}

export interface FinishStudioOptions {
  profiles: FinishProfiles;
  /** Darkens the sky colour behind the model; the overlay text sits on it. */
  backdrop?: string;
}

export function createFinishStudio(model: PreparedModel, { profiles, backdrop = '#171310' }: FinishStudioOptions): FinishStudio {
  const { root, size } = model;
  const groups = groupMaterialsByName(root);
  const profile = resolveProfile(profiles, groups.keys());
  const slots = panelSlots(profile);

  // Procedural Blender materials export as plain white. Put back the colour the
  // build script gave them, so "as modelled" means what the model was built with.
  const baselines = new Map<THREE.MeshStandardMaterial, Baseline>();
  for (const [name, group] of groups) {
    for (const material of group.materials) {
      const standard = colorMaterial(material);
      if (!standard) continue;
      const base = profiles.baseColors[name];
      const lostColor = !standard.map && Math.min(standard.color.r, standard.color.g, standard.color.b) > 0.999;
      if (base && lostColor) standard.color.set(base.hex);
      baselines.set(standard, {
        color: standard.color.clone(),
        roughness: standard.roughness,
        clearcoat: (standard as THREE.MeshPhysicalMaterial).clearcoat ?? 0,
        map: standard.map,
        normalMap: standard.normalMap,
        roughnessMap: standard.roughnessMap,
      });
    }
  }
  const slotMaterials = (slot: ResolvedSlot) =>
    slot.materials.flatMap((n) => groups.get(n)?.materials ?? []).map(colorMaterial).filter((m): m is THREE.MeshStandardMaterial => m !== null);
  // Sail showers are built as a tile face exactly level with the acrylic panel behind it.
  // Drawing real tile a hair nearer stops the two from flickering through each other.
  for (const slot of slots) {
    if (slot.tile !== 'real') continue;
    for (const material of slotMaterials(slot)) Object.assign(material, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  }
  const modelled = Object.fromEntries(slots.map((slot) => {
    const first = slotMaterials(slot)[0];
    return [slot.id, first ? `#${baselines.get(first)!.color.getHexString()}` : '#ffffff'];
  }));

  /* ---------- lamps and views, anchored to geometry that exists ---------- */
  const named = (test: RegExp) => [...groups.keys()].filter((n) => test.test(n));
  const slotNames = (id: string) => profile.slots.find((s) => s.id === id)?.materials ?? [];
  const mirrors = slotClusters(groups, named(/mirror/i));
  const showers = slotClusters(groups, profile.showerSlots.flatMap(slotNames), 0.1)
    .filter((b) => b.getSize(new THREE.Vector3()).y > 0.5);
  const counters = slotClusters(groups, slotNames('counter'));
  const splashes = profile.showerSlots.includes('tile') ? [] : slotClusters(groups, slotNames('tile'));
  const floorY = -size.y / 2;
  const lamps = placeLamps(root, { mirrors, showers, counters, floorY });

  const lights = new THREE.Group();
  lights.name = 'finish-studio-lights';
  const ambient = new THREE.AmbientLight();
  const key = new THREE.DirectionalLight();
  const fill = new THREE.DirectionalLight();
  lights.add(ambient, key, fill);
  // One shadow map for the sun. The host redraws it only while step() moves the light.
  const reach = Math.max(size.length() * 0.55, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 0.5, reach * 3 + 1);
  key.shadow.normalBias = 0.025;
  key.shadow.bias = -0.0004;
  key.shadow.radius = 3;
  /** Rig positions are directions; keep the sun outside the model whatever its size. */
  const sun = ([x, y, z]: [number, number, number]): [number, number, number] => {
    const k = (reach * 1.8) / Math.hypot(x, y, z);
    return [x * k, y * k, z * k];
  };
  // Lamps stay in the scene at zero intensity: adding or removing a light would
  // recompile every material and stutter on each toggle.
  const bulbs = lamps.flatMap((lamp) => lamp.positions.map((position) => {
    const light = new THREE.PointLight('#ffd2a1', 0, lamp.distance, 2);
    light.position.copy(position);
    light.name = `virtual-${lamp.id}`;
    lights.add(light);
    return { lamp, light };
  }));
  const fixtureGlow = lamps.flatMap((lamp) => lamp.fixtures.flatMap((mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]))
    .map(colorMaterial).filter((m): m is THREE.MeshStandardMaterial => m !== null)
    .map((material) => ({ lamp, material })));

  const bathShower = mirrors.length ? nearestBox(showers, boxCenter(mirrors[0])) ?? showers[0] : showers[0];
  const kitchenCounter = counters
    .filter((c) => mirrors.every((m) => boxCenter(m).distanceTo(boxCenter(c)) > 0.9))
    .sort((a, b) => b.getSize(new THREE.Vector3()).length() - a.getSize(new THREE.Vector3()).length())[0];
  const views: ViewId[] = ['room', ...(bathShower ? ['bath' as const] : []), ...(kitchenCounter ? ['kitchen' as const] : [])];

  /* ---------- state ---------- */
  let rig = lightRig('noon');
  let lit: ReadonlySet<LampId> = new Set();
  const look = { exposure: rig.exposure, environment: rig.environment, sky: new THREE.Color(backdrop) };
  const skyTarget = new THREE.Color();
  const colorTarget = new THREE.Color();
  const tileMaps = new Map<string, TileMaps>();
  const tileGeometry = new Map<THREE.Mesh, { original: THREE.BufferGeometry; tiled: THREE.BufferGeometry }>();
  let settled = false;

  const restore = (material: THREE.MeshStandardMaterial) => {
    const base = baselines.get(material);
    if (!base) return;
    material.color.copy(base.color);
    material.roughness = base.roughness;
    if ((material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) (material as THREE.MeshPhysicalMaterial).clearcoat = base.clearcoat;
  };
  const setMaps = (material: THREE.MeshStandardMaterial, maps: Pick<TileMaps, 'map' | 'normalMap' | 'roughnessMap'> | Baseline) => {
    // Only a change in which maps exist needs a new shader; swapping one texture for another does not.
    const shape = (m: { map: unknown; normalMap: unknown; roughnessMap: unknown }) => `${!!m.map}${!!m.normalMap}${!!m.roughnessMap}`;
    if (shape(material) !== shape(maps)) material.needsUpdate = true;
    material.map = maps.map;
    material.normalMap = maps.normalMap;
    material.roughnessMap = maps.roughnessMap;
  };
  const dropTiles = (slot: ResolvedSlot) => {
    for (const material of slotMaterials(slot)) {
      const base = baselines.get(material);
      if (base) setMaps(material, base);
    }
    tileMaps.get(slot.id)?.dispose();
    tileMaps.delete(slot.id);
  };

  const applySlot = (slot: ResolvedSlot, style: SlotStyle | undefined) => {
    const materials = slotMaterials(slot);
    materials.forEach(restore);
    if (style) applySlotStyle(groups, slot, style);
    const pattern = slot.tile ? style?.pattern : undefined;
    if (!pattern) { if (tileMaps.has(slot.id)) dropTiles(slot); return; }

    for (const name of slot.materials) {
      for (const mesh of groups.get(name)?.meshes ?? []) {
        if (tileGeometry.has(mesh)) continue;
        const original = mesh.geometry;
        const tiled = withMetreUVs(mesh);
        mesh.geometry = tiled;
        tileGeometry.set(mesh, { original, tiled });
      }
    }
    const request = {
      pattern,
      scale: slot.tileScale,
      tileHex: style?.hex ?? modelled[slot.id],
      groutHex: style?.grout ?? DEFAULT_GROUT,
      roughness: style?.finish ? ROUGHNESS[style.finish] : baselines.get(materials[0])?.roughness ?? ROUGHNESS.satin,
    };
    const previous = tileMaps.get(slot.id);
    let maps = previous;
    if (previous?.key !== tileMapKey(request)) {
      maps = makeTileMaps(request);
      tileMaps.set(slot.id, maps);
    }
    for (const material of materials) {
      setMaps(material, maps!);
      // The maps carry the colour and the roughness, so the factors must not tint them again.
      material.color.set('#ffffff');
      material.roughness = 1;
      // A clearcoat would lacquer the grout as well as the tile.
      if ((material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) (material as THREE.MeshPhysicalMaterial).clearcoat = 0;
    }
    if (previous && previous !== maps) previous.dispose();
  };

  const paintGlass = () => {
    for (const slot of profile.slots.filter((s) => s.surface === 'glass')) {
      for (const material of slotMaterials(slot)) {
        material.color.set(rig.window);
        material.emissive.set(rig.window);
        material.emissiveIntensity = rig.windowGlow;
      }
    }
  };

  // Finding a view tests a couple of thousand sight lines, so each one is worked out once.
  const viewCache = new Map<string, CameraView>();
  const findView = (id: ViewId, fovDegrees: number, aspect: number): CameraView => {
    root.updateMatrixWorld(true);
    if (id === 'bath' && bathShower) {
      const meshes = profile.showerSlots.flatMap(slotNames).flatMap((n) => groups.get(n)?.meshes ?? []);
      const mirror = nearestBox(mirrors, boxCenter(bathShower));
      const frame = bathShower.clone();
      // Include the vanity when it shares the bathroom, so counter and mirror are in shot too.
      if (mirror && boxCenter(mirror).distanceTo(boxCenter(bathShower)) < 2.2) frame.union(mirror);
      return bestView(root, meshes, frame, fovDegrees, aspect);
    }
    if (id === 'kitchen' && kitchenCounter) {
      // A tiled backsplash is the surface people come to restyle, so face it when it can be seen.
      const meshes = (slot: string) => slotNames(slot).flatMap((n) => groups.get(n)?.meshes ?? []);
      const splash = nearestBox(splashes, boxCenter(kitchenCounter));
      if (splash) {
        const facing = bestView(root, meshes('tile'), splash.clone().expandByScalar(0.25), fovDegrees, aspect);
        if (facing.seen > 0.12) return facing;
      }
      return bestView(root, meshes('counter'), kitchenCounter.clone().expandByVector(new THREE.Vector3(0.1, 0.35, 0.1)), fovDegrees, aspect);
    }
    const vFov = THREE.MathUtils.degToRad(fovDegrees);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(aspect, 0.5));
    const distance = Math.max((Math.max(size.x, size.y, size.z, 1) * 0.55) / Math.tan(vFov / 2), (Math.max(size.x, size.z, 1) * 0.62) / Math.tan(hFov / 2), 3.2);
    return { position: new THREE.Vector3(0.58, 0.72, 0.68).normalize().multiplyScalar(distance), target: new THREE.Vector3() };
  };

  const ease = (value: number, goal: number, k: number) => (Math.abs(goal - value) < 1e-3 ? goal : value + (goal - value) * k);

  const studio: FinishStudio = {
    info: {
      profile,
      lamps: lamps.map(({ id, label, source }) => ({ id, label, source })),
      views,
      modelled,
    },
    lights,
    look,
    apply(state) {
      for (const slot of slots) applySlot(slot, state.slots[slot.id]);
      rig = lightRig(state.light);
      lit = new Set(state.lamps);
      paintGlass();
      for (const { lamp, material } of fixtureGlow) {
        material.emissive.set('#ffd2a1');
        material.emissiveIntensity = lit.has(lamp.id) ? 1.6 : 0;
      }
      settled = false;
    },
    step(dt, instant = false) {
      if (settled) return false;
      // The first frame after a pause reports the whole pause as dt; cap it so nothing jumps.
      const k = instant ? 1 : 1 - Math.exp(-7 * Math.min(dt, 0.05));
      let moving = false;
      const number = (value: number, goal: number) => { const next = ease(value, goal, k); if (next !== goal) moving = true; return next; };
      const color = (value: THREE.Color, goal: THREE.Color) => { value.setRGB(number(value.r, goal.r), number(value.g, goal.g), number(value.b, goal.b)); };
      const vector = (value: THREE.Vector3, [x, y, z]: [number, number, number]) => { value.set(number(value.x, x), number(value.y, y), number(value.z, z)); };
      color(look.sky, skyTarget.set(rig.sky).lerp(colorTarget.set(backdrop), 0.8));
      look.exposure = number(look.exposure, rig.exposure);
      look.environment = number(look.environment, rig.environment);
      color(ambient.color, colorTarget.set(rig.ambient.color));
      ambient.intensity = number(ambient.intensity, rig.ambient.intensity);
      color(key.color, colorTarget.set(rig.key.color));
      key.intensity = number(key.intensity, rig.key.intensity);
      vector(key.position, sun(rig.key.position));
      color(fill.color, colorTarget.set(rig.fill.color));
      fill.intensity = number(fill.intensity, rig.fill.intensity);
      vector(fill.position, rig.fill.position);
      for (const { lamp, light } of bulbs) light.intensity = number(light.intensity, lit.has(lamp.id) ? lamp.intensity : 0);
      settled = !moving;
      return true;
    },
    view(id, fovDegrees, aspect) {
      const cached = viewCache.get(`${id}/${fovDegrees}/${aspect.toFixed(1)}`);
      if (cached) return { position: cached.position.clone(), target: cached.target.clone() };
      const found = findView(id, fovDegrees, aspect);
      viewCache.set(`${id}/${fovDegrees}/${aspect.toFixed(1)}`, found);
      return { position: found.position.clone(), target: found.target.clone() };
    },
    textureCount: () => tileMaps.size * 3,
    dispose() {
      for (const slot of slots) if (tileMaps.has(slot.id)) dropTiles(slot);
      for (const [mesh, { original, tiled }] of tileGeometry) {
        mesh.geometry = original;
        tiled.dispose();
      }
      tileGeometry.clear();
      for (const material of baselines.keys()) material.dispose();
      lights.traverse((object) => (object as THREE.Light).isLight && (object as THREE.Light).dispose());
    },
  };
  studio.step(0, true);
  return studio;
}

/** Same light and camera, surfaces as modelled: what the Compare switch shows. */
export const compareState = (state: FinishState, comparing: boolean) => (comparing ? originalFinishes(state) : state);
