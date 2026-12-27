// Drives the entry gate in a real browser and saves evidence screenshots.
//
//   ENTRY_PASSWORD='…' TOUR_URL=http://localhost:3477/ \
//     PLAYWRIGHT=/path/to/node_modules/playwright node scripts/verify-entry-gate.mjs
//
// ENTRY_PASSWORD is the site password, passed only through the environment;
// it is never written here. TOUR_URL defaults to the local dev server.
// The deep-link check defaults to Sand 1101, whose room model is published to
// gh-pages; when checking a local build that does not carry those published
// files, pass DEEP_LINK_HASH and DEEP_LINK_EXPECT for a room it does carry.
// Playwright is not a dependency of this site; point PLAYWRIGHT at any copy
// with Chromium installed. Phone runs are emulated, not real phones.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const base = (process.env.TOUR_URL ?? 'http://localhost:3477/').replace(/\/?$/, '/');
const password = process.env.ENTRY_PASSWORD;
if (!password) {
  console.error('Set ENTRY_PASSWORD to the site password (it is read from the environment only).');
  process.exit(2);
}
const deepHash = process.env.DEEP_LINK_HASH ?? '#/tower/sand/1/sand-1101';
const deepExpect = process.env.DEEP_LINK_EXPECT ?? 'Sand 1101';
const out = fileURLToPath(new URL('../docs/evidence/entry-gate/', import.meta.url));
mkdirSync(out, { recursive: true });

