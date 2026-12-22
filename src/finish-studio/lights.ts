// Six times of day and the lamp switches.
//
// None of the exported models contains a light fixture. Lamps are therefore
// *virtual*: a light source placed from geometry that does exist (the mirror,
// the shower, the kitchen counter) with no fixture drawn. If a future export
// adds meshes named Light_*, those are used instead and their emissive is
// switched too. `source` says which case applies, and the panel repeats it.
import * as THREE from 'three';
import type { LampId, LightRigId } from './state.ts';
import { boxCenter, clusterBoxes, meshIslands, nearestBox } from './surfaces.ts';

export interface LightRig {
  id: LightRigId;
  label: string;
  sky: string;
  ambient: { color: string; intensity: number };
  key: { color: string; intensity: number; position: [number, number, number] };
  fill: { color: string; intensity: number; position: [number, number, number] };
  /** Tint written onto the window-glass material. */
  window: string;
  /** Glow of that glass: low by day, visible after dark. */
  windowGlow: number;
  exposure: number;
  /** Strength of the soft reflection environment. */
  environment: number;
}

export const LIGHT_RIGS: LightRig[] = [
  {
    id: 'morning', label: 'Morning', sky: '#c9b99d', exposure: 1.05, environment: 0.34,
    ambient: { color: '#ffe6c4', intensity: 0.34 },
    key: { color: '#ffd9a8', intensity: 1.9, position: [6, 6, 4] },
    fill: { color: '#cfe0ea', intensity: 0.32, position: [-6, 4, -3] },
    window: '#bcd7e6', windowGlow: 0.12,
  },
  {
    id: 'noon', label: 'Noon', sky: '#d8d0c0', exposure: 1.05, environment: 0.42,
    ambient: { color: '#fff6e6', intensity: 0.5 },
    key: { color: '#fff4e0', intensity: 1.9, position: [4, 12, 6] },
    fill: { color: '#dfe8ee', intensity: 0.38, position: [-6, 6, -4] },
    window: '#cfe6f2', windowGlow: 0.12,
  },
  {
    id: 'cloudy', label: 'Cloudy', sky: '#a9a49a', exposure: 1.02, environment: 0.5,
    ambient: { color: '#e9e5da', intensity: 0.5 },
    key: { color: '#e8e4d8', intensity: 0.6, position: [2, 10, 5] },
    fill: { color: '#c7ccd0', intensity: 0.45, position: [-5, 5, -6] },
    window: '#aebcc4', windowGlow: 0.12,
  },
  {
    id: 'sunset', label: 'Sunset', sky: '#b97a55', exposure: 1.08, environment: 0.2,
    ambient: { color: '#ffd2a8', intensity: 0.3 },
    key: { color: '#ff9d5c', intensity: 2.1, position: [-6, 4, 3] },
    fill: { color: '#9a7a9e', intensity: 0.3, position: [5, 3, -5] },
    window: '#e8a06a', windowGlow: 0.12,
  },
  {
    id: 'dusk', label: 'Dusk', sky: '#5c4d61', exposure: 1.1, environment: 0.12,
    ambient: { color: '#c8b4d4', intensity: 0.26 },
    key: { color: '#b48ac0', intensity: 0.55, position: [-4, 3, 6] },
    fill: { color: '#6a7a9e', intensity: 0.18, position: [5, 4, -4] },
    window: '#7a6f9e', windowGlow: 0.55,
  },
  {
    id: 'night', label: 'Night', sky: '#161d28', exposure: 1.12, environment: 0.05,
    ambient: { color: '#9fb4d8', intensity: 0.14 },
    key: { color: '#8fa8d8', intensity: 0.28, position: [-3, 6, 4] },
    fill: { color: '#f3b562', intensity: 0.12, position: [4, 3, -2] },
    window: '#2a3a55', windowGlow: 0.55,
  },
];

export const lightRig = (id: LightRigId): LightRig => LIGHT_RIGS.find((r) => r.id === id) ?? LIGHT_RIGS[1];

