// Run the Suite and this tour side by side, already pointing at each other.
//
//   npm run dev:pair            Suite on :3476, tour on :3477
//
// Set VV_SUITE_ROOT if the Suite is not in its usual folder. A port that is
// already serving is left alone and reused.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const tour = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const suite = process.env.VV_SUITE_ROOT ?? join(homedir(), '.gemini/antigravity/scratch/victory-village-suite');
const servers = [
  { name: 'suite', root: suite, port: 3476, env: { VITE_TOUR_URL: 'http://localhost:3477' } },
  { name: 'tour', root: tour, port: 3477, env: { VITE_SUITE_URL: 'http://localhost:3476' } },
];

const serving = (port) => fetch(`http://localhost:${port}/`).then((r) => r.ok, () => false);
const children = [];
const stop = () => { for (const child of children) child.kill(); };
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop);

for (const { name, root, port, env } of servers) {
  const vite = join(root, 'node_modules/vite/bin/vite.js');
  if (await serving(port)) {
    console.log(`[${name}] already running on http://localhost:${port}`);
    continue;
  }
  if (!existsSync(vite)) {
    console.error(`[${name}] ${root} has no installed Vite. Run npm install there${name === 'suite' ? ', or set VV_SUITE_ROOT' : ''}.`);
    process.exitCode = 1;
    stop();
    break;
  }
  const child = spawn(process.execPath, [vite, '--host', '--port', String(port), '--strictPort'], { cwd: root, env: { ...process.env, ...env }, stdio: 'inherit' });
  children.push(child);
  child.on('exit', (code) => { if (code) { process.exitCode = code; stop(); } });
}
if (!process.exitCode) console.log('Tour: http://localhost:3477/#/tower/sand/1/sand-1101');
