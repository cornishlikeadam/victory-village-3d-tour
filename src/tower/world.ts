// The see-through building as one three.js group, plus the camera poses that
// ride up it, dive into a floor and walk its hall. Plain three.js: the React
// wrapper (TowerScene.tsx) only feeds it numbers and asks for frames.
import { LIMITS, type Look } from './orbit';
import * as THREE from 'three';
import { walkPose, type BuildingLayout, type FloorLayout, type PlacedRoom } from './layout';
import type { BakedRoom } from './models';
import { holds } from './commons';
import { facadeBars, makeBlinds, makeCommons } from './commonScenery';
import { makeNeighborhood } from './neighborhood';
import { makeRoomMaterial, type TowerUniforms } from './roomMaterial';
import {
  FLOOR_STEP, HALL_HEIGHT, REAL_STEP, ROOM_HEIGHT, bars, disposeTree, emptyRoomEdges, floorY, frameBars, glazingGeometry, hallFloorGeometry,
  makeGarage, makeGlass, makeGround, makeHall, makeSky, makeTunnel, slabGeometry, type HallScenery,
} from './scenery';

export interface CameraPose { position: THREE.Vector3; look: THREE.Vector3; fov: number }
export type Picked = { kind: 'room'; floor: number; roomId: string } | { kind: 'floor'; floor: number } | { kind: 'common'; floor: number; placeId: string };

interface FloorParts {
  group: THREE.Group;
  /** Materials whose opacity drops as the floor is cleared out of the way. */
  slab: THREE.MeshStandardMaterial;
  finish: THREE.MeshStandardMaterial;
  garage?: THREE.MeshStandardMaterial;
  frame: THREE.MeshStandardMaterial;
  glass: THREE.ShaderMaterial;
  empty?: THREE.LineBasicMaterial;
  /** Lobbies, common rooms and the ground outside, seen from above. */
  commons?: THREE.Group;
  outline: THREE.LineBasicMaterial;
}

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const EYE = 1.66;

export class TowerWorld {
  readonly root = new THREE.Group();
  readonly uniforms: TowerUniforms = { uRide: { value: 0 }, uFocus: { value: 0 }, uGlow: { value: 0.62 } };
  private floors: FloorParts[] = [];
  private roomMeshes: { mesh: THREE.InstancedMesh; type: string }[] = [];
  private toMetres = new Map<string, THREE.Matrix4>();
  private hall?: { index: number; scenery: HallScenery };
  private tunnel: THREE.Group;
  private cab?: THREE.Object3D;
  private spot: THREE.LineLoop;
  private anyPicked = false;
  private picked = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#8fe3ff', transparent: true, depthTest: false }));
  private shown = '';
  private inHall = false;

  /** Real mode only: the full rooms and hall of each floor that has been visited. */
  private indoors = new Map<number, THREE.Group>();

