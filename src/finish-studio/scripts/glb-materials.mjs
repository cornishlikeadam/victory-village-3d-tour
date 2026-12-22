// Read the material names a GLB actually uses. Only the JSON chunk is parsed, so
// no 3D library or decoder is needed and 126 models take well under a second.
import { closeSync, openSync, readSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;

function readBytes(fd, length, position, file) {
  const buffer = Buffer.alloc(length);
  if (readSync(fd, buffer, 0, length, position) !== length) throw new Error(`${file}: the file ends early`);
  return buffer;
}

/** Names of the materials that at least one mesh uses, sorted. */
export function glbMaterialNames(file) {
  const fd = openSync(file, 'r');
  try {
    const head = readBytes(fd, 20, 0, file);
    if (head.readUInt32LE(0) !== GLB_MAGIC || head.readUInt32LE(16) !== JSON_CHUNK) throw new Error(`${file}: not a binary glTF file`);
    const json = JSON.parse(readBytes(fd, head.readUInt32LE(12), 20, file).toString('utf8'));
    const used = new Set();
    for (const node of json.nodes ?? []) {
      if (node.mesh === undefined) continue;
      for (const primitive of json.meshes[node.mesh].primitives) used.add(json.materials?.[primitive.material]?.name || 'unnamed');
    }
    return [...used].sort();
  } finally {
    closeSync(fd);
  }
}

/** Every GLB under `root` whose file name matches, as { room, file }, sorted by room. */
export function findGlbs(root, match = /clean.*\.glb$/i) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (match.test(entry.name)) found.push({ room: dir === root ? basename(entry.name, '.glb') : basename(dirname(path)), file: path });
    }
  };
  if (statSync(root).isDirectory()) walk(root);
  return found.sort((a, b) => a.room.localeCompare(b.room));
}
