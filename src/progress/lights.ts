// The buildings at night, drawn as rooms of light: one block for each room, in its
// real place on its floor. Light enough to show all three buildings on a phone.
// Plain three.js; LightStage.tsx feeds it levels and asks for frames.
import * as THREE from 'three';
import type { JourneyBuilding } from '../lib/journey';
import type { BuildingLayout, PlacedRoom } from '../tower/layout';
import { disposeTree, glazingGeometry, makeGround, slabGeometry } from '../tower/scenery';
import type { RoomState } from './progress';

const STEP = 3.5;
const TALL = 2.75;
/** Space between two buildings when all three stand together. */
const APART = 16;

/** Colour and strength of each state. Strength also tells them apart without colour. */
const LIGHT: Record<RoomState, [number, number, number, number]> = {
  checked: [1, 0.94, 0.86, 1.7],
  model: [1, 0.5, 0.13, 1],
  picture: [0.2, 0.42, 1, 0.75],
  plan: [1, 0.075, 0.045, 0.6],
  none: [0.4, 0.46, 0.6, 0.02],
};
/** The same colours for the page's own legend and bars, dark enough to stand on white. */
export const STATE_COLOUR: Record<RoomState, string> = { checked: '#1d1d1f', model: '#ff9f2e', picture: '#6f97f5', plan: '#ff5a4d', none: '#c7c7cc' };

export interface Stand { building: JourneyBuilding; x: number; z: number; layout: BuildingLayout }
interface Slot { id: string; room: PlacedRoom; stand: Stand; floor: number }

