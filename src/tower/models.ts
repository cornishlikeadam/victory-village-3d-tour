// Loads the baked rooms made by scripts/build-tower-models.mjs.
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import manifestJson from '../data/towerModels.json';
import type { TowerManifest, TowerModelPart } from './layout';

export const TOWER_MODELS = manifestJson as unknown as TowerManifest;

export interface BakedRoom {
  /** Furniture, floors and fittings. */
  solid: THREE.BufferGeometry;
  /** Walls and glazing, kept apart so the building can see through them. */
  walls: THREE.BufferGeometry;
  /** Positions are stored as fractions of the room box; this puts them back in metres. */
  toMetres: THREE.Matrix4;
}

/** `mirrored` flips the room left to right: x runs the other way and each triangle turns over to keep facing out. */
function decodePart(bytes: Uint8Array, part: TowerModelPart, mirrored = false): THREE.BufferGeometry {
  const packed = new Uint8Array(part.vertices * 16);
  MeshoptDecoder.decodeVertexBuffer(packed, part.vertices, 16, bytes.subarray(part.v[0], part.v[0] + part.v[1]));
  const index = new Uint8Array(part.indices * 4);
  MeshoptDecoder.decodeIndexBuffer(index, part.indices, 4, bytes.subarray(part.i[0], part.i[0] + part.i[1]));

  const source = new DataView(packed.buffer);
  const position = new Uint16Array(part.vertices * 4);
  const normal = new Int8Array(part.vertices * 4);
  const tone = new Uint8Array(part.vertices * 4);
  const rough = new Uint8Array(part.vertices);
  for (let i = 0; i < part.vertices; i++) {
    for (let k = 0; k < 3; k++) position[i * 4 + k] = source.getUint16(i * 16 + k * 2, true);
    for (let k = 0; k < 3; k++) normal[i * 4 + k] = source.getInt8(i * 16 + 8 + k);
    for (let k = 0; k < 4; k++) tone[i * 4 + k] = source.getUint8(i * 16 + 12 + k);
    rough[i] = source.getInt8(i * 16 + 11) * 2;
    if (mirrored) {
      position[i * 4] = 65535 - position[i * 4];
      normal[i * 4] = -normal[i * 4];
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 4, true));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  geometry.setAttribute('tone', new THREE.BufferAttribute(tone, 4, true));
  geometry.setAttribute('rough', new THREE.BufferAttribute(rough, 1, true));
  const wide = new Uint32Array(index.buffer);
  if (mirrored) for (let i = 0; i < wide.length; i += 3) [wide[i], wide[i + 1]] = [wide[i + 1], wide[i]];
  geometry.setIndex(new THREE.BufferAttribute(part.vertices < 65536 ? Uint16Array.from(wide) : wide, 1));
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 1, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 0.5, 0.5), Math.sqrt(0.75));
  return geometry;
}

const files = new Map<string, Promise<Uint8Array>>();
function readFile(building: string): Promise<Uint8Array> {
  let file = files.get(building);
  if (!file) {
    const { path, v } = TOWER_MODELS.files[building];
    file = fetch(`${import.meta.env.BASE_URL}${path}?v=${v}`).then(async (response) => {
      if (!response.ok) throw new Error(`Tower models for ${building}: ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    });
    // A dropped connection should not stop the next visit from trying again.
    file.catch(() => files.delete(building));
    files.set(building, file);
  }
  return file;
}

/** Fetch and unpack the named models. The caller owns the geometry and disposes it. */
export async function loadBakedRooms(types: string[]): Promise<Map<string, BakedRoom>> {
  await MeshoptDecoder.ready;
  const rooms = new Map<string, BakedRoom>();
  await Promise.all(types.map(async (id) => {
    const type = TOWER_MODELS.types[id];
    const bytes = await readFile(type.building);
    const size = type.max.map((v, k) => v - type.min[k]);
    rooms.set(id, {
      solid: decodePart(bytes, type.solid, type.mirrored),
      walls: decodePart(bytes, type.walls, type.mirrored),
      toMetres: new THREE.Matrix4().makeTranslation(type.min[0], type.min[1], type.min[2]).scale(new THREE.Vector3(size[0], size[1], size[2])),
    });
  }));
  return rooms;
}
