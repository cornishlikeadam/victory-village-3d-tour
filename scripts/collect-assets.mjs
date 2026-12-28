// Copy only the room files this site actually loads out of the Suite, keeping
// their paths, so the folder can be uploaded to any static host and used with
// VITE_ASSET_BASE. Reads the Suite; writes only to the output folder.
//
//   node scripts/collect-assets.mjs <suite-root> <out-folder>
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';

const [suiteArg, outArg] = process.argv.slice(2);
if (!suiteArg || !outArg) {
  console.error('Usage: node scripts/collect-assets.mjs <suite-root> <out-folder>');
  process.exit(2);
}
const read = (path) => JSON.parse(readFileSync(new URL(`../src/data/${path}`, import.meta.url), 'utf8'));
const wanted = new Set();
for (const pack of Object.values(read('renderPacks.json'))) {
  if (pack.estimate || pack.mirrorOf) continue; // already in this repo's public folder
  if (pack.dollhouseFile) wanted.add(`${pack.dir}/${pack.dollhouseFile}`);
  if (pack.glbFile) wanted.add(pack.glbPath ?? `${pack.dir}/${pack.glbFile}`);
}
// Posters and thumbnails named directly by the tours and plans.
const walk = (value) => {
  if (typeof value === 'string') { if (/^\/(renders|films)\//.test(value)) wanted.add(value.split('?')[0]); }
  else if (value && typeof value === 'object') Object.values(value).forEach(walk);
};
for (const file of ['tour.json', 'splats.json', 'floorplans.studio.json', 'films.json']) walk(read(file));

const root = join(resolve(suiteArg), 'public');
const out = resolve(outArg);
const missing = [];
const manifest = [];
let bytes = 0;
for (const path of [...wanted].sort()) {
  const from = join(root, path);
  if (!existsSync(from)) { missing.push(path); continue; }
  const to = join(out, path);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  const size = statSync(from).size;
  bytes += size;
  manifest.push({ path, bytes: size, sha256: createHash('sha256').update(readFileSync(from)).digest('hex') });
}
if (manifest.length) writeFileSync(join(out, 'asset-manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
console.log(`${manifest.length} files, ${(bytes / 1e6).toFixed(1)} MB copied to ${out}`);
if (missing.length) {
  console.error(`${missing.length} missing from the Suite:\n- ${missing.join('\n- ')}`);
  process.exitCode = 1;
}
