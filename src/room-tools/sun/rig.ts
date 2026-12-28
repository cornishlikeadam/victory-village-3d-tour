// The real sun for one room.
//
// The models have no ceiling and their walls stop at about 1.6 m, so a plain light would
// pour in over the top. A mask that only the shadow pass can see hangs between the sun and
// the room, and for every point works out whether the line from the sun passes through a
// pane of window glass that faces the sun. Only those lines get through, so the patches on
// the floor have the place and shape the modelled windows give them.
import * as THREE from 'three';
import { meshIslands } from '../../finish-studio/surfaces';
import type { FinishStudio } from '../../finish-studio/studio';
import { lightFor } from './words';

const GLASS = /window.*glass/i;
const MAX_PANES = 12;
/** Lamp strengths of the finish studio (src/finish-studio/lights.ts), by light name. */
const LAMPS: Record<string, number> = { 'virtual-vanity': 2.6, 'virtual-bath': 3.2, 'virtual-main': 7 };

export interface Pane { centre: THREE.Vector3; /** Looking out. */ out: [number, number]; halfWidth: number; halfHeight: number }

const list = (mesh: THREE.Mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]);
function glassMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const found: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && list(m).some((x) => GLASS.test(x.name))) found.push(m); });
  return found;
}

/** Window panes in the model. The microwave door shares their material, and is told apart by its height. */
export function findPanes(root: THREE.Object3D): Pane[] {
  return glassMeshes(root).flatMap(meshIslands).flatMap((box) => {
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    if (size.y < 0.6 || Math.max(size.x, size.z) < 0.4) return [];
    const alongX = size.x > size.z;
    // The room is centred on the origin, so the outside is away from it.
    const out: [number, number] = alongX ? [0, Math.sign(centre.z) || 1] : [Math.sign(centre.x) || 1, 0];
    return [{ centre, out, halfWidth: (alongX ? size.x : size.z) / 2, halfHeight: size.y / 2 }];
  }).slice(0, MAX_PANES);
}

function windowMask(panes: Pane[], toSun: THREE.Vector3): THREE.MeshDepthMaterial {
  const pad = <T,>(make: (p?: Pane) => T) => Array.from({ length: MAX_PANES }, (_, i) => make(panes[i]));
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.toSun = { value: toSun };
    shader.uniforms.paneAt = { value: pad((p) => p?.centre ?? new THREE.Vector3()) };
    shader.uniforms.paneOut = { value: pad((p) => new THREE.Vector4(p?.out[0] ?? 1, p?.out[1] ?? 0, p?.halfWidth ?? -1, p?.halfHeight ?? -1)) };
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 vPlace;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `varying vec3 vPlace;
uniform vec3 toSun;
uniform vec3 paneAt[${MAX_PANES}];
uniform vec4 paneOut[${MAX_PANES}];
void main() {
  for (int i = 0; i < ${MAX_PANES}; i++) {
    vec3 facing = vec3(paneOut[i].x, 0.0, paneOut[i].y);
    float square = dot(facing, toSun);
    if (square < 0.02) continue;
    vec3 hit = vPlace - toSun * (dot(vPlace - paneAt[i], facing) / square) - paneAt[i];
    if (abs(dot(hit, vec3(facing.z, 0.0, -facing.x))) < paneOut[i].z && abs(hit.y) < paneOut[i].w) discard;
  }`);
  };
  material.customProgramCacheKey = () => 'sun-window-mask';
  return material;
}

export interface SunRig {
  panes: Pane[];
  look: { background: THREE.Color; exposure: number; reflections: number };
  /** `toSun` is a unit vector in room axes, or null when the room's direction is not known. */
  update(toSun: [number, number, number] | null, altitude: number): void;
  dispose(): void;
}

