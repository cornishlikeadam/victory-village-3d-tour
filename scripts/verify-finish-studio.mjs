// Drives the finish studio in a real browser and saves evidence screenshots.
//
//   npm run dev:pair                               (Suite :3476, tour :3477)
//   PLAYWRIGHT=/path/to/node_modules/playwright node scripts/verify-finish-studio.mjs
//
// Playwright is not a dependency of this site; point PLAYWRIGHT at any copy
// with its browsers installed. Phone runs are emulated, not a real phone.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const base = process.env.TOUR_URL ?? 'http://localhost:3477';
const out = fileURLToPath(new URL('../docs/evidence/finish-studio/', import.meta.url));
mkdirSync(out, { recursive: true });

const GPU = { channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const RUNS = [
  { name: '1440x900', engine: 'chromium', launch: GPU, context: { viewport: { width: 1440, height: 900 } } },
  { name: '390x844', engine: 'chromium', launch: GPU, context: PHONE, throttle: 4 },
  { name: '390x844-webkit', engine: 'webkit', launch: {}, context: PHONE },
].filter((r) => !process.env.ONLY || process.env.ONLY.split(',').includes(r.name));

const results = [];
let failures = 0;
const check = (run, label, ok, detail = '') => {
  if (!ok) failures++;
  results.push({ run, label, ok, detail: String(detail) });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${run.padEnd(15)} ${label}${detail !== '' ? `  (${detail})` : ''}`);
};
const distinct = (list) => new Set(list).size === list.length;

async function verify(run) {
  const browser = await playwright[run.engine].launch({ headless: true, ...run.launch });
  const context = await browser.newContext(run.context);
  if (run.engine === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${m.text()} ${m.location().url ?? ''}`.trim()); });
  page.on('pageerror', (e) => problems.push(`uncaught: ${e.message}`));
  // Count real draw calls, so "idle" means the GPU is idle and not just that nothing moved.
  await page.addInitScript(() => {
    window.__draws = 0;
    for (const name of ['drawElements', 'drawArrays']) {
      const original = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function count(...args) { window.__draws++; return original.apply(this, args); };
    }
  });

  const stage = page.locator('.tower-canvas-sticky canvas');
  const panel = page.getByTestId('finish-studio');
  const slot = (id) => panel.locator(`[data-slot="${id}"]`);
  const hash = () => page.evaluate(() => window.location.hash);
  /** Wait for lights and camera to stop, then fingerprint the 3D picture alone, without the labels over it. */
  const picture = async () => {
    // On a phone the stage slides under the page as it scrolls, so always photograph it from the top.
    const scrolled = await page.evaluate(() => { const y = window.scrollY; window.scrollTo(0, 0); return y; });
    const seen = await settle();
    await page.evaluate((y) => window.scrollTo(0, y), scrolled);
    return seen;
  };
  const settle = async () => {
    let last = '';
    for (let i = 0; i < 40; i++) {
      const before = await page.evaluate(() => window.__draws);
      await page.waitForTimeout(120);
      if (before !== await page.evaluate(() => window.__draws)) continue;
      const now = createHash('md5').update(await stage.screenshot({ style: '.tower-stage-ui { visibility: hidden !important; }' })).digest('hex');
      if (now === last) return now;
      last = now;
    }
    return `${last}-unsettled`;
  };
  const press = async (locator) => { await locator.scrollIntoViewIfNeeded(); await locator.click(); return picture(); };
  const group = (parent, label) => parent.getByRole('group', { name: label, exact: true });
  const shot = async (name) => page.screenshot({ path: `${out}${run.name}-${name}.jpg`, type: 'jpeg', quality: 82, scale: 'css' });
  const open = async (route) => {
    await page.goto('about:blank');
    await page.goto(`${base}/${route}`);
    await panel.waitFor({ timeout: 30000 });
    return picture();
  };

  /* Sand 1101 */
  const opened = await open('#/tower/sand/1/sand-1101');
  check(run.name, 'Sand 1101 model opens with the finish studio', (await panel.getAttribute('data-profile')) === 'sand-1101');
  await shot('01-sand-1101-open');
  const idle = await page.evaluate(async () => { const n = window.__draws; await new Promise((r) => setTimeout(r, 1000)); return window.__draws - n; });
  check(run.name, 'an idle room draws nothing', idle === 0, `${idle} draw calls in 1 s`);

  const wall = await press(slot('walls').getByRole('button', { name: 'Walls colour: Sage' }));
  check(run.name, 'wall colour changes the picture', wall !== opened);
  check(run.name, 'wall colour is written to the link', (await hash()).endsWith('?walls=b7c0ad'), await hash());
  await shot('02-walls-sage');

  await press(group(panel, 'Camera view').getByRole('button', { name: 'Kitchen' }));
  const patterns = group(slot('tile'), 'Wall tile tile shape');
  const plain = await picture();
  const shapes = [plain];
  for (const name of ['Square', 'Subway', 'Vertical', 'Hex', 'Herringbone']) {
    shapes.push(await press(patterns.getByRole('button', { name, exact: true })));
    await shot(`03-tile-${name.toLowerCase()}`);
  }
  check(run.name, 'five tile shapes and "none" are six different pictures', distinct(shapes));
  const pale = await picture();
  const grout = await press(slot('tile').getByRole('button', { name: 'Wall tile grout: Charcoal grout' }));
  check(run.name, 'grout colour changes the picture', grout !== pale);
  const coloured = await press(slot('tile').getByRole('button', { name: 'Wall tile colour: Deep green' }));
  check(run.name, 'tile colour changes the picture', coloured !== grout);

  await press(group(panel, 'Camera view').getByRole('button', { name: 'Bath' }));
  await press(group(slot('shower'), 'Shower surround tile shape').getByRole('button', { name: 'Herringbone' }));
  const levels = [];
  for (const name of ['Matte', 'Satin', 'Gloss']) levels.push(await press(group(slot('shower'), 'Shower surround finish').getByRole('button', { name })));
  check(run.name, 'matte, satin and gloss are three different pictures', distinct(levels));
  await shot('04-bath-herringbone-gloss');

  const rigs = [];
  for (const name of ['Morning', 'Noon', 'Cloudy', 'Sunset', 'Dusk', 'Night']) {
    rigs.push(await press(group(panel, 'Time of day').getByRole('button', { name })));
    await shot(`05-light-${name.toLowerCase()}`);
  }
  check(run.name, 'six times of day are six different pictures', distinct(rigs));

  const lamp = panel.locator('[data-lamp="vanity"]');
  const lit = await press(lamp);
  check(run.name, 'the vanity lamp lights the room', lit !== rigs[5] && (await lamp.getAttribute('aria-checked')) === 'true');
  await shot('06-night-vanity-lamp');
  check(run.name, 'lamps are described as virtual', await panel.getByText('this model has no light fixtures').isVisible());

  const original = await press(panel.getByRole('button', { name: 'Compare' }));
  await shot('07-compare-original');
  const back = await press(panel.getByRole('button', { name: 'Showing original' }));
  check(run.name, 'Compare shows the original and comes back', original !== lit && back === lit);

  const link = await page.evaluate(() => window.location.href);
  await panel.getByRole('button', { name: 'Copy link' }).click();
  if (run.engine === 'chromium') check(run.name, 'Copy link copies this exact view', (await page.evaluate(() => navigator.clipboard.readText())) === link, link.split('?')[1]);
  else check(run.name, 'Copy link copies, or offers the link to copy', await panel.getByText(/Link copied|Copy the selected link/).first().count() > 0);

  await page.reload();
  await panel.waitFor();
  const reloaded = await picture();
  check(run.name, 'reload restores the same picture and link', reloaded === lit && (await page.evaluate(() => window.location.href)) === link);
  check(run.name, 'reload restores the controls', (await panel.locator('[data-lamp="vanity"]').getAttribute('aria-checked')) === 'true'
    && (await slot('walls').getByRole('button', { name: 'Walls colour: Sage' }).getAttribute('aria-pressed')) === 'true');
  await shot('08-after-reload');

  const reset = await press(panel.getByRole('button', { name: 'Reset' }));
  check(run.name, 'Reset returns to the model as opened', reset === opened && (await hash()) === '#/tower/sand/1/sand-1101', await hash());
  await shot('09-reset');

  /* Frame pacing while everything moves: camera orbiting, light easing, tile on every tiled surface. */
  await open('#/tower/sand/1/sand-1101?light=night&lamps=vanity.bath.main&view=bath&shower=bcd2d8.gloss.herringbone&tile=2f5d57.gloss.hex&bath-floor=6a6d6e.satin.hex');
  if (run.throttle) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: run.throttle });
  const pace = await stage.evaluate(async (canvas) => {
    const box = canvas.getBoundingClientRect();
    const send = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: box.x + x, clientY: box.y + y, bubbles: true }));
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const frame = () => new Promise(requestAnimationFrame);
    send('pointerdown', 100, 150);
    const times = [];
    let last = await frame();
    const draws = window.__draws;
    for (let i = 0; i < 180; i++) {
      send('pointermove', 100 + Math.sin(i / 20) * 80, 150 + Math.cos(i / 25) * 30);
      const now = await frame();
      times.push(now - last);
      last = now;
    }
    send('pointerup', 100, 150);
    times.sort((a, b) => a - b);
    return { median: times[90], p95: times[171], drew: window.__draws - draws };
  });
  check(run.name, 'orbiting a fully finished room keeps pace', pace.median < 25 && pace.drew > 180,
    `median ${pace.median.toFixed(1)} ms (${Math.round(1000 / pace.median)} fps), 95th percentile ${pace.p95.toFixed(1)} ms${run.throttle ? `, CPU slowed ${run.throttle}x` : ''}`);
  if (run.throttle) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 1 });

  /* A second building proves the profile lookup, and finishes stay with their room. */
  const sail = await open('#/tower/sail/1/sail-2106?view=bath');
  check(run.name, 'Sail 2106 resolves to the Sail profile', (await panel.getAttribute('data-profile')) === 'sail');
  const sailTile = await press(group(slot('tile'), 'Wall tile tile shape').getByRole('button', { name: 'Vertical' }));
  const sailGreen = await press(slot('tile').getByRole('button', { name: 'Wall tile colour: Sage' }));
  check(run.name, 'Sail shower tile restyles', distinct([sail, sailTile, sailGreen]));
  await shot('10-sail-2106-bath');
  const next = page.getByRole('group', { name: 'Rooms on this floor' }).getByRole('button', { name: '2107' });
  await next.scrollIntoViewIfNeeded();
  await next.click();
  await page.waitForFunction(() => window.location.hash.includes('sail-2107'));
  await panel.waitFor();
  await picture();
  check(run.name, 'another room opens as modelled, with a clean link', (await hash()) === '#/tower/sail/1/sail-2107');
  await page.goBack();
  await page.waitForFunction(() => window.location.hash.includes('sail-2106'));
  await panel.waitFor();
  check(run.name, 'Back restores the finished room', (await picture()) === sailGreen, await hash());
  await open('#/tower/sand/2/sand-1211?view=bath&shower=f4f2ec.gloss.square&light=morning');
  check(run.name, 'Sand 1211 resolves to the third profile', (await panel.getAttribute('data-profile')) === 'sand-walnut');
  await shot('11-sand-1211-bath');

  /* Links from another room, or damaged ones, are trimmed. */
  await open('#/tower/sand/2/sand-1211?tile=2f5d57.gloss.hex&walls=nonsense&light=disco');
  check(run.name, 'a link this room cannot show is trimmed', (await hash()) === '#/tower/sand/2/sand-1211', await hash());

  /* Layout */
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(run.name, 'no sideways scrolling', wide <= 0, `${wide}px`);
  if (run.context.isMobile) {
    const swatch = slot('joinery').getByRole('button').first();
    await swatch.evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
    const [s, b] = [await stage.boundingBox(), await swatch.boundingBox()];
    check(run.name, 'the room stays in sight while picking a finish', s.y >= (await page.getByRole('banner').boundingBox()).height - 1 && s.y < 200 && b.y > s.y + s.height - 1 && b.y < 844, `stage ${Math.round(s.y)}..${Math.round(s.y + s.height)}, swatch at ${Math.round(b.y)}`);
    check(run.name, 'swatches are round and finger sized', b.width >= 44 && b.width === b.height, `${b.width}x${b.height}`);
    await shot('12-picking-while-watching');
  }
  check(run.name, 'no console errors', problems.length === 0, problems.slice(0, 4).join(' | '));

  /* Reduced motion: same result, no travel. */
  const calm = await browser.newContext({ ...run.context, reducedMotion: 'reduce' });
  const still = await calm.newPage();
  await still.goto(`${base}/#/tower/sand/1/sand-1101`);
  await still.getByTestId('finish-studio').waitFor();
  await still.waitForTimeout(800);
  const canvas = still.locator('.tower-canvas-sticky canvas');
  const grab = async () => createHash('md5').update(await canvas.screenshot({ style: '.tower-stage-ui { visibility: hidden !important; }' })).digest('hex');
  await still.getByRole('group', { name: 'Camera view' }).getByRole('button', { name: 'Bath' }).click();
  await still.getByRole('group', { name: 'Time of day' }).getByRole('button', { name: 'Night' }).click();
  await still.waitForTimeout(120);
  const soon = await grab();
  await still.waitForTimeout(1500);
  check(run.name, 'reduced motion: light and camera jump instead of gliding', soon === await grab());
  await browser.close();
}

for (const run of RUNS) {
  try { await verify(run); } catch (error) { check(run.name, 'run completed', false, error.message.split('\n')[0]); console.error(error); }
}
const lines = results.map((r) => `${r.ok ? 'ok  ' : 'FAIL'} ${r.run.padEnd(15)} ${r.label}${r.detail ? `  (${r.detail})` : ''}`);
writeFileSync(`${out}results.txt`, `${lines.join('\n')}\n\n${results.length - failures}/${results.length} checks passed\n`);
console.log(`\n${results.length - failures}/${results.length} checks passed`);
process.exit(failures ? 1 : 0);
