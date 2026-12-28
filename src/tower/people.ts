// Stylized camera-feed people: one articulated rig per walker, posed from the
// distance they have travelled so feet land with the stride instead of skating.
// Facing is +z; limb pivots hang down -y, so a forward swing is a negative
// rotation.x at the hip/shoulder and a knee bend is positive at the knee.
// Geometries and materials are shared across every figure and never disposed
// with a renderer; only the group hierarchy is per person.
import * as THREE from 'three';

export interface Person {
  group: THREE.Group;
  /** Pose the walk cycle for a total travelled distance in metres. */
  pose(distance: number): void;
}

const GEO = {
  torso: new THREE.CapsuleGeometry(0.155, 0.24, 4, 14),
  pelvis: new THREE.SphereGeometry(0.5, 14, 10),
  shoulderBar: new THREE.SphereGeometry(0.5, 14, 10),
  neck: new THREE.CylinderGeometry(0.042, 0.05, 0.1, 10),
  head: new THREE.SphereGeometry(0.115, 20, 16),
  hairCap: new THREE.SphereGeometry(0.124, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
  bun: new THREE.SphereGeometry(0.055, 12, 10),
  hairBack: new THREE.CapsuleGeometry(0.085, 0.17, 4, 12),
  upperArm: new THREE.CapsuleGeometry(0.05, 0.19, 4, 10),
  forearm: new THREE.CapsuleGeometry(0.042, 0.17, 4, 10),
  hand: new THREE.SphereGeometry(0.05, 12, 10),
  thigh: new THREE.CapsuleGeometry(0.07, 0.29, 4, 12),
  shin: new THREE.CapsuleGeometry(0.052, 0.28, 4, 10),
  shoe: new THREE.SphereGeometry(0.5, 14, 10),
  pack: new THREE.CapsuleGeometry(0.11, 0.18, 4, 12),
};

const materials = new Map<string, THREE.MeshStandardMaterial>();
const material = (color: string, roughness = 0.85) => {
  const key = `${color}|${roughness}`;
  let found = materials.get(key);
  if (!found) materials.set(key, (found = new THREE.MeshStandardMaterial({ color, roughness })));
  return found;
};

const hash = (n: number) => {
  const value = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
};
const pick = (palette: string[], n: number) => palette[Math.floor(hash(n) * palette.length) % palette.length];

const SKIN = ['#f1c9a5', '#e3b18c', '#c98d64', '#a06a45', '#75492e', '#54371f'];
const HAIR = ['#2b211c', '#46301f', '#775231', '#a97c4f', '#8a4a2b', '#6f6f72', '#b5aa9c'];
const PANTS = ['#33363d', '#3e4756', '#5a4a3a', '#6b6f75', '#2e3a34', '#7a6a55', '#4a3f52'];
const PACKS = ['#b5524a', '#4f7a6a', '#546a8c', '#c09a4a', '#6d5a8a'];
const SHOES = ['#e8e4da', '#3a3a3e', '#8a4a38', '#54626e', '#d8cbb2'];
const HIP_Y = 0.9;
const STRIDE = 1.35; // metres per full two-step cycle

function mesh(geometry: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geometry, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

export function makePerson(coat: string, seed = 1): Person {
  const skin = material(pick(SKIN, seed + 3));
  const hairMat = material(pick(HAIR, seed + 11), 0.95);
  const pants = material(pick(PANTS, seed + 23));
  const shoeMat = material(pick(SHOES, seed + 37), 0.7);
  const coatMat = material(coat);
  const sleeveMat = seed % 3 === 0 ? material(pick(PANTS, seed + 41)) : coatMat;
  const hairStyle = Math.abs(seed) % 3;

  const group = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = HIP_Y;
  group.add(hips);

  const pelvis = mesh(GEO.pelvis, pants, 0, 0.02, 0);
  pelvis.scale.set(0.31, 0.21, 0.23);
  hips.add(pelvis);

  const torso = new THREE.Group();
  torso.position.y = 0.04;
  hips.add(torso);
  const chest = mesh(GEO.torso, coatMat, 0, 0.3, 0);
  chest.scale.set(1.14, 1, 0.78);
  const shoulders = mesh(GEO.shoulderBar, coatMat, 0, 0.5, 0);
  shoulders.scale.set(0.44, 0.17, 0.24);
  torso.add(chest, shoulders);

  if (seed % 3 === 1) {
    const packMat = material(pick(PACKS, seed + 53), 0.9);
    const pack = mesh(GEO.pack, packMat, 0, 0.3, -0.17);
    pack.scale.set(1.2, 1, 0.55);
    torso.add(pack);
  }

  // Head rides on the torso but counter-rolls a little, so it stays level.
  const neck = new THREE.Group();
  neck.position.y = 0.52;
  torso.add(neck);
  neck.add(mesh(GEO.neck, skin, 0, 0.03, 0));
  const head = new THREE.Group();
  head.position.y = 0.07;
  neck.add(head);
  const skull = mesh(GEO.head, skin, 0, 0.12, 0);
  skull.scale.set(0.92, 1.08, 0.98);
  head.add(skull);
  const hair = mesh(GEO.hairCap, hairMat, 0, 0.132, -0.014);
  hair.scale.set(0.96, 1.04, 1.0);
  hair.rotation.x = -0.28;
  head.add(hair);
  if (hairStyle === 1) head.add(mesh(GEO.bun, hairMat, 0, 0.215, -0.085));
  if (hairStyle === 2) {
    const backHair = mesh(GEO.hairBack, hairMat, 0, 0.02, -0.095);
    backHair.scale.set(1.05, 1, 0.5);
    head.add(backHair);
  }

  const limb = (parent: THREE.Group, x: number, y: number, upperGeo: THREE.BufferGeometry, upperMat: THREE.Material, upperY: number, lowerGeo: THREE.BufferGeometry, lowerMat: THREE.Material, lowerY: number, jointY: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    pivot.add(mesh(upperGeo, upperMat, 0, upperY, 0));
    const joint = new THREE.Group();
    joint.position.y = jointY;
    joint.add(mesh(lowerGeo, lowerMat, 0, lowerY, 0));
    pivot.add(joint);
    parent.add(pivot);
    return { pivot, joint };
  };

  const armL = limb(torso, -0.215, 0.48, GEO.upperArm, coatMat, -0.14, GEO.forearm, sleeveMat, -0.13, -0.28);
  const armR = limb(torso, 0.215, 0.48, GEO.upperArm, coatMat, -0.14, GEO.forearm, sleeveMat, -0.13, -0.28);
  for (const arm of [armL, armR]) {
    const hand = mesh(GEO.hand, skin, 0, -0.3, 0);
    hand.scale.set(0.75, 1.25, 0.85);
    arm.joint.add(hand);
  }

  const legL = limb(hips, -0.095, -0.02, GEO.thigh, pants, -0.22, GEO.shin, pants, -0.2, -0.44);
  const legR = limb(hips, 0.095, -0.02, GEO.thigh, pants, -0.22, GEO.shin, pants, -0.2, -0.44);
  const feet: THREE.Group[] = [];
  for (const leg of [legL, legR]) {
    const ankle = new THREE.Group();
    ankle.position.y = -0.42;
    const shoe = mesh(GEO.shoe, shoeMat, 0, -0.032, 0.048);
    shoe.scale.set(0.17, 0.09, 0.28);
    ankle.add(shoe);
    leg.joint.add(ankle);
    feet.push(ankle);
  }

  group.scale.setScalar(0.94 + hash(seed + 71) * 0.11);

  const bend = (phase: number) => 0.12 + 0.72 * Math.pow(Math.max(0, Math.cos(phase - 0.45)), 1.5);
  const pose = (distance: number) => {
    const p = (distance / STRIDE) * Math.PI * 2;
    const sin = Math.sin(p), cos = Math.cos(p);
    legL.pivot.rotation.x = -0.62 * sin;
    legR.pivot.rotation.x = 0.62 * sin;
    legL.joint.rotation.x = bend(p);
    legR.joint.rotation.x = bend(p + Math.PI);
    feet[0].rotation.x = 0.16 * Math.sin(p - 0.8);
    feet[1].rotation.x = 0.16 * Math.sin(p + Math.PI - 0.8);
    armL.pivot.rotation.x = 0.5 * sin - 0.06;
    armR.pivot.rotation.x = -0.5 * sin - 0.06;
    armL.joint.rotation.x = -0.32 - 0.18 * Math.max(0, -cos);
    armR.joint.rotation.x = -0.32 - 0.18 * Math.max(0, cos);
    hips.position.y = HIP_Y - 0.015 + Math.abs(sin) * 0.038;
    hips.rotation.y = 0.07 * sin;
    torso.rotation.y = -0.09 * sin;
    torso.rotation.z = 0.045 * sin;
    torso.rotation.x = 0.07;
    head.rotation.y = 0.055 * sin;
    head.rotation.x = -0.04;
    neck.rotation.z = -0.025 * sin;
  };
  pose(seed % 7);
  return { group, pose };
}
