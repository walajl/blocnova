/**
 * Recognition check: the offline AI, end to end, in a real browser.
 *
 * Teaches three instruments from drawn pictures, reads the accuracy the screen
 * measures, has a fourth picture recognised, confirms it into a tray that is
 * never saved, then makes the AI forget what this check taught it. Along the
 * way it verifies the claims the screen makes: nothing is added before the
 * agent confirms, and no host is contacted beyond the application's own.
 *
 * The pictures are drawn, not photographed: this checks the machinery — model
 * and WebAssembly files served, embedding, comparison, journal — not how well
 * real instruments are told apart. That figure is the one the screen measures
 * on the hospital's own photos.
 *
 * It refuses to run once instruments have really been learned, because
 * forgetting is per instrument and it would take the hospital's photos with it.
 * What it does leave is one line in the journal (`ai_suggestions`, module
 * `instrument_recognition`): the journal is append-only, and the confirmed
 * proposal of this check is recorded like any other.
 *
 *   BASE_URL=https://blocnova.vercel.app node scripts/demo/recognition-check.mjs
 *   PW_CHROME=<chrome.exe> to use a local Chromium instead of Playwright's.
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'https://blocnova.vercel.app';
const PREFIX = new URL(BASE).pathname.replace(/\/$/, '');
const TAUGHT = 3; // instruments, three pictures each, a fourth of the first kept aside

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
// Hosts reached over the network; blob: and data: URLs never leave the page.
const hosts = new Set();
page.on('request', (r) => {
  const url = new URL(r.url());
  if (url.protocol.startsWith('http')) hosts.add(url.host);
});

await page.goto(BASE, { waitUntil: 'load', timeout: 90000 });
await page.waitForSelector("input[type='password']", { timeout: 90000 });
await page.locator("input[placeholder*='BN-10492']").fill('BN-10006');
await page.locator("input[type='password']").fill('BlocNova2026!');
await page.locator('button:has-text("Vérification")').click();
await page.waitForFunction(
  () => !location.pathname.includes('sign-in') && document.body.innerText.length > 150,
  null,
  { timeout: 60000 },
);
await page.waitForTimeout(2500);

// In-app navigation: the web session lives in memory, a reload signs out.
async function go(path) {
  await page.evaluate((p) => {
    window.history.pushState({}, '', p);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, PREFIX + path);
  await page.waitForTimeout(3000);
}
const body = () => page.locator('body').innerText();

// One drawn "instrument" per kind, on a green drape; `pose` moves and turns it.
async function picture(kind, pose) {
  const dataUrl = await page.evaluate(
    ([k, p]) => {
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 480;
      const g = c.getContext('2d');
      g.fillStyle = `rgb(${52 + 4 * p}, ${118 + 3 * p}, ${102 - 2 * p})`;
      g.fillRect(0, 0, 640, 480);
      g.translate(320 + 22 * (p - 1.5), 240 - 14 * (p - 1.5));
      g.rotate(-0.5 + 0.33 * p);
      g.fillStyle = '#cfd4d9';
      g.strokeStyle = '#7d848b';
      g.lineWidth = 6;
      if (k === 0) {
        // Two crossed blades and two rings.
        for (const a of [-0.16, 0.16]) {
          g.save();
          g.rotate(a);
          g.fillRect(-210, -9, 330, 18);
          g.strokeRect(-210, -9, 330, 18);
          g.restore();
        }
        for (const y of [-52, 52]) {
          g.beginPath();
          g.arc(165, y, 38, 0, Math.PI * 2);
          g.lineWidth = 14;
          g.stroke();
        }
      } else if (k === 1) {
        // A wide angled blade.
        g.fillRect(-200, -34, 300, 68);
        g.strokeRect(-200, -34, 300, 68);
        g.fillRect(60, -34, 68, 190);
        g.strokeRect(60, -34, 68, 190);
      } else {
        // A long grooved handle with a round head.
        g.fillRect(-230, -16, 360, 32);
        g.strokeRect(-230, -16, 360, 32);
        for (let x = -200; x < 0; x += 22) g.strokeRect(x, -16, 6, 32);
        g.beginPath();
        g.arc(170, 0, 46, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      return c.toDataURL('image/jpeg', 0.92);
    },
    [kind, pose],
  );
  return {
    name: `instrument-${kind}-${pose}.jpg`,
    mimeType: 'image/jpeg',
    buffer: Buffer.from(dataUrl.split(',')[1], 'base64'),
  };
}

// The three drawn instruments laid out apart on one drape, as for a count:
// the first top left, the second top right, the third below.
async function tray() {
  const cells = [];
  for (let kind = 0; kind < TAUGHT; kind++) cells.push((await picture(kind, 3)).buffer.toString('base64'));
  const dataUrl = await page.evaluate(async (images) => {
    const c = document.createElement('canvas');
    c.width = 1400;
    c.height = 1100;
    const g = c.getContext('2d');
    g.fillStyle = 'rgb(64, 127, 96)';
    g.fillRect(0, 0, c.width, c.height);
    const spots = [[40, 40], [740, 40], [390, 580]];
    for (let i = 0; i < images.length; i++) {
      const img = new Image();
      img.src = `data:image/jpeg;base64,${images[i]}`;
      await img.decode();
      // Only the instrument: each drawing's own drape is cut away by a mask.
      const cell = document.createElement('canvas');
      cell.width = 640;
      cell.height = 480;
      const k = cell.getContext('2d');
      k.drawImage(img, 0, 0);
      const px = k.getImageData(0, 0, 640, 480);
      for (let p = 0; p < px.data.length; p += 4) {
        const [r, gr, b] = [px.data[p], px.data[p + 1], px.data[p + 2]];
        if (gr - r > 40 && gr - b > 5) px.data[p + 3] = 0;
      }
      k.putImageData(px, 0, 0);
      g.drawImage(cell, spots[i][0], spots[i][1]);
    }
    return c.toDataURL('image/jpeg', 0.92);
  }, cells);
  return { name: 'tray.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') };
}

// ---- 1. Learn ----
await go('/sterilisation/apprendre');
// The guard below must see what has really been learned, so wait until both
// the catalogue and the learned pictures have arrived before reading the page.
const loaded = await page
  .waitForFunction(
    () =>
      /(INS|HTX)-[A-Z0-9]/.test(document.body.innerText) &&
      /pas encore mesurable|retrouvent leur instrument/.test(document.body.innerText),
    null,
    { timeout: 60000 },
  )
  .then(() => true, () => false);
const opened = await body();
check('learning screen opens with the catalogue', loaded && /Apprendre les instruments/.test(opened));
if (!loaded) {
  await browser.close();
  process.exit(1);
}

if (/\bOUBLIER\b/.test(opened) && !process.env.FORCE) {
  console.log('\nInstruments have already been learned here. This check would make the AI forget them;');
  console.log('it stops. Set FORCE=1 only on a demonstration database you are willing to wipe.');
  await browser.close();
  process.exit(2);
}

const instruments = await page.evaluate(() =>
  [...document.querySelectorAll('div')]
    .filter((d) => d.children.length === 0 && /^(INS|HTX)-[A-Z0-9]+(-[A-Z0-9]+)*$/.test(d.textContent ?? ''))
    .map((d) => ({ code: d.textContent, libelle: d.previousElementSibling?.textContent ?? '' })),
);
check('lists the instrument catalogue', instruments.length >= TAUGHT, `${instruments.length} instruments`);

const known = new Set(hosts); // the application and its API: nothing else may appear below
for (let kind = 0; kind < TAUGHT; kind++) {
  const started = Date.now();
  const pictures = [await picture(kind, 0), await picture(kind, 1), await picture(kind, 2)];
  await page.locator("input[type='file']").nth(kind).setInputFiles(pictures);
  // Done when this instrument's chip counts its three pictures.
  await page.waitForFunction(
    (code) =>
      new RegExp(code + String.raw`\s+\S?\s*3 PHOTOS\b`).test(document.body.innerText) ||
      /pas pu être analysée/.test(document.body.innerText),
    instruments[kind].code,
    { timeout: 180000 },
  );
  console.log(`      ${instruments[kind].libelle}: 3 pictures in ${Date.now() - started} ms`);
}
const learned = await body();
check('pictures are analysed and stored', !/pas pu être analysée/.test(learned));
const measured = learned.match(/(\d+) photos sur (\d+) retrouvent leur instrument/);
const percent = learned.match(/PRÉCISION MESURÉE SUR VOS PHOTOS\s+(\d+)\s+%/);
check('measured accuracy is shown', !!measured && !!percent, measured ? `${measured[1]}/${measured[2]} · ${percent?.[1]} %` : '');
check('it is measured on every learned picture', measured?.[2] === String(3 * TAUGHT), measured?.[2] ?? '');

// ---- 2. Recognise ----
await go('/sterilisation/nouveau');
await page.locator('text=Reconnaître par photo (IA)').click();
await page.waitForTimeout(2500);
const card = await body();
check('recognition states its scope', /Proposition de l'IA, à confirmer/.test(card) && /Un instrument par photo, ou toute la boîte étalée/.test(card));

// Earlier screens stay mounted under the stack: aim at this card's own input.
await page
  .locator("div:has(> input[type='file'])", { hasText: "Photographier l'instrument" })
  .locator("input[type='file']")
  .last()
  .setInputFiles(await picture(0, 3));
await page.waitForFunction(
  () => /Aucune de ces propositions|ne reconnaît pas|pas pu être analysée/.test(document.body.innerText),
  null,
  { timeout: 120000 },
);
const proposed = await body();
// Each proposal reads: name, code, then its resemblance as a bar and a number.
const lines = proposed.split('\n').map((l) => l.trim());
const scores = lines
  .map((l, i) => (/^(INS|HTX)-[A-Z0-9]+(-[A-Z0-9]+)*$/.test(l) && /^-?\d\.\d\d$/.test(lines[i + 1] ?? '') ? `${l} ${lines[i + 1]}` : null))
  .filter(Boolean);
check('a picture kept aside yields scored proposals', scores.length > 0, scores.join(' | '));
check('its instrument comes first', (scores[0] ?? '').startsWith(instruments[0].code), instruments[0].libelle);
await page.waitForTimeout(1500);
check(
  'the catalogue drawing is shown beside the proposals',
  (await page.locator('[aria-label^="Dessin du catalogue Holtex"]').count()) > 0,
);
check('the analysed picture is shown', (await page.locator('img[alt="Photo analysée"]').count()) === 1);
check('nothing is added before confirmation', !/: \d+ dans la boîte/.test(proposed));

await page.locator(`[aria-label="Confirmer : ${instruments[0].libelle}"]`).click();
await page.waitForTimeout(2000);
check('confirming adds one to the tray', (await body()).includes(`${instruments[0].libelle} : 1 dans la boîte`));

// The whole tray at once: each instrument found, numbered, confirmed one by one.
await page
  .locator("div:has(> input[type='file'])", { hasText: 'Photographier la boîte étalée' })
  .locator("input[type='file']")
  .last()
  .setInputFiles(await tray());
await page.waitForFunction(
  () => /instruments trouvés sur la photo|ne se détache du champ|pas pu être analysée/.test(document.body.innerText),
  null,
  { timeout: 120000 },
);
const trayText = await body();
const found = trayText.match(/(\d+) instruments trouvés sur la photo/);
check('a tray photo finds each instrument laid out', found?.[1] === String(TAUGHT), found ? `${found[1]} found` : trayText.match(/Aucun instrument[^\n]*/)?.[0] ?? 'nothing');
const firstZone = await page.locator('[aria-label^="Confirmer : Instrument 1, "]').first().getAttribute('aria-label').catch(() => null);
check('instrument 1 is proposed as the first one laid out', firstZone === `Confirmer : Instrument 1, ${instruments[0].libelle}`, firstZone ?? 'no proposal');
check('the tray photo shows numbered zones', (await page.locator('img[aria-label="Photo analysée"], img[alt="Photo analysée"]').count()) >= 2);
check('nothing from the tray is added before confirmation', (await body()).includes(`${instruments[0].libelle} : 1 dans la boîte`));
if (firstZone) {
  await page.locator(`[aria-label="${firstZone}"]`).click();
  await page.waitForTimeout(1500);
}
check('confirming a tray instrument adds it', (await body()).includes(`${instruments[0].libelle} : 2 dans la boîte`));

const foreign = [...hosts].filter((h) => !known.has(h));
check('no host beyond the application and its API is contacted', foreign.length === 0, foreign.join(', '));
check(
  'model and WebAssembly engine are served by the application',
  await page.evaluate(() =>
    ['/models/instruments-v2/model.json', '.wasm'].every((end) =>
      performance.getEntriesByType('resource').some((r) => r.name.startsWith(location.origin) && r.name.endsWith(end)),
    ),
  ),
);

// ---- 3. Forget: leave the AI as it was found ----
await go('/sterilisation/apprendre');
for (let kind = 0; kind < TAUGHT; kind++) {
  await page.locator('text=/^OUBLIER$/ >> visible=true').first().click();
  await page.locator("text=Confirmer l'oubli >> visible=true").first().click();
  await page.waitForTimeout(2500);
}
check('forgetting leaves nothing learned', !/\bOUBLIER\b/.test(await body()));

check('no page error', errors.length === 0, errors[0] ?? '');
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
