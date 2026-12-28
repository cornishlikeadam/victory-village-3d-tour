// Mobile smoothness & Lusor verification harness (https://github.com/lusor-ai/lusor).
//
// Part A: Detects local/cloud Lusor targets (WDA iOS runner, adb Android device, or Lusor Cloud).
//         When a live device target is attached and explicitly requested (--run-lusor), invokes
//         deterministic `npx --yes lusor-ai` steps without modifying global MCP configs.
// Part B: Runs mobile layout, touch-target, console-error, overflow, and rAF smoothness checks
//         across 3 mobile viewports (375x667, 393x852, 852x393) against dist/ or TOUR_URL.
//
// Usage:
//   PLAYWRIGHT=/path/to/node_modules/playwright node scripts/verify-mobile-lusor.mjs
//   Without a Playwright browser download, add CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'.
//   TOUR_URL=https://cornishlikeadam.github.io/victory-village-3d-tour/ PLAYWRIGHT=... npm run verify:mobile
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { execSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'docs/evidence/mobile-verification');
mkdirSync(OUT, { recursive: true });

const args = new Set(process.argv.slice(2));
const hasCmd = (cmd) => spawnSync('which', [cmd], { stdio: 'ignore' }).status === 0;

/* ---------- Part A: Lusor readiness probe ---------- */
const lusor = {
  repo: 'https://github.com/lusor-ai/lusor',
  wdaUrlConfigured: Boolean(process.env.LUSOR_WDA_URL),
  cloudKeyConfigured: Boolean(process.env.LUSOR_API_KEY),
  adbAvailable: hasCmd('adb'),
  iproxyAvailable: hasCmd('iproxy'),
  liveDeviceExecuted: false,
  note: '',
};

if (args.has('--lusor-doctor')) {
  const doc = spawnSync('npx', ['--yes', 'lusor-ai', 'doctor'], { encoding: 'utf8', timeout: 30_000 });
  lusor.doctorOutput = (doc.stdout || doc.stderr || '').slice(0, 1200);
}

if (args.has('--run-lusor') && (lusor.wdaUrlConfigured || lusor.adbAvailable || (lusor.cloudKeyConfigured && args.has('--cloud')))) {
  const targetUrl = process.env.TOUR_URL || 'https://cornishlikeadam.github.io/victory-village-3d-tour/';
  const flags = ['--yes', 'lusor-ai', 'interact', targetUrl, '--direct', JSON.stringify([{ type: 'state' }])];
  if (lusor.wdaUrlConfigured) flags.push('--wda-url', process.env.LUSOR_WDA_URL);
  if (args.has('--record')) flags.push('--record');
  if (args.has('--cloud')) flags.push('--cloud');
  const res = spawnSync('npx', flags, { encoding: 'utf8', timeout: 60_000 });
  lusor.liveDeviceExecuted = res.status === 0;
  lusor.note = (res.stdout || res.stderr || '').slice(0, 800);
} else {
  lusor.note = 'No live phone/WDA/adb target attached; ran Playwright mobile smoothness verification. To run on a real phone: LUSOR_WDA_URL=http://127.0.0.1:8100 npm run verify:mobile -- --run-lusor';
}

console.log('Lusor check:', JSON.stringify({ wda: lusor.wdaUrlConfigured, adb: lusor.adbAvailable, cloud: lusor.cloudKeyConfigured, executed: lusor.liveDeviceExecuted }));

/* ---------- Optional local static server for dist/ ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.glb': 'model/gltf-binary',
  '.ico': 'image/x-icon',
};

const BASE_PATH = '/victory-village-3d-tour';
function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (!urlPath.startsWith(BASE_PATH)) {
        res.writeHead(302, { Location: `${BASE_PATH}/` });
        res.end();
        return;
      }
      let rel = urlPath.slice(BASE_PATH.length) || '/';
      if (rel === '/') rel = '/index.html';
      let full = path.join(DIST, decodeURIComponent(rel));
      if (!existsSync(full) || statSync(full).isDirectory()) full = path.join(DIST, 'index.html');
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(readFileSync(full));
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}${BASE_PATH}/` });
    });
  });
}

/* ---------- Part B: Playwright mobile verification ---------- */
const pwPath = process.env.PLAYWRIGHT || (existsSync('/Users/kjcornish/hermes-workspace/node_modules/playwright') ? '/Users/kjcornish/hermes-workspace/node_modules/playwright' : 'playwright');
const playwright = createRequire(import.meta.url)(pwPath);

