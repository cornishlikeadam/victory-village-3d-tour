// Reads the open room out of three.js into the plain triangles grid.ts works on.
import * as THREE from 'three';
import type { RoomMesh, Spot } from './grid.ts';

export function roomMeshes(root: THREE.Object3D): RoomMesh[] {
  const out: RoomMesh[] = [];
  const at = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const source = mesh.geometry.getAttribute('position');
    const positions = new Float32Array(source.count * 3);
    for (let i = 0; i < source.count; i++) at.fromBufferAttribute(source, i).applyMatrix4(mesh.matrixWorld).toArray(positions, i * 3);
    const indices = mesh.geometry.index?.array ?? Uint32Array.from({ length: source.count }, (_, i) => i);
    // The parent's name too: some files keep "Door_…" on a group and leave its parts unnamed.
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    out.push({ name: `${/^Door_/i.test(mesh.parent?.name ?? '') ? mesh.parent!.name : ''} ${mesh.name} ${material?.name ?? ''}`, positions, indices });
  });
  return out;
}

export function frontDoor(root: THREE.Object3D): Spot | null {
  let found: Spot | null = null;
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    if (found || !/^Door_.*(Front|Entry)/i.test(object.name) || /Handle|Inset/i.test(object.name)) return;
    const at = object.getWorldPosition(new THREE.Vector3());
    found = { x: at.x, z: at.z };
  });
  return found;
}