export interface LampPlacement {
  id: LampId;
  label: string;
  /** model: fixture meshes named Light_* exist. virtual: no fixture in the model. */
  source: 'model' | 'virtual';
  positions: THREE.Vector3[];
  /** Metres. Keeps one bathroom's lamp out of the next room. */
  distance: number;
  intensity: number;
  fixtures: THREE.Mesh[];
}

export const LAMP_LABELS: Record<LampId, string> = { vanity: 'Vanity', bath: 'Shower', main: 'Kitchen' };
const LAMP_LIGHT: Record<LampId, { distance: number; intensity: number }> = {
  vanity: { distance: 3.2, intensity: 2.6 },
  bath: { distance: 3.4, intensity: 3.2 },
  main: { distance: 6.5, intensity: 7 },
};
/** Above the cut-away wall line, so the light falls into the room and the source stays out of frame. */
const CEILING = 2.15;
/** Two baths at most: every light costs time on a phone. */
const MAX_PER_LAMP = 2;

const FIXTURE = /^(light|lamp|fixture)[_ -]/i;
const fixtureLamp = (name: string): LampId => (/vanity|mirror|sconce/i.test(name) ? 'vanity' : /bath|shower/i.test(name) ? 'bath' : 'main');

export interface LampAnchors {
  mirrors: THREE.Box3[];
  showers: THREE.Box3[];
  counters: THREE.Box3[];
  floorY: number;
}

/** Place each lamp from real geometry. A lamp with nothing to anchor to is simply not offered. */
export function placeLamps(root: THREE.Object3D, anchors: LampAnchors): LampPlacement[] {
  const fixtures = new Map<LampId, THREE.Mesh[]>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !(FIXTURE.test(mesh.name) || FIXTURE.test(mesh.parent?.name ?? ''))) return;
    const id = fixtureLamp(`${mesh.name} ${mesh.parent?.name ?? ''}`);
    fixtures.set(id, [...(fixtures.get(id) ?? []), mesh]);
  });

  const vanities = anchors.mirrors.slice(0, MAX_PER_LAMP).map((mirror) => {
    const size = mirror.getSize(new THREE.Vector3());
    const position = boxCenter(mirror);
    // The mirror's thin axis is its facing axis; the counter below shows which side is the room.
    const axis = size.x < size.z ? 'x' : 'z';
    const counter = nearestBox(anchors.counters, position);
    const side = counter ? Math.sign(boxCenter(counter)[axis] - position[axis]) || 1 : 1;
    position[axis] += side * 0.28;
    position.y = mirror.max.y + 0.12;
    return position;
  });
  const showers = anchors.showers.slice(0, MAX_PER_LAMP).map((shower) => boxCenter(shower).setY(anchors.floorY + CEILING));
  // The kitchen counter is the one furthest from any mirror; a vanity top is always right beneath one.
  const kitchen = anchors.counters
    .map((box) => ({ box, away: Math.min(...anchors.mirrors.map((m) => boxCenter(m).distanceTo(boxCenter(box))), Infinity) }))
    .filter((c) => c.away > 0.9)
    .sort((a, b) => b.away - a.away)[0]?.box;

  const virtual: Record<LampId, THREE.Vector3[]> = {
    vanity: vanities,
    bath: showers,
    main: kitchen ? [boxCenter(kitchen).setY(anchors.floorY + CEILING)] : [],
  };
  const lamps: LampPlacement[] = [];
  for (const id of ['vanity', 'bath', 'main'] as LampId[]) {
    const own = fixtures.get(id) ?? [];
    const positions = own.length
      ? clusterBoxes(own.flatMap(meshIslands), 0.4).slice(0, MAX_PER_LAMP).map(boxCenter)
      : virtual[id];
    if (positions.length) lamps.push({ id, label: LAMP_LABELS[id], source: own.length ? 'model' : 'virtual', positions, fixtures: own, ...LAMP_LIGHT[id] });
  }
  return lamps;
}