export function createSunRig(scene: THREE.Scene, root: THREE.Object3D, studio: FinishStudio): SunRig {
  root.updateMatrixWorld(true);
  const panes = findPanes(root);
  const reach = Math.max(new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).length() * 0.55, 4);
  const group = new THREE.Group();
  group.name = 'sun-tool';

  // The same kinds and number of lights as the finish studio's, so no material has to be compiled again.
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 0.5, reach * 3 + 1);
  sun.shadow.normalBias = 0.02;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 2;
  const sky = new THREE.AmbientLight();
  const glow = new THREE.DirectionalLight();
  const mean = panes.reduce((sum, p) => sum.add(new THREE.Vector3(p.out[0], 0, p.out[1])), new THREE.Vector3());
  glow.position.copy(mean.lengthSq() > 0.01 ? mean.normalize().setY(1.4) : mean.set(0.3, 1, 0.4)).multiplyScalar(6);
  const lamps = studio.lights.children.filter((l): l is THREE.PointLight => (l as THREE.PointLight).isPointLight).map((own) => {
    const light = new THREE.PointLight('#ffd2a1', 0, own.distance, own.decay);
    light.position.copy(own.position);
    return { light, full: LAMPS[own.name] ?? 3 };
  });

  const toSun = new THREE.Vector3(0, 1, 0);
  const depth = windowMask(panes, toSun);
  const mask = new THREE.Mesh(new THREE.PlaneGeometry(reach * 3, reach * 3), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
  mask.customDepthMaterial = depth;
  mask.castShadow = true;
  mask.frustumCulled = false;
  group.add(sky, sun, glow, mask, ...lamps.map((l) => l.light));
  scene.add(group);
  const studioLightsShown = studio.lights.visible;
  studio.lights.visible = false;

  // The glass wears a copy while the tool is open; the studio's own material is never touched.
  const copies = new Map<THREE.Material, THREE.Material>();
  const worn = glassMeshes(root).map((mesh) => {
    const own = mesh.material;
    const copy = (m: THREE.Material) => {
      if (!GLASS.test(m.name)) return m;
      if (!copies.has(m)) copies.set(m, m.clone());
      return copies.get(m)!;
    };
    mesh.material = Array.isArray(own) ? own.map(copy) : copy(own);
    return { mesh, own };
  });

  const look = { background: new THREE.Color(), exposure: 1, reflections: 0.3 };
  return {
    panes,
    look,
    update(direction, altitude) {
      const l = lightFor(altitude);
      if (direction) toSun.fromArray(direction);
      // Near the horizon the light would sit level with the floor; its strength is already nil there.
      if (toSun.y < 0.004) toSun.setY(0.004).normalize();
      sun.position.copy(toSun).multiplyScalar(reach * 1.8);
      sun.color.set(l.sun);
      sun.intensity = direction ? l.sunPower : 0;
      mask.position.copy(toSun).multiplyScalar(reach * 1.8 - 0.8);
      mask.lookAt(0, 0, 0);
      const through = direction ? panes.reduce((sum, p) => sum + Math.max(0, p.out[0] * toSun.x + p.out[1] * toSun.z) * p.halfWidth * p.halfHeight * 4, 0) : 0;
      sky.color.set(l.sky);
      // Sun on the floor lights the rest of the room a little as well.
      sky.intensity = l.skyPower * 1.5 + Math.min(0.25, through * l.sunPower * 0.012);
      glow.color.set(l.sky);
      glow.intensity = l.skyPower * 1.3;
      for (const { light, full } of lamps) light.intensity = full * l.lamps;
      for (const copy of copies.values()) {
        const m = copy as THREE.MeshStandardMaterial;
        if (!m.isMeshStandardMaterial) continue;
        m.color.set(l.glass);
        m.emissive.set(l.glass);
        m.emissiveIntensity = l.glow;
      }
      look.background.set(l.back);
      look.exposure = l.exposure;
      look.reflections = l.reflections;
    },
    dispose() {
      for (const { mesh, own } of worn) mesh.material = own;
      for (const copy of copies.values()) copy.dispose();
      studio.lights.visible = studioLightsShown;
      scene.remove(group);
      sun.dispose();
      glow.dispose();
      for (const { light } of lamps) light.dispose();
      mask.geometry.dispose();
      mask.material.dispose();
      depth.dispose();
    },
  };
}