  /** `real` stands the floors at their true height, with walls outside; otherwise they are pulled apart to look in. */
  /** `real` puts floors at their true height. `shut` closes every apartment, for the cameras. */
  constructor(readonly layout: BuildingLayout, readonly real = false, readonly shut = false) {
    this.root.add(makeSky(), makeNeighborhood(layout), makeGround(layout));
    layout.floors.forEach((floor, index) => this.addFloor(floor, index));
    this.addLift();
    this.tunnel = makeTunnel(layout.hallWidth);
    this.tunnel.visible = false;
    this.root.add(this.tunnel);

    const sun = new THREE.DirectionalLight('#ffb488', 1.5);
    sun.position.set(-60, 42, -40);
    const fill = new THREE.DirectionalLight('#8ea6d8', 0.55);
    fill.position.set(40, 60, 70);
    this.root.add(sun, fill, real ? new THREE.HemisphereLight('#c3c8d8', '#8a7a6c', 1.7) : new THREE.HemisphereLight('#8c97b8', '#3a2c22', 0.8));

    this.spot = new THREE.LineLoop(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3)),
      new THREE.LineBasicMaterial({ color: '#ffc27a', transparent: true, depthTest: false }),
    );
    this.spot.visible = false;
    this.spot.renderOrder = 8;
    this.root.add(this.spot);
    this.picked.visible = false;
    this.picked.frustumCulled = false;
    this.picked.renderOrder = 7;
    this.root.add(this.picked);
  }

  /** Height of a floor in this world. */
  y(index: number) { return this.real ? index * REAL_STEP : floorY(index); }

  private addFloor(floor: FloorLayout, index: number) {
    const group = new THREE.Group();
    group.position.y = this.y(index);
    const slab = new THREE.MeshStandardMaterial({ color: '#8a8176', roughness: 0.92, transparent: true });
    const finish = new THREE.MeshStandardMaterial({ color: '#6f675e', roughness: 0.96, transparent: true });
    const frame = new THREE.MeshStandardMaterial({ color: '#2a2521', roughness: 0.5, metalness: 0.5, transparent: true });
    const glass = makeGlass();
    const slabShape = slabGeometry(floor);
    const outline = new THREE.LineBasicMaterial({ color: '#e8c9a0', transparent: true });
    const carpet = new THREE.Mesh(hallFloorGeometry(this.layout, floor), finish);
    carpet.position.y = 0.02;
    const panes = new THREE.Mesh(glazingGeometry(floor), glass);
    panes.renderOrder = 4;
    group.add(new THREE.Mesh(slabShape, slab), carpet, bars(frameBars(floor), frame), panes, new THREE.LineSegments(new THREE.EdgesGeometry(slabShape, 30), outline));
    const parts: FloorParts = { group, slab, finish, frame, glass, outline };
    const empties = floor.rooms.filter((r) => r.source === 'empty');
    if (empties.length) {
      parts.empty = new THREE.LineBasicMaterial({ color: '#8fa3b0', transparent: true });
      group.add(new THREE.LineSegments(emptyRoomEdges(empties), parts.empty));
    }
    // Level 1 is storage under the deck on the plans, so the painted bays start at level 2.
    if (this.layout.garage && floor.level > 1) {
      const deck = makeGarage(this.layout.garage);
      parts.garage = deck.material as THREE.MeshStandardMaterial;
      group.add(deck);
    }
    if (this.real) {
      const { piers, bands } = facadeBars(floor, REAL_STEP);
      const stone = new THREE.MeshStandardMaterial({ color: '#b5a68e', roughness: 0.9 });
      group.add(bars([...piers, ...bands], stone));
      outline.visible = false;
      if (this.shut) group.add(makeBlinds(floor));
    } else {
      parts.commons = makeCommons(this.layout, floor, 'open');
      group.add(parts.commons);
    }
    this.floors.push(parts);
    this.root.add(group);
  }

  private addLift() {
    const at = this.layout.lift;
    if (!at || this.real) return;
    const top = this.y(this.layout.floors.length - 1) + ROOM_HEIGHT;
    const glass = makeGlass();
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(2.6, top, 2.6).translate(0, top / 2, 0), glass);
    shaft.position.set(at[0], 0, at[1]);
    shaft.renderOrder = 5;
    const rails = [-1, 1].flatMap((x) => [-1, 1].map((z) => [at[0] + x * 1.3, top / 2, at[1] + z * 1.3, 0.08, top, 0.08]));
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.3, 2.1).translate(0, 1.2, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.2, 0.72) }));
    cab.position.set(at[0], 0, at[1]);
    this.cab = cab;
    this.root.add(shaft, cab, bars(rails, new THREE.MeshStandardMaterial({ color: '#3a322b', roughness: 0.4, metalness: 0.6 })));
  }

  /** Add the baked rooms once they have downloaded. */
  setModels(models: Map<string, BakedRoom>) {
    for (const [type, baked] of models) {
      const copies = this.layout.floors.reduce((n, f) => n + f.rooms.filter((r) => r.type === type).length, 0);
      if (!copies) continue;
      this.toMetres.set(type, baked.toMetres);
      for (const part of ['solid', 'walls'] as const) {
        const geometry = baked[part];
        geometry.setAttribute('aRoom', new THREE.InstancedBufferAttribute(new Float32Array(copies * 2), 2));
        const mesh = new THREE.InstancedMesh(geometry, makeRoomMaterial(part, this.uniforms), copies);
        mesh.frustumCulled = false;
        mesh.renderOrder = part === 'walls' ? 3 : 0;
        this.roomMeshes.push({ mesh, type });
        this.root.add(mesh);
      }
    }
    this.shown = '';
  }

  get hasModels() { return this.roomMeshes.length > 0; }

  /** Only copies on visible floors are sent to the GPU. */
  private showFloors(visible: number[]) {
    const key = visible.join();
    if (key === this.shown) return;
    this.shown = key;
    const matrix = new THREE.Matrix4();
    const stand = new THREE.Matrix4();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    for (const { mesh, type } of this.roomMeshes) {
      const info = mesh.geometry.getAttribute('aRoom') as THREE.InstancedBufferAttribute;
      let n = 0;
      for (const index of visible) {
        for (const room of this.layout.floors[index].rooms) {
          if (room.type !== type) continue;
          stand.compose(new THREE.Vector3(room.originX, this.y(index), room.originZ), new THREE.Quaternion().setFromAxisAngle(up, room.yaw), one);
          mesh.setMatrixAt(n, matrix.multiplyMatrices(stand, this.toMetres.get(type)!));
          info.setXY(n, index, room.source === 'typical' ? 1 : room.source === 'estimate' ? 2 : 0);
          n += 1;
        }
      }
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      info.needsUpdate = true;
    }
    this.floors.forEach((f, i) => { f.group.visible = visible.includes(i); });
  }

  /**
   * ride: eased floor position. focus: 0 whole building, 1 one floor open.
   * hall: true once the camera is inside, when only that floor is drawn.
   */
  update(ride: number, focus: number, hall: boolean, index: number) {
    this.uniforms.uRide.value = ride;
    this.uniforms.uFocus.value = hall ? 1 : focus;
    this.uniforms.uGlow.value = hall ? 0.8 : 0.62;
    this.inHall = hall;
    this.picked.visible = this.anyPicked && !hall;
    const visible = this.layout.floors.map((_, i) => i).filter((i) => (hall ? i === index : true));
    this.floors.forEach((f, i) => {
      const cleared = hall ? 0 : focus * smooth(0.15, 0.85, i - ride);
      const beside = hall ? 0 : focus * smooth(0.3, 1, Math.abs(i - ride));
      f.slab.opacity = 1 - cleared * 0.97;
      f.slab.depthWrite = cleared < 0.5;
      f.finish.opacity = 1 - cleared;
      f.finish.visible = cleared < 0.98;
      if (f.garage) { f.garage.opacity = 1 - cleared; f.garage.visible = cleared < 0.98; }
      f.frame.opacity = 1 - cleared * 0.86;
      f.frame.depthWrite = cleared < 0.5;
      f.glass.uniforms.uAlpha.value = (hall ? 0.5 : 1) * (1 - cleared * 0.55);
      f.glass.uniforms.uWarm.value = 1 - beside * 0.8;
      f.outline.opacity = 0.16 + cleared * 0.2 + (1 - beside) * focus * 0.3;
      if (f.commons) f.commons.visible = !hall && cleared < 0.35;
      if (f.empty) f.empty.opacity = (1 - cleared * 0.8) * (0.75 - beside * 0.35);
    });
    // Rooms that have been cleared away completely need not be drawn at all.
    this.showFloors(visible);
    if (!hall && focus > 0.99) {
      for (const { mesh } of this.roomMeshes) {
        const info = mesh.geometry.getAttribute('aRoom') as THREE.InstancedBufferAttribute;
        let n = 0;
        while (n < info.count && n < this.copiesUpTo(ride + 0.85, mesh)) n += 1;
        mesh.count = n;
      }
    } else if (!hall) {
      for (const { mesh } of this.roomMeshes) mesh.count = this.copiesUpTo(Infinity, mesh);
    }
    if (this.cab) this.cab.position.y = this.y(ride);
    if (this.cab) this.cab.visible = !hall;
  }

  private copiesUpTo(limit: number, mesh: THREE.InstancedMesh) {
    const type = this.roomMeshes.find((r) => r.mesh === mesh)!.type;
    return this.layout.floors.reduce((n, f, i) => n + (i <= limit ? f.rooms.filter((r) => r.type === type).length : 0), 0);
  }

  showHall(index: number | null) {
    if (this.hall && this.hall.index !== index) {
      this.root.remove(this.hall.scenery.group);
      disposeTree(this.hall.scenery.group);
      this.hall = undefined;
    }
    if (index === null || this.hall) return;
    const scenery = makeHall(this.layout, this.layout.floors[index]);
    scenery.group.add(makeCommons(this.layout, this.layout.floors[index], 'full'));
    scenery.group.position.y = this.y(index);
    this.hall = { index, scenery };
    this.root.add(scenery.group);
  }

  /**
   * Real mode: draw from a point on one floor. Outdoors the whole building shows;
   * indoors only that floor does, which is all a person in a hall can see.
   */
  standOn(index: number, outdoors: boolean) {
    this.uniforms.uRide.value = index;
    this.uniforms.uFocus.value = 0;
    this.uniforms.uGlow.value = 0.8;
    this.inHall = true;
    this.indoor(index);
    if (outdoors) this.indoor(0);
    this.showFloors(outdoors ? this.layout.floors.map((_, i) => i) : [index]);
    this.indoors.forEach((group, i) => { group.visible = i === index || (outdoors && i === 0); });
    for (const f of this.floors) f.glass.uniforms.uAlpha.value = outdoors ? 0.85 : 0.5;
  }

  private indoor(index: number) {
    if (this.indoors.has(index)) return;
    const floor = this.layout.floors[index];
    const { group } = makeHall(this.layout, floor);
    group.children[group.children.length - 1].visible = false;
    group.add(makeCommons(this.layout, floor, 'full'));
    group.position.y = this.y(index);
    this.indoors.set(index, group);
    this.root.add(group);
  }

  setHallVisible(visible: boolean) { if (this.hall) this.hall.scenery.group.visible = visible; }

  /** Light the mat in front of the door you have reached. */
  markDoor(room: PlacedRoom | undefined) {
    const marker = this.hall?.scenery.marker;
    if (!marker) return;
    marker.visible = Boolean(room);
    if (!room) return;
    marker.position.x = room.door[0] + room.front[0] * 0.55;
    marker.position.z = room.door[1] + room.front[1] * 0.55;
    marker.scale.set(room.front[0] ? 1.5 : 1.9, 1, room.front[0] ? 1.9 : 1.5);
  }

  /** Outline one room, for hover and for the room picked in the list. */
  markRoom(index: number, room: PlacedRoom | undefined) {
    this.spot.visible = Boolean(room);
    if (!room) return;
    this.spot.position.set(room.x, this.y(index) + 0.08, room.z);
    this.spot.scale.set(room.width - 0.1, 1, room.depth - 0.1);
  }

  /** Outline every room somebody is about to write to, on whichever floors they are. */
  markPicked(ids: string[]) {
    const wanted = new Set(ids), points: number[] = [];
    this.layout.floors.forEach((f, i) => f.rooms.forEach((r) => {
      if (!wanted.has(r.id)) return;
      const [x, z, y] = [r.width / 2 - 0.08, r.depth / 2 - 0.08, this.y(i) + 0.1], top = y + ROOM_HEIGHT - 0.3;
      const ring: [number, number][] = [[-x, -z], [x, -z], [x, z], [-x, z]];
      ring.forEach(([ax, az], k) => {
        const [bx, bz] = ring[(k + 1) % 4];
        for (const h of [y, top]) points.push(r.x + ax, h, r.z + az, r.x + bx, h, r.z + bz);
        points.push(r.x + ax, y, r.z + az, r.x + ax, top, r.z + az);
      });
    }));
    this.picked.geometry.dispose();
    this.picked.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    this.anyPicked = points.length > 0;
    this.picked.visible = this.anyPicked && !this.inHall;
  }

  /** Line the rings of light up with the hall the visitor is about to enter. */
  setTunnel(index: number, stop: number, strength: number) {
    this.tunnel.visible = strength > 0.01;
    if (!this.tunnel.visible) return;
    const { mouth, heading } = this.hallMouth(index, stop);
    this.tunnel.position.set(mouth.x, this.y(index), mouth.z);
    this.tunnel.rotation.y = heading;
    const mesh = this.tunnel.children[0] as THREE.InstancedMesh;
    (mesh.material as THREE.MeshBasicMaterial).opacity = strength;
  }

  /** Where the straight line behind a door leaves the building. */
  private hallMouth(index: number, stop: number) {
    const pose = walkPose(this.layout.floors[index], stop);
    const dir = new THREE.Vector3(Math.sin(pose.heading), 0, Math.cos(pose.heading));
    const at = new THREE.Vector3(pose.at[0], 0, pose.at[1]);
    const outX = dir.x > 0.1 ? at.x + this.layout.halfWidth : dir.x < -0.1 ? this.layout.halfWidth - at.x : Infinity;
    const outZ = dir.z > 0.1 ? at.z + this.layout.halfDepth : dir.z < -0.1 ? this.layout.halfDepth - at.z : Infinity;
    const back = Math.max(2, Math.min(outX, outZ));
    return { mouth: at.clone().addScaledVector(dir, -back), heading: pose.heading, dir };
  }

  /* ---------- camera ---------- */

  azimuth(ride: number, turn: number) { return 0.62 + ride * 0.16 + turn; }

  /**
   * Riding the building. `look` is the visitor's own turn, tilt, zoom and slide.
   * The distance does not depend on the turn, so going around never moves the building closer or further.
   */
  towerPose(ride: number, focus: number, look: Look, aspect: number): CameraPose {
    const { halfWidth, halfDepth } = this.layout;
    const fov = 36;
    const tan = Math.tan((fov * Math.PI) / 360);
    const azimuth = this.azimuth(ride, look.turn);
    const level = THREE.MathUtils.lerp(0.25, 0.56, focus);
    const elevation = THREE.MathUtils.clamp(level + look.tilt, 0.05, 1.4);
    // Wide enough for the corners as they swing past; a phone may crop them.
    const across = Math.hypot(halfWidth, halfDepth);
    const toward = Math.sin(0.62) * halfWidth + Math.cos(0.62) * halfDepth;
    const crop = THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.62, 1, (aspect - 0.7) / 0.7), 0.62, 1);
    const height = (this.layout.floors.length - 1) * FLOOR_STEP + ROOM_HEIGHT;
    const wide = (across * crop) / (tan * aspect);
    const tall = THREE.MathUtils.lerp((height * 0.62) / tan, (toward * Math.sin(0.56) + 7) / tan, focus);
    const framed = Math.max(wide, tall) * THREE.MathUtils.lerp(1.02, 0.98, focus) + toward * 0.3;
    // A short, wide screen starts close already: spread the zoom so its nearest view still stays outside the glass.
    const nearest = Math.min(framed, Math.max(framed / LIMITS.outside.zoom[1], toward * THREE.MathUtils.lerp(1.2, 0.75, focus)));
    const reach = Math.log(framed / nearest) / Math.log(LIMITS.outside.zoom[1]);
    const distance = framed / (look.zoom > 1 ? look.zoom ** reach : look.zoom);
    const target = new THREE.Vector3(look.panX, THREE.MathUtils.lerp(height * 0.46, this.y(ride) + 0.6, focus), look.panZ);
    const away = new THREE.Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));
    // Slid to the far side, the same distance would end indoors: step back until the camera is past the glass.
    const past = (from: number, to: number, half: number) => (Math.abs(to) < 1e-4 ? Infinity : (Math.sign(to) * half - from) / to);
    const glass = Math.min(past(target.x, away.x, halfWidth + 4), past(target.z, away.z, halfDepth + 4), (height + 4 - target.y) / away.y);
    const position = away.multiplyScalar(Math.max(distance, glass * (1 - focus))).add(target);
    position.y = Math.max(position.y, 1.5);
    return { position, look: target, fov };
  }

  /** Standing in the hall just short of a door, turned toward the room. */
  hallPose(index: number, stop: number, own: Look, aspect: number): CameraPose {
    const pose = walkPose(this.layout.floors[index], stop);
    const narrow = THREE.MathUtils.clamp((1.5 - aspect) / 0.9, 0, 1);
    let back = THREE.MathUtils.lerp(2.9, 3.6, narrow);
    const dir = new THREE.Vector3(Math.sin(pose.heading), 0, Math.cos(pose.heading));
    const left = new THREE.Vector3(Math.cos(pose.heading), 0, -Math.sin(pose.heading));
    // Lean to the far wall, so more of the room shows.
    const beside = new THREE.Vector3(pose.at[0], this.y(index) + EYE, pose.at[1]).addScaledVector(left, -pose.side * this.layout.hallWidth * 0.26);
    // Step back only as far as the hall goes: behind the first door there can be a stair or a lobby wall.
    const floor = this.layout.floors[index];
    const walls = [...floor.closed, ...floor.commons.filter((c) => !c.outdoor).flatMap((c) => c.rects)];
    const clear = (d: number) => !walls.some((r) => holds(r, beside.x - dir.x * d, beside.z - dir.z * d, -0.25));
    if (clear(0)) for (let d = 0.2; d <= back; d += 0.1) if (!clear(d)) { back = d - 0.1; break; }
    const position = beside.addScaledVector(dir, -back);
    const yaw = pose.heading + pose.side * THREE.MathUtils.lerp(0.52, 0.56, narrow) + own.turn;
    const look = position.clone().add(new THREE.Vector3(Math.sin(yaw) * 6, -0.62 - Math.tan(own.tilt) * 6, Math.cos(yaw) * 6));
    return { position, look, fov: THREE.MathUtils.lerp(56, 66, narrow) / own.zoom };
  }

  /** From riding the building to standing in the hall, 0 to 1, through the rings of light. */
  divePose(t: number, from: CameraPose, index: number, stop: number, own: Look, aspect: number): CameraPose {
    const to = this.hallPose(index, stop, own, aspect);
    if (t >= 1) return to;
    if (t <= 0) return from;
    const { mouth, dir } = this.hallMouth(index, stop);
    const y = this.y(index) + EYE;
    const outer = mouth.clone().addScaledVector(dir, -34).setY(y + 5.5);
    const near = mouth.clone().addScaledVector(dir, -14).setY(y + 0.2);
    const inside = to.position.clone().addScaledVector(dir, -Math.min(6, to.position.distanceTo(near) * 0.4)).setY(y);
    const path = new THREE.CatmullRomCurve3([from.position, outer, near, inside, to.position], false, 'centripetal');
    const ahead = new THREE.CatmullRomCurve3([
      from.look, mouth.clone().setY(y), mouth.clone().addScaledVector(dir, 10).setY(y), to.position.clone().addScaledVector(dir, 6).setY(y - 0.2), to.look,
    ], false, 'centripetal');
    return { position: path.getPoint(t), look: ahead.getPoint(t), fov: THREE.MathUtils.lerp(from.fov, to.fov, t) + Math.sin(Math.PI * t) ** 2 * 24 };
  }

  /** Through the door and into the room. */
  enterPose(t: number, from: CameraPose, index: number, room: PlacedRoom): CameraPose {
    const y = this.y(index) + 1.5;
    const door = new THREE.Vector3(room.door[0], y, room.door[1]);
    const inward = new THREE.Vector3(-room.front[0], 0, -room.front[1]);
    const end = door.clone().addScaledVector(inward, 1.1);
    const path = new THREE.CatmullRomCurve3([from.position, door.clone().addScaledVector(inward, -0.9), end], false, 'centripetal');
    return { position: path.getPoint(t), look: from.look.clone().lerp(end.clone().addScaledVector(inward, 5), smooth(0, 0.7, t)), fov: from.fov + 10 * t };
  }

  /* ---------- picking ---------- */

  pick(ray: THREE.Ray, ride: number, focus: number, index: number): (Picked & { distance: number }) | null {
    const box = new THREE.Box3();
    const hit = new THREE.Vector3();
    let best: { picked: Picked; distance: number } | null = null;
    this.layout.floors.forEach((floor, i) => {
      if (this.inHall && i !== index) return;
      // A floor that has been cleared away is glass; look through it.
      if (!this.inHall && focus > 0.5 && i > ride + 0.5) return;
      const y = this.y(i);
      for (const room of floor.rooms) {
        box.min.set(room.x - room.width / 2, y, room.z - room.depth / 2);
        box.max.set(room.x + room.width / 2, y + (this.inHall ? HALL_HEIGHT : 1.6), room.z + room.depth / 2);
        if (!ray.intersectBox(box, hit)) continue;
        const distance = hit.distanceTo(ray.origin);
        if (!best || distance < best.distance) best = { picked: { kind: 'room', floor: i, roomId: room.id }, distance };
      }
      for (const c of floor.commons) {
        // On foot the floor and the doors decide; shared rooms are simply walked into.
        if (this.real || c.kind === 'stair' || c.kind === 'elevator' || (c.outdoor && this.inHall)) continue;
        for (const r of c.rects) {
          box.min.set(r.x0, y, r.z0);
          box.max.set(r.x1, y + (this.inHall ? HALL_HEIGHT : c.outdoor ? 0.1 : 1.05), r.z1);
          if (!ray.intersectBox(box, hit)) continue;
          if (this.inHall && box.containsPoint(ray.origin)) continue;
          // In a hall a door wins over the shared room it stands beside.
          const distance = hit.distanceTo(ray.origin) + (this.inHall ? 1.5 : 0);
          if (!best || distance < best.distance) best = { picked: { kind: 'common', floor: i, placeId: c.id }, distance };
        }
      }
      if (this.inHall) return;
      box.min.set(-this.layout.halfWidth, y - 0.4, -this.layout.halfDepth);
      box.max.set(this.layout.halfWidth, y + 0.02, this.layout.halfDepth);
      if (ray.intersectBox(box, hit)) {
        const distance = hit.distanceTo(ray.origin);
        if (!best || distance < best.distance) best = { picked: { kind: 'floor', floor: i }, distance };
      }
    });
    const found = best as { picked: Picked; distance: number } | null;
    return found && { ...found.picked, distance: found.distance };
  }

  dispose() {
    disposeTree(this.root);
    this.root.clear();
  }
}