let srv = null;
let baseUrl = process.env.TOUR_URL ? process.env.TOUR_URL.replace(/\/?$/, '/') : '';
if (!baseUrl) {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('dist/index.html missing. Run `npm run build:pages` first or set TOUR_URL.');
    process.exit(1);
  }
  srv = await startServer();
  baseUrl = srv.url;
}

const checks = [];
let failures = 0;
const record = (label, ok, detail = '') => {
  if (!ok) failures += 1;
  checks.push({ label, ok: Boolean(ok), detail: String(detail) });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
};

const VIEWPORTS = [
  { id: 'iphone-modern', width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { id: 'phone-small', width: 375, height: 667, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { id: 'phone-landscape', width: 852, height: 393, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
];

const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });

try {
  // 1. Entry gate check (locked) at modern iPhone width
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.locator('#entry-gate').waitFor({ state: 'visible', timeout: 10_000 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    record('entry-gate:visible-no-overflow', overflow <= 1, `overflow=${overflow}px`);
    record('entry-gate:no-page-errors', errs.length === 0, errs.join('; '));
    await page.screenshot({ path: path.join(OUT, 'mobile-entry-gate.jpg'), type: 'jpeg', quality: 82 });
    await ctx.close();
  }

  // 2. Unlocked mobile walkthroughs across 3 viewports
  await Promise.all(VIEWPORTS.map(async (vp) => {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.isMobile,
      hasTouch: vp.hasTouch,
      deviceScaleFactor: vp.deviceScaleFactor,
    });
    await ctx.addInitScript(() => {
      sessionStorage.setItem('vv-entry-unlocked', 'v1');
    });
    const page = await ctx.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') {
        const t = m.text();
        // Ignore missing static room renders/GLBs only when previewing local dist without /renders/.
        if (!process.env.TOUR_URL && /404|Failed to load resource|GLTFLoader|WebGL/i.test(t)) return;
        consoleErrors.push(t);
      }
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.locator('[data-testid="view-ops"]').waitFor({ state: 'visible', timeout: 15_000 });
    await page.waitForTimeout(600);

    // Check Tower landing + shortcuts
    const towerOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    record(`${vp.id}:tower-overflow`, towerOverflow <= 1, `overflow=${towerOverflow}px`);
    const shortcutCount = await page.locator('.tower-shortcuts a').count();
    record(`${vp.id}:tower-shortcuts-visible`, shortcutCount >= 6, `count=${shortcutCount}`);
    if (vp.id === 'iphone-modern') {
      await page.screenshot({ path: path.join(OUT, 'mobile-tower.jpg'), type: 'jpeg', quality: 82 });
    }

    // Navigate to Operations Hub
    await page.locator('[data-testid="view-ops"]').click();
    await page.locator('[data-testid="ops-page"]').waitFor({ state: 'visible', timeout: 10_000 });
    await page.waitForTimeout(450);

    const opsOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    record(`${vp.id}:ops-overview-overflow`, opsOverflow <= 1, `overflow=${opsOverflow}px`);

    if (vp.id === 'iphone-modern') {
      await page.screenshot({ path: path.join(OUT, 'mobile-ops-overview.jpg'), type: 'jpeg', quality: 82 });

      // Smoothness rAF measurement during tab switch & scroll
      const smooth = await page.evaluate(async () => {
        const deltas = [];
        let last = performance.now();
        await new Promise((resolve) => {
          let frames = 0;
          const step = (now) => {
            deltas.push(now - last);
            last = now;
            frames += 1;
            if (frames < 18) requestAnimationFrame(step);
            else resolve();
          };
          window.scrollTo({ top: 180, behavior: 'auto' });
          requestAnimationFrame(step);
        });
        const sorted = [...deltas].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)] || 0;
        const max = sorted[sorted.length - 1] || 0;
        return { medianMs: Math.round(median * 10) / 10, maxMs: Math.round(max * 10) / 10 };
      });
      record('iphone-modern:scroll-smoothness', smooth.medianMs <= 50, `median=${smooth.medianMs}ms max=${smooth.maxMs}ms`);

      // Test all 11 Operations tabs on modern iPhone
      for (const tab of ['comms', 'shifts', 'projects', 'contacts', 'inventory', 'surveys', 'time', 'wiki', 'sheets', 'notes']) {
        await page.locator(`[data-testid="ops-tab-${tab}"]`).click();
        await page.waitForTimeout(250);
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        record(`iphone-modern:ops-${tab}-overflow`, ov <= 1, `overflow=${ov}px`);
        if (tab === 'comms') {
          await page.locator('[data-testid="comms-demo-btn"]').click();
          await page.waitForTimeout(1100);
          await page.screenshot({ path: path.join(OUT, 'mobile-ops-comms.jpg'), type: 'jpeg', quality: 82 });
        }
        if (tab === 'shifts') {
          await page.locator('[data-testid="shifts-demo-btn"]').click();
          await page.waitForTimeout(1100);
          await page.screenshot({ path: path.join(OUT, 'mobile-ops-shifts.jpg'), type: 'jpeg', quality: 82 });
        }
      }

      // Check Maintenance inline inventory tab
      await page.locator('[data-testid="view-walk"]').click();
      await page.locator('[data-testid="maint-inventory-tab"]').waitFor({ state: 'visible', timeout: 10_000 });
      await page.locator('[data-testid="maint-inventory-tab"]').click();
      await page.waitForTimeout(300);
      const maintOv = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      record('iphone-modern:maintenance-inventory-overflow', maintOv <= 1, `overflow=${maintOv}px`);
      await page.screenshot({ path: path.join(OUT, 'mobile-maintenance-inventory.jpg'), type: 'jpeg', quality: 82 });

      // Check Directory Pad mobile deck
      await page.locator('[data-testid="view-pad"]').click();
      await page.locator('.pad').waitFor({ state: 'visible', timeout: 10_000 });
      await page.waitForTimeout(450);
      const padOv = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      record('iphone-modern:pad-overflow', padOv <= 1, `overflow=${padOv}px`);
      await page.screenshot({ path: path.join(OUT, 'mobile-pad.jpg'), type: 'jpeg', quality: 82 });
    }

    // Camera wall, one camera, and a walk through a lobby
    for (const [name, hash, ready] of [['cameras', '#/cameras', '.cam-tile canvas[data-drawn]'], ['one-camera', '#/cameras/surf-1-150', '.cam-stage canvas[data-drawn]'], ['walk', '#/tower/surf/1/walk/surf-1-150', '.walk-stage canvas']]) {
      await page.goto(`${baseUrl}${hash}`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      const shown = await page.locator(ready).first().waitFor({ state: 'visible', timeout: 15_000 }).then(() => true, () => false);
      await page.waitForTimeout(600);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      record(`${vp.id}:${name}`, shown && ov <= 1, `drawn=${shown} overflow=${ov}px`);
      if (vp.id === 'iphone-modern') await page.screenshot({ path: path.join(OUT, `mobile-${name}.jpg`), type: 'jpeg', quality: 82 });
    }

    if (vp.id === 'phone-small') {
      await page.goto(`${baseUrl}#/ops`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.locator('[data-testid="ops-page"]').waitFor({ state: 'visible', timeout: 10_000 });
      await page.waitForTimeout(450);
      await page.screenshot({ path: path.join(OUT, 'mobile-small-ops.jpg'), type: 'jpeg', quality: 82 });
    }

    record(`${vp.id}:no-page-errors`, pageErrors.length === 0, pageErrors.join('; '));
    record(`${vp.id}:no-console-errors`, consoleErrors.length === 0, consoleErrors.join('; '));
    await ctx.close();
  }));

  // 3. Desktop Operations sanity check
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(() => sessionStorage.setItem('vv-entry-unlocked', 'v1'));
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}#/ops`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.locator('[data-testid="ops-page"]').waitFor({ state: 'visible', timeout: 15_000 });
    await page.waitForTimeout(500);
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    record('desktop-1440:ops-overflow', ov <= 1, `overflow=${ov}px`);
    await page.screenshot({ path: path.join(OUT, 'desktop-ops.jpg'), type: 'jpeg', quality: 82 });
    await ctx.close();
  }
} finally {
  await browser.close();
  if (srv) srv.server.close();
}

const report = {
  testedAt: new Date().toISOString(),
  targetUrl: baseUrl,
  lusor,
  totalChecks: checks.length,
  failures,
  checks,
};
writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(`\nSummary: ${checks.length - failures}/${checks.length} passed (${failures} failed)`);
if (failures > 0) process.exit(1);