let failures = 0;
const results = [];
const check = (run, label, ok, detail = '') => {
  if (!ok) failures++;
  results.push({ run, label, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${run.padEnd(12)} ${label}${detail !== '' ? `  (${detail})` : ''}`);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shot = async (page, name) => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await page.screenshot({ path: `${out}${name}.jpg`, type: 'jpeg', quality: 82, scale: 'css' });
      return;
    } catch (error) {
      if (attempt >= 2) throw error;
      await sleep(500);
    }
  }
};
const appRequested = (urls) => urls.some((url) => /\/assets\/(App|TowerJourney|PadPage|TourViewer)-/.test(url) || /\/src\/App\.tsx/.test(url));

async function openPage(browser, contextOptions, url = base) {
  const browserContext = await browser.newContext(contextOptions);
  const page = await browserContext.newPage();
  const requests = [];
  const consoleErrors = [];
  const pageErrors = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.locator('#entry-gate').waitFor({ state: 'visible', timeout: 15000 });
  return { browserContext, page, requests, consoleErrors, pageErrors, url };
}

async function gateState(page) {
  return page.evaluate(() => {
    const gate = document.getElementById('entry-gate');
    const root = document.getElementById('root');
    const input = document.getElementById('entry-password');
    const error = document.getElementById('entry-gate-error');
    return {
      gateVisible: !!gate && !gate.hidden && getComputedStyle(gate).display !== 'none',
      rootHidden: !!root && (root.hidden || getComputedStyle(root).display === 'none'),
      rootChildren: root ? root.children.length : -1,
      error: error ? error.textContent : null,
      ariaInvalid: input ? input.getAttribute('aria-invalid') : null,
      session: sessionStorage.getItem('vv-entry-unlocked'),
      local: Object.keys(localStorage),
      docOverflow: document.documentElement.scrollWidth - window.innerWidth,
      bodyOverflow: document.body.scrollWidth - window.innerWidth,
      focused: document.activeElement && document.activeElement.id,
      pointerFine: matchMedia('(pointer: fine)').matches,
      pointerCoarse: matchMedia('(pointer: coarse)').matches,
    };
  });
}

async function waitForApp(page) {
  await page.locator('#root').waitFor({ state: 'visible', timeout: 30000 });
  await page.locator('#root h1').first().waitFor({ state: 'visible', timeout: 30000 });
}

const browser = await playwright.chromium.launch({ headless: true });

// ---------- Desktop, fresh session ----------
{
  const run = '1440x900';
  const { browserContext, page, requests, consoleErrors, pageErrors } = await openPage(browser, { viewport: { width: 1440, height: 900 } });
  let state = await gateState(page);
  check(run, 'gate is visible at entry, app root hidden and empty', state.gateVisible && state.rootHidden && state.rootChildren === 0, JSON.stringify({ gate: state.gateVisible, rootHidden: state.rootHidden, rootChildren: state.rootChildren }));
  check(run, 'app bundle is not requested before unlock', !appRequested(requests), requests.filter((url) => /\/assets\//.test(url)).map((url) => url.split('/').pop()).join(', '));
  check(run, 'no session or local unlock before the password', state.session === null && state.local.length === 0, JSON.stringify({ session: state.session, local: state.local }));
  check(run, 'password field has focus for typing', state.focused === 'entry-password', `focused=${state.focused} fine=${state.pointerFine}`);
  check(run, 'heading and label are exposed to assistive tech', await page.getByRole('heading', { name: /You.re at the gate\. Step inside\./ }).isVisible() && await page.getByLabel('Password', { exact: true }).isVisible());
  await shot(page, '1440x900-01-gate');

  await page.getByRole('button', { name: /Enter the tour/i }).click();
  await page.waitForFunction(() => document.getElementById('entry-gate-error').textContent.length > 0);
  state = await gateState(page);
  check(run, 'empty password is rejected with a message', state.gateVisible && state.rootHidden && state.error === 'Enter the password to continue.' && state.ariaInvalid === 'true', `${state.error} / aria-invalid=${state.ariaInvalid}`);

  await page.locator('#entry-password').fill('x');
  state = await gateState(page);
  check(run, 'editing clears the error state', state.error === '' && state.ariaInvalid === null, `${JSON.stringify(state.error)} / ${state.ariaInvalid}`);

  await page.locator('#entry-password').fill('wrong-pass');
  await page.getByRole('button', { name: 'Show password' }).click();
  let toggle = await page.evaluate(() => ({ type: document.getElementById('entry-password').type, text: document.getElementById('entry-gate-reveal').textContent, pressed: document.getElementById('entry-gate-reveal').getAttribute('aria-pressed'), label: document.getElementById('entry-gate-reveal').getAttribute('aria-label') }));
  check(run, 'Show reveals the typed password', toggle.type === 'text' && toggle.text === 'Hide' && toggle.pressed === 'true' && toggle.label === 'Hide password', JSON.stringify(toggle));
  await page.getByRole('button', { name: 'Hide password' }).click();
  toggle = await page.evaluate(() => ({ type: document.getElementById('entry-password').type, text: document.getElementById('entry-gate-reveal').textContent, pressed: document.getElementById('entry-gate-reveal').getAttribute('aria-pressed'), label: document.getElementById('entry-gate-reveal').getAttribute('aria-label') }));
  check(run, 'Hide masks it again', toggle.type === 'password' && toggle.text === 'Show' && toggle.pressed === 'false' && toggle.label === 'Show password', JSON.stringify(toggle));

  await page.locator('#entry-password').fill('000000');
  await page.locator('#entry-password').press('Enter');
  await page.waitForFunction(() => /match/i.test(document.getElementById('entry-gate-error').textContent));
  state = await gateState(page);
  check(run, 'wrong password stays on the gate', state.gateVisible && state.rootHidden && state.rootChildren === 0 && state.error === 'That password doesn\u2019t match. Try again.' && state.session === null, `${state.error} / session=${state.session}`);
  check(run, 'wrong password requests no app chunk', !appRequested(requests));
  check(run, 'error text sits in an alert region', await page.locator('#entry-gate-error[role="alert"]').isVisible());
  await shot(page, '1440x900-02-gate-error');

  // Typing the password with a space must still match (spaces are ignored).
  const spaced = `${password.slice(0, 2)} ${password.slice(2)}`;
  await page.locator('#entry-password').fill(spaced);
  await page.locator('#entry-password').press('Enter');
  await page.locator('#entry-gate').waitFor({ state: 'hidden', timeout: 30000 });
  await waitForApp(page);
  state = await gateState(page);
  check(run, 'correct password opens the app', !state.gateVisible && !state.rootHidden && state.session === 'v1', JSON.stringify({ gate: state.gateVisible, rootHidden: state.rootHidden, session: state.session }));
  check(run, 'app chunk loads only after unlock', appRequested(requests), requests.filter((url) => /\/assets\/App-|src\/App\.tsx/.test(url)).map((url) => url.split('/').pop()).join(', '));
  await page.waitForFunction(() => /Start outside\.|Walk in\./.test(document.getElementById('root').innerText), null, { timeout: 30000 }).catch(() => {});
  const openedText = await page.locator('#root').innerText();
  check(run, 'tower tour content is on screen', /Start outside\.|Walk in\./.test(openedText), openedText.replace(/\s+/g, ' ').slice(0, 100));
  await sleep(2500);
  await shot(page, '1440x900-03-open');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await sleep(150);
  const early = await page.evaluate(() => ({
    resume: document.documentElement.classList.contains('entry-resume'),
    gateHidden: document.getElementById('entry-gate').hidden,
    gateDisplay: getComputedStyle(document.getElementById('entry-gate')).display,
    rootHidden: document.getElementById('root').hidden,
    dataset: document.documentElement.dataset.entryUnlocked,
  }));
  check(run, 'reload resumes straight into the app, gate hidden before paint', early.resume && early.gateHidden && early.gateDisplay === 'none' && early.dataset === 'true', JSON.stringify(early));
  await waitForApp(page);
  check(run, 'reloaded app content is visible', await page.locator('#root').isVisible() && /Start outside\.|Walk in\./.test(await page.locator('#root').innerText()));

  const tab = await browserContext.newPage();
  const tabRequests = [];
  tab.on('request', (request) => tabRequests.push(request.url()));
  await tab.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await tab.locator('#entry-gate').waitFor({ state: 'visible', timeout: 15000 });
  state = await gateState(tab);
  check(run, 'a second tab starts locked', state.gateVisible && state.rootHidden && state.session === null, JSON.stringify({ gate: state.gateVisible, rootHidden: state.rootHidden, session: state.session }));
  check(run, 'second tab requests no app chunk before unlock', !appRequested(tabRequests));
  check(run, 'no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
  if (consoleErrors.length) console.log(`note ${run} console errors:`, consoleErrors.slice(0, 3));
  await tab.close();
  await browserContext.close();
}

// ---------- Phone, fresh session ----------
{
  const run = '390x844';
  const phoneOptions = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const { browserContext, page, consoleErrors, pageErrors } = await openPage(browser, phoneOptions);
  let state = await gateState(page);
  check(run, 'gate is visible at entry', state.gateVisible && state.rootHidden && state.rootChildren === 0);
  check(run, 'no horizontal overflow', state.docOverflow <= 0 && state.bodyOverflow <= 0, JSON.stringify({ docOverflow: state.docOverflow, bodyOverflow: state.bodyOverflow }));
  const boxes = await page.evaluate(() => {
    const pick = (id) => { const rect = document.getElementById(id).getBoundingClientRect(); const style = getComputedStyle(document.getElementById(id)); return { x: rect.x, y: rect.y, w: rect.width, h: rect.height, visible: style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0 }; };
    return { vw: innerWidth, vh: innerHeight, input: pick('entry-password'), submit: pick('entry-gate-submit'), reveal: pick('entry-gate-reveal'), heading: pick('entry-gate-title') };
  });
  check(run, 'heading, input, reveal and submit fit the viewport', [boxes.input, boxes.reveal, boxes.submit, boxes.heading].every((box) => box.visible && box.x >= 0 && box.x + box.w <= boxes.vw + 0.5), JSON.stringify(boxes));
  check(run, 'submit and reveal are at least 44px tall', boxes.submit.h >= 44 && boxes.reveal.h >= 44, `submit=${boxes.submit.h} reveal=${boxes.reveal.h}`);
  check(run, 'touch device does not autofocus the field or pop the keyboard', state.focused !== 'entry-password' && state.pointerCoarse, `focused=${state.focused} coarse=${state.pointerCoarse}`);
  await shot(page, '390x844-01-gate');

  await page.locator('#entry-password').fill('111111');
  await page.getByRole('button', { name: /Enter the tour/i }).tap();
  await page.waitForFunction(() => /match/i.test(document.getElementById('entry-gate-error').textContent));
  state = await gateState(page);
  check(run, 'wrong password stays on the gate', state.gateVisible && state.rootHidden && state.error === 'That password doesn\u2019t match. Try again.');
  await shot(page, '390x844-02-gate-error');

  await page.locator('#entry-password').fill(password);
  await page.getByRole('button', { name: /Enter the tour/i }).tap();
  await page.locator('#entry-gate').waitFor({ state: 'hidden', timeout: 30000 });
  await waitForApp(page);
  state = await gateState(page);
  check(run, 'correct password opens the app', !state.gateVisible && !state.rootHidden && state.session === 'v1', JSON.stringify({ gate: state.gateVisible, rootHidden: state.rootHidden, session: state.session }));
  check(run, 'unlocked app has no horizontal overflow', state.docOverflow <= 0, `docOverflow=${state.docOverflow}`);
  await sleep(3500);
  await shot(page, '390x844-03-open');
  check(run, 'no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
  if (consoleErrors.length) console.log(`note ${run} console errors:`, consoleErrors.slice(0, 3));
  await browserContext.close();
}

// ---------- Small phone, deep link, fresh session ----------
{
  const run = '320x568';
  const url = `${base}${deepHash}`;
  const { browserContext, page, consoleErrors, pageErrors } = await openPage(browser, { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, url);
  let state = await gateState(page);
  check(run, 'deep link still lands on the gate', state.gateVisible && state.rootHidden && state.rootChildren === 0, JSON.stringify({ gate: state.gateVisible }));
  check(run, 'no horizontal overflow at 320px', state.docOverflow <= 0 && state.bodyOverflow <= 0, JSON.stringify({ docOverflow: state.docOverflow, bodyOverflow: state.bodyOverflow }));
  const layout = await page.evaluate(() => {
    const gate = document.getElementById('entry-gate');
    return { scrollH: gate.scrollHeight, clientH: gate.clientHeight };
  });
  await page.locator('#entry-gate-submit').scrollIntoViewIfNeeded();
  const button = await page.locator('#entry-gate-submit').boundingBox();
  check(run, 'gate scrolls and the submit button is reachable', button && button.x >= 0 && button.x + button.width <= 320 + 0.5 && button.y >= 0 && button.y + button.height <= 568 + 0.5, JSON.stringify({ layout, button }));
  await shot(page, '320x568-01-gate');

  await page.locator('#entry-password').fill(password);
  await page.locator('#entry-gate-submit').tap();
  await page.locator('#entry-gate').waitFor({ state: 'hidden', timeout: 30000 });
  await page.locator('#root').waitFor({ state: 'visible', timeout: 30000 });
  const expectPattern = new RegExp(deepExpect);
  await page.waitForFunction((source) => new RegExp(source).test(document.getElementById('root').innerText), deepExpect, { timeout: 30000 }).catch(() => {});
  const hash = await page.evaluate(() => location.hash);
  const openedFull = await page.locator('#root').innerText();
  check(run, `deep link survives unlock and opens ${deepExpect}`, hash === deepHash && expectPattern.test(openedFull), `${hash} :: ${openedFull.replace(/\s+/g, ' ').slice(0, 180)}`);
  await sleep(1500);
  await shot(page, '320x568-02-deep-link');
  check(run, 'no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
  if (consoleErrors.length) console.log(`note ${run} console errors:`, consoleErrors.slice(0, 3));
  await browserContext.close();
}

await browser.close();
console.log(`\n${results.filter((result) => result.ok).length}/${results.length} checks passed; failures=${failures}`);
writeFileSync(`${out}results.json`, JSON.stringify({ checkedAt: new Date().toISOString(), tourUrl: base, results }, null, 2) + '\n');
process.exit(failures ? 1 : 0);
