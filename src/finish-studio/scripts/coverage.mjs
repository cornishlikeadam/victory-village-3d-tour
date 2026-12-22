// Proves that every room's GLB can use the finish studio.
//
//   node --experimental-strip-types src/finish-studio/scripts/coverage.mjs [folder] [--fixture out.json]
//
// Prints one line per room and exits 1 if any wall, floor, counter or tile
// material is left without a surface. The folder defaults to the Suite's
// renders: $VV_SUITE_ROOT/public/renders.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { materialSignature, resolveProfile, validateProfiles } from '../profiles.ts';
import { findGlbs, glbMaterialNames } from './glb-materials.mjs';

const args = process.argv.slice(2);
const fixtureAt = args.indexOf('--fixture');
const fixture = fixtureAt >= 0 ? args.splice(fixtureAt, 2)[1] : undefined;
const suite = process.env.VV_SUITE_ROOT ?? join(homedir(), '.gemini/antigravity/scratch/victory-village-suite');
const root = resolve(args[0] ?? join(suite, 'public/renders'));
if (!existsSync(root)) {
  console.error(`No GLB folder at ${root}. Pass a folder, or set VV_SUITE_ROOT.`);
  process.exit(2);
}

const profiles = JSON.parse(readFileSync(new URL('../profiles.json', import.meta.url), 'utf8'));
const problems = validateProfiles(profiles);
/** A room without these is suspicious even when every name resolved. */
const REQUIRED = ['walls', 'wood', 'counter', 'joinery'];
const COLUMNS = [['walls', 'wall'], ['tile', 'tile'], ['shower', 'shwr'], ['bath-floor', 'bath'], ['wood', 'wood'], ['counter', 'cntr'], ['joinery', 'join'], ['glass', 'glas']];

const rooms = findGlbs(root).map(({ room, file }) => {
  const materials = glbMaterialNames(file);
  return { room, materials, profile: resolveProfile(profiles, materials) };
});
if (!rooms.length) problems.push(`No Clean GLBs under ${root}.`);

console.log(`${'room'.padEnd(12)}${'profile'.padEnd(13)}${'signature'.padEnd(10)}${COLUMNS.map(([, head]) => head.padStart(5)).join('')}  left alone  unresolved`);
for (const { room, profile } of rooms) {
  const count = (id) => profile.slots.find((s) => s.id === id)?.materials.length ?? 0;
  console.log(`${room.padEnd(12)}${profile.id.padEnd(13)}${profile.signature.padEnd(10)}${COLUMNS.map(([id]) => String(count(id) || '-').padStart(5)).join('')}  ${String(profile.ignored.length).padStart(10)}  ${profile.unresolved.join(', ') || '0'}`);
  if (profile.unresolved.length) problems.push(`${room}: no surface for ${profile.unresolved.join(', ')}`);
  if (profile.unknown.length) problems.push(`${room}: unrecognised ${profile.unknown.join(', ')}`);
  for (const id of REQUIRED) if (!count(id)) problems.push(`${room}: no ${id} material found`);
}

const by = (key) => [...rooms.reduce((map, r) => map.set(key(r), (map.get(key(r)) ?? 0) + 1), new Map())].map(([k, n]) => `${k} ${n}`).join(', ');
const signatures = new Map();
for (const { room, materials } of rooms) {
  const id = materialSignature(materials);
  signatures.set(id, { signature: id, rooms: [...(signatures.get(id)?.rooms ?? []), room], materials });
}
console.log(`\n${rooms.length} GLBs, ${signatures.size} material signatures. Profiles: ${by((r) => r.profile.id)}. Buildings: ${by((r) => r.room.split('-')[0])}.`);
for (const o of profiles.overrides) {
  const actual = signatures.get(o.signature)?.rooms.join(', ');
  if (actual !== o.rooms.join(', ')) problems.push(`Override for ${o.rooms.join(', ')} (${o.signature}) matches ${actual ?? 'no room'}.`);
}

if (fixture) {
  const data = { $comment: 'Material names used by each Clean GLB, written by scripts/coverage.mjs --fixture. Lets the tests run without the models.', signatures: [...signatures.values()].sort((a, b) => b.rooms.length - a.rooms.length || a.signature.localeCompare(b.signature)) };
  writeFileSync(fixture, `${JSON.stringify(data, null, 1)}\n`);
  console.log(`Fixture written to ${fixture}`);
}
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('Every wall, floor, counter and tile material has a surface.');