const VERTEX = `
attribute vec3 aSize;
attribute vec4 aLight;
attribute float aShow;
varying vec3 vAt; varying vec3 vSize; varying vec3 vN; varying vec3 vView; varying vec4 vLight; varying float vShow;
void main() {
  vAt = position * aSize; vSize = aSize; vLight = aLight; vShow = aShow;
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normal; vView = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const FRAGMENT = `
varying vec3 vAt; varying vec3 vSize; varying vec3 vN; varying vec3 vView; varying vec4 vLight; varying float vShow;
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float line(float at, float half_, float soft) { return 1.0 - smoothstep(half_, half_ + soft, abs(at)); }
void main() {
  if (vShow < 0.999 && vShow <= noise(gl_FragCoord.xy)) discard;
  vec3 n = normalize(vN);
  float facing = abs(dot(n, normalize(vView)));
  float soft = 0.02 + fwidth(vAt.x) + fwidth(vAt.y) + fwidth(vAt.z);
  vec3 light = vLight.rgb * vLight.a;
  vec3 c;
  if (abs(n.y) > 0.5) {
    // From above: the lamp in the middle of the room and the walls around it.
    vec2 half_ = vSize.xz * 0.5;
    vec2 q = vAt.xz / half_;
    float pool = exp(-dot(q, q) * 1.15);
    vec2 edge = half_ - abs(vAt.xz);
    float wall = 1.0 - smoothstep(0.10, 0.10 + soft, min(edge.x, edge.y));
    c = vec3(0.012, 0.013, 0.020) + light * (0.05 + 0.80 * pool * pool);
    c = mix(c, light * 0.30 + vec3(0.030, 0.031, 0.042), wall);
  } else {
    // From the side: tall windows with thin frames, brighter toward the ceiling lamp.
    float along = abs(n.x) > 0.5 ? vAt.z : vAt.x;
    float width = abs(n.x) > 0.5 ? vSize.z : vSize.x;
    float panes = max(1.0, floor(width / 1.7));
    float cell = (fract((along / width + 0.5) * panes) - 0.5) * width / panes;
    float pane = line(cell, width / panes * 0.5 - 0.16, soft) * smoothstep(0.28, 0.28 + soft, vAt.y) * (1.0 - smoothstep(vSize.y - 0.34, vSize.y - 0.34 + soft, vAt.y));
    // Far away the frames are thinner than a pixel, so they melt into an even glow.
    pane = mix(pane, 0.72, smoothstep(0.5, 1.6, soft));
    float up = vAt.y / vSize.y;
    c = vec3(0.012, 0.013, 0.020) + light * 0.04;
    c += pane * (light * (0.22 + 0.95 * up * up) + vec3(0.012, 0.017, 0.030));
  }
  // A checked room shines like the pearl on its card.
  vec3 pearl = 0.72 + 0.28 * cos(6.2832 * (facing * 1.3 + (vAt.x + vAt.z) * 0.05 + vec3(0.0, 0.33, 0.67)));
  c *= mix(vec3(1.0), pearl, smoothstep(1.15, 1.6, vLight.a));
  // Rolls off softly instead of the scene's film curve, which would bleach the colours that carry the meaning.
  gl_FragColor = vec4(1.0 - exp(-c * 1.5), 1.0);
  #include <colorspace_fragment>
}`;

/** A soft halo over each lit room, so the glow spills like it does at night. */
const HALO_VERTEX = `
attribute vec4 aLight; attribute float aShow; attribute float aWide; uniform float uHigh; varying vec3 vGlow;
void main() {
  vGlow = aLight.rgb * aLight.a * aShow;
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * at;
  gl_PointSize = min(420.0, aWide * uHigh * projectionMatrix[1][1] / -at.z);
}`;
const HALO_FRAGMENT = `
varying vec3 vGlow;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float f = max(0.0, 1.0 - d);
  gl_FragColor = vec4(vGlow * f * f * 0.105, 1.0);
}`;

export interface LightWish { state: RoomState; /** Off until the replay reaches it. */ on: boolean; /** null: no question asked. */ match: boolean | null }

export class LightVillage {
  readonly root = new THREE.Group();
  readonly stands: Stand[] = [];
  private slots: Slot[] = [];
  private index = new Map<string, number>();
  private mesh: THREE.InstancedMesh;
  private light: THREE.InstancedBufferAttribute;
  private show: THREE.InstancedBufferAttribute;
  private want: Float32Array;
  private wantShow: Float32Array;
  /** Seconds each room waits before its first light. */
  private wait: Float32Array;
  private floors: { group: THREE.Group; stand: Stand; floor: number; glass: THREE.MeshBasicMaterial; edge: THREE.LineBasicMaterial; slab: THREE.MeshBasicMaterial }[] = [];
  private mark: THREE.LineSegments;
  private halo: THREE.ShaderMaterial;

  /** `deep` stands the buildings one behind the other, for a tall screen. */
  constructor(layouts: BuildingLayout[], deep: boolean, intro: boolean) {
    let at = 0;
    for (const layout of layouts) {
      const half = deep ? layout.halfDepth : layout.halfWidth;
      at += half;
      this.stands.push({ building: layout.building, layout, x: deep ? 0 : at, z: deep ? at : 0 });
      at += half + APART;
    }
    const middle = (at - APART) / 2;
    for (const stand of this.stands) {
      if (deep) stand.z -= middle; else stand.x -= middle;
      const ground = makeGround(stand.layout);
      (ground.material as THREE.MeshBasicMaterial).color.setScalar(0.5);
      ground.position.set(stand.x, -0.42 - this.stands.indexOf(stand) * 0.02, stand.z);
      this.root.add(ground);
      stand.layout.floors.forEach((floor, i) => {
        const group = new THREE.Group();
        group.position.set(stand.x, i * STEP, stand.z);
        const shape = slabGeometry(floor);
        const slab = new THREE.MeshBasicMaterial({ color: '#15151b' });
        const edge = new THREE.LineBasicMaterial({ color: '#8f93a8', transparent: true, opacity: 0.4 });
        const glass = new THREE.MeshBasicMaterial({ color: '#8fa0c8', transparent: true, opacity: 0.045, depthWrite: false, side: THREE.DoubleSide });
        // The glazing is drawn for the taller explorer floors.
        const panes = glazingGeometry(floor);
        panes.computeBoundingBox();
        panes.scale(1, (STEP - 0.4) / Math.max(1, panes.boundingBox!.max.y), 1);
        group.add(new THREE.Mesh(shape, slab), new THREE.Mesh(panes, glass), new THREE.LineSegments(new THREE.EdgesGeometry(shape, 30), edge));
        this.floors.push({ group, stand, floor: i, glass, edge, slab });
        this.root.add(group);
        for (const room of floor.rooms) { this.index.set(room.id, this.slots.length); this.slots.push({ id: room.id, room, stand, floor: i }); }
      });
    }

    const n = this.slots.length;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const size = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.light = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.show = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1);
    this.light.setUsage(THREE.DynamicDrawUsage);
    this.want = new Float32Array(n * 4);
    this.wantShow = new Float32Array(n).fill(1);
    this.wait = new Float32Array(n);
    box.setAttribute('aSize', size);
    box.setAttribute('aLight', this.light);
    box.setAttribute('aShow', this.show);
    this.mesh = new THREE.InstancedMesh(box, new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT }), n);
    this.mesh.frustumCulled = false;
    const matrix = new THREE.Matrix4();
    const middles = new Float32Array(n * 3);
    const wide = new Float32Array(n);
    this.slots.forEach(({ room, stand, floor }, i) => {
      const w = Math.max(1, room.width - 0.4), d = Math.max(1, room.depth - 0.4);
      size.setXYZ(i, w, TALL, d);
      matrix.makeScale(w, TALL, d).setPosition(stand.x + room.x, floor * STEP + 0.06, stand.z + room.z);
      this.mesh.setMatrixAt(i, matrix);
      middles.set([stand.x + room.x, floor * STEP + TALL * 0.6, stand.z + room.z], i * 3);
      wide[i] = Math.max(w, d) * 1.5;
      if (intro) this.wait[i] = 0.25 + (i / n) * 1.5;
    });
    this.root.add(this.mesh);

    const halos = new THREE.BufferGeometry();
    halos.setAttribute('position', new THREE.BufferAttribute(middles, 3));
    halos.setAttribute('aWide', new THREE.BufferAttribute(wide, 1));
    halos.setAttribute('aLight', this.light);
    halos.setAttribute('aShow', this.show);
    this.halo = new THREE.ShaderMaterial({ vertexShader: HALO_VERTEX, fragmentShader: HALO_FRAGMENT, uniforms: { uHigh: { value: 600 } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    const points = new THREE.Points(halos, this.halo);
    points.frustumCulled = false;
    points.renderOrder = 6;
    this.root.add(points);

    this.mark = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true }));
    this.mark.renderOrder = 9;
    this.mark.visible = false;
    this.root.add(this.mark);
  }

  setWishes(wishes: Map<string, LightWish>) {
    this.slots.forEach(({ id }, i) => {
      const wish = wishes.get(id);
      const [r, g, b, a] = LIGHT[wish?.state ?? 'none'];
      const level = !wish?.on ? 0.015 : wish.match === null ? a : wish.match ? Math.max(a, 0.5) * 1.35 : 0.03;
      this.want.set([r, g, b, level], i * 4);
    });
  }

  /** One building, and one floor of it, or everything. Floors above the open one step aside. */
  setFocus(building: JourneyBuilding | undefined, floor: number | undefined) {
    this.slots.forEach((slot, i) => { this.wantShow[i] = this.shown(slot.stand, slot.floor, building, floor) ? 1 : 0; });
    for (const f of this.floors) {
      const on = this.shown(f.stand, f.floor, building, floor);
      f.glass.visible = on; f.slab.visible = on;
      f.edge.opacity = on ? 0.4 : 0.1;
      f.group.visible = on || (f.stand.building === building);
    }
  }
  private shown(stand: Stand, floor: number, building?: JourneyBuilding, open?: number) {
    if (building && stand.building !== building) return false;
    return open === undefined || floor <= open;
  }

  setMark(id: string | null) {
    const slot = id ? this.slots[this.index.get(id) ?? -1] : undefined;
    this.mark.visible = Boolean(slot);
    if (!slot) return;
    this.mark.position.set(slot.stand.x + slot.room.x, slot.floor * STEP + 0.06, slot.stand.z + slot.room.z);
    this.mark.scale.set(slot.room.width, TALL + 0.1, slot.room.depth);
  }

  /** Ease every light toward its goal. true while something still changes. */
  step(dt: number, jump: boolean): boolean {
    let moving = false;
    const now = this.light.array as Float32Array;
    const k = jump ? 1 : 1 - Math.exp(-dt * 6);
    for (let i = 0; i < this.slots.length; i += 1) {
      if (!jump && this.wait[i] > 0) { this.wait[i] -= dt; moving = true; continue; }
      for (let c = i * 4; c < i * 4 + 4; c += 1) {
        const gap = this.want[c] - now[c];
        if (!gap) continue;
        if (Math.abs(gap) < 0.004) now[c] = this.want[c]; else { now[c] += gap * k; moving = moving || !jump; }
      }
      const seen = this.show.array as Float32Array;
      const gap = this.wantShow[i] - seen[i];
      if (gap) { if (Math.abs(gap) < 0.01 || jump) seen[i] = this.wantShow[i]; else { seen[i] += gap * k; moving = true; } }
    }
    this.light.needsUpdate = true;
    this.show.needsUpdate = true;
    return moving;
  }

  /** Half the height of the picture in real pixels, for the size of the halos. */
  setHeight(pixels: number) { this.halo.uniforms.uHigh.value = pixels / 2; }

  /** The boxes the camera should hold. */
  bounds(building?: JourneyBuilding, floor?: number): THREE.Box3[] {
    const boxes: THREE.Box3[] = [];
    for (const stand of this.stands) {
      if (building && stand.building !== building) continue;
      const top = floor ?? stand.layout.floors.length - 1;
      boxes.push(new THREE.Box3(new THREE.Vector3(stand.x - stand.layout.halfWidth, floor === undefined ? 0 : top * STEP, stand.z - stand.layout.halfDepth), new THREE.Vector3(stand.x + stand.layout.halfWidth, top * STEP + TALL, stand.z + stand.layout.halfDepth)));
    }
    return boxes;
  }

  pick(ray: THREE.Ray): string | null {
    const box = new THREE.Box3();
    const hit = new THREE.Vector3();
    let best: { id: string; far: number } | null = null;
    this.slots.forEach(({ id, room, stand, floor }, i) => {
      if (this.wantShow[i] < 0.5) return;
      const x = stand.x + room.x, z = stand.z + room.z, y = floor * STEP;
      box.min.set(x - room.width / 2, y, z - room.depth / 2);
      box.max.set(x + room.width / 2, y + TALL, z + room.depth / 2);
      if (!ray.intersectBox(box, hit)) return;
      const far = hit.distanceTo(ray.origin);
      if (!best || far < best.far) best = { id, far };
    });
    return (best as { id: string } | null)?.id ?? null;
  }

  dispose() { disposeTree(this.root); this.root.clear(); }
}
