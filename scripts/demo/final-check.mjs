/**
 * Final check: every role, every screen it can reach, on a PC and on a phone.
 *
 * The rehearsal walks the demonstration story; this walks the whole map. For
 * each role it signs in, follows the navigation the role actually has, opens
 * the key detail screens, and fails on anything a user would see go wrong:
 * a page error, the error boundary, an error state, a phone tab label cut off,
 * or a screen that stays blank. It changes no data.
 *
 *   BASE_URL=https://blocnova.vercel.app node scripts/demo/final-check.mjs
 *   PW_CHROME=<chrome.exe> to use a local Chromium instead of Playwright's.
 */
import fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const BASE = process.env.BASE_URL ?? 'https://blocnova.vercel.app';
const PREFIX = new URL(BASE).pathname.replace(/\/$/, '');
const CASE1 = 'cccccccc-0000-0000-0000-000000000001';
const CASE4 = 'cccccccc-0000-0000-0000-000000000004';
const TRAY = process.env.TRAY_ID ?? '';

const ROLES = [
  // Since 1.7 every role lands on its own dashboard at « / ». The screens of 1.8 to
  // 2.5 are listed so the phone pass opens them too (it only clicks the bottom tabs).
  { m: 'BN-10001', role: 'chef_service', landing: '/', extra: [`/interventions/${CASE1}`, '/sterilisation/cycles', ...(TRAY ? [`/sterilisation/${TRAY}`] : []), '/stocks', '/materiel', '/statistiques', '/journal', '/personnel', '/non-conformites'] },
  { m: 'BN-10002', role: 'surveillant', landing: '/', extra: [`/interventions/${CASE4}/cloture`, '/sterilisation/nouveau', '/gardes', '/releve', '/boites'] },
  { m: 'BN-10003', role: 'chirurgien', landing: '/', extra: [`/interventions/${CASE4}`, `/interventions/${CASE4}/compte-rendu`, '/messages', '/formation'] },
  { m: 'BN-10004', role: 'instrumentiste', landing: '/', extra: [`/interventions/${CASE1}`, `/interventions/${CASE4}/per-op`, '/materiel', '/scanner'] },
  { m: 'BN-10005', role: 'panseur', landing: '/', extra: [`/interventions/${CASE4}/cloture`, `/interventions/${CASE1}`, '/non-conformites'] },
  { m: 'BN-10006', role: 'agent_sterilisation', landing: '/', extra: ['/sterilisation/nouveau', '/sterilisation/cycles', '/sterilisation/apprendre', '/rapports', '/boites'] },
  { m: 'BN-10013', role: 'resident', landing: '/', extra: [`/interventions/${CASE1}`, '/gardes'] },
];
// Search is in every role's navigation, but under "Plus" on phones: open it
// directly as well, so no role can lose it without this noticing.
for (const r of ROLES) r.extra.push('/recherche');

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

// Le Chrome installé sur le PC : pas de navigateur à télécharger.
const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : { channel: 'chrome' });

async function open(matricule, viewport) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await page.goto(BASE, { waitUntil: 'load', timeout: 90000 });
  await page.waitForSelector("input[type='password']", { timeout: 90000 });
  await page.locator("input[placeholder*='BN-10492']").fill(matricule);
  await page.locator("input[type='password']").fill('BlocNova2026!');
  await page.locator('button:has-text("Vérification")').click();
  for (let i = 0; i < 45; i++) {
    await page.waitForTimeout(1000);
    const path = new URL(page.url()).pathname.slice(PREFIX.length) || '/';
    if (path !== '/sign-in' && (await page.locator('body').innerText()).length > 150) break;
  }
  await page.waitForTimeout(2500);
  return { page, errors };
}

// In-app navigation: the web session lives in memory, a reload signs out.
async function go(page, path) {
  await page.evaluate((p) => {
    window.history.pushState({}, '', p);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, PREFIX + path);
  await page.waitForTimeout(3500);
}

// Every page the check opens is saved as a picture, for a person (or the
// assistant) to look at: alignment and readability are not things a script can judge.
// output/captures/<n>-<telephone|pc>-<path>.png, emptied at each run.
const CAPTURES = fileURLToPath(new URL('../../output/captures/', import.meta.url));
fs.rmSync(CAPTURES, { recursive: true, force: true });
fs.mkdirSync(CAPTURES, { recursive: true });
let numero = 0;
async function capture(page) {
  const largeur = page.viewportSize()?.width ?? 0;
  const chemin = new URL(page.url()).pathname.replace(/^\/+|\/+$/g, '').replace(/[^a-z0-9-]+/gi, '_') || 'accueil';
  const nom = `${String(++numero).padStart(3, '0')}-${largeur < 600 ? 'telephone' : 'pc'}-${chemin.slice(0, 60)}.png`;
  await page.screenshot({ path: join(CAPTURES, nom), fullPage: true }).catch((e) => console.log(`capture ${nom} : ${e.message}`));
}

// Accessibility (npm run demo:a11y): axe-core on every page the check opens, WCAG 2.0 to
// 2.2 A and AA. A report, not a gate: output/a11y/axe.json, summed up at the end. It holds
// page HTML with demo patient names, so output/a11y/ is never committed.
const A11Y = process.env.A11Y === '1' || process.argv.includes('--a11y');
const AXE = A11Y ? fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8') : '';
const audits = [];
let contexte = '';
async function auditer(page) {
  if (!A11Y) return;
  try {
    await page.addScriptTag({ content: AXE });
    const violations = await page.evaluate(async () =>
      (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }))
        .violations.map((v) => ({ id: v.id, impact: v.impact, aide: v.help, noeuds: v.nodes.slice(0, 5).map((n) => n.html.slice(0, 200)) })),
    );
    audits.push({ contexte, largeur: page.viewportSize()?.width, chemin: new URL(page.url()).pathname, violations });
  } catch (e) {
    audits.push({ contexte, chemin: page.url(), erreur: e.message.slice(0, 160) });
  }
}

async function screenOk(page) {
  // Give a slow screen the time to draw before calling it blank: a fixed delay
  // alone once failed a case screen that was simply still loading.
  await page
    .waitForFunction(() => document.body.innerText.replace(/\s+/g, '').length >= 60, null, { timeout: 15000 })
    .catch(() => {});
  await capture(page);
  await auditer(page);
  const text = await page.locator('body').innerText();
  if (/Une erreur inattendue est survenue/.test(text)) return 'error boundary';
  if (/Une erreur est survenue/.test(text)) return 'error state';
  if (text.replace(/\s+/g, '').length < 60) return 'blank screen';
  return null;
}

// What a phone cuts off: anything visible that is drawn past the screen's edge.
// The page itself does not scroll sideways when that happens — the app clips
// it — so the page's scroll width says nothing: 1.2.0 shipped a button half off
// the screen with that check green. Regions meant to scroll sideways, like the
// room timeline, are left out.
async function pastTheEdge(page) {
  return page.evaluate(() => {
    const width = window.innerWidth;
    const scrollsSideways = (el) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const overflow = getComputedStyle(p).overflowX;
        if ((overflow === 'auto' || overflow === 'scroll') && p.scrollWidth > p.clientWidth + 1) return true;
      }
      return false;
    };
    const cut = new Set();
    for (const el of document.querySelectorAll('[role="button"], button, input, img, [dir="auto"]')) {
      if (el.offsetParent === null) continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const overRight = box.right > width + 1 && box.left < width;
      const overLeft = box.left < -1 && box.right > 0;
      if ((overRight || overLeft) && !scrollsSideways(el)) {
        cut.add((el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40));
      }
    }
    return [...cut];
  });
}

for (const r of ROLES) {
  contexte = r.role;
  // ---- PC ----
  const { page, errors } = await open(r.m, { width: 1440, height: 1000 });
  const landed = new URL(page.url()).pathname.slice(PREFIX.length) || '/';
  check(`${r.role} · lands on ${r.landing}`, landed === r.landing, landed);

  const hrefs = await page.evaluate(() =>
    [...document.querySelectorAll('[role="link"]')].map((a) => a.textContent?.trim()).filter(Boolean),
  );
  // Each page has its own links (the dashboard's tiles, a table's « Voir »): count
  // them once on the landing page, then come back to it and find each by its name.
  for (const label of [...new Set(hrefs)]) {
    await go(page, r.landing);
    const lien = page.locator('[role="link"]').filter({ hasText: label }).first();
    const trouve = await lien.click({ timeout: 10000 }).then(() => true, () => false);
    if (!trouve) {
      check(`${r.role} · PC · ${label}`, false, 'lien introuvable');
      continue;
    }
    await page.waitForTimeout(3500);
    const problem = await screenOk(page);
    check(`${r.role} · PC · ${label}`, !problem, problem ?? new URL(page.url()).pathname);
  }
  for (const path of r.extra) {
    await go(page, path);
    const problem = await screenOk(page);
    check(`${r.role} · PC · ${path}`, !problem, problem ?? '');
  }
  check(`${r.role} · PC · no page error`, errors.length === 0, errors[0] ?? '');
  await page.close();

  // ---- Phone ----
  const phone = await open(r.m, { width: 390, height: 844 });
  const tabs = phone.page.locator('[role="tab"]');
  const n = await tabs.count();
  check(`${r.role} · phone · at most 4 bottom tabs`, n > 0 && n <= 4, `${n}`);
  const cut = await phone.page.evaluate(() =>
    [...document.querySelectorAll('[role="tab"] [dir="auto"]')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
      .map((el) => el.textContent),
  );
  check(`${r.role} · phone · no tab label cut off`, cut.length === 0, cut.join(', '));
  for (let i = 0; i < n; i++) {
    const label = (await tabs.nth(i).innerText()).replace(/\s+/g, ' ').trim();
    await tabs.nth(i).click();
    await phone.page.waitForTimeout(3000);
    const problem = await screenOk(phone.page);
    check(`${r.role} · phone · ${label}`, !problem, problem ?? '');
    const cutOff = await pastTheEdge(phone.page);
    check(`${r.role} · phone · ${label} · nothing cut off at the edge`, cutOff.length === 0, cutOff.join(' | '));
  }
  // The detail screens too: a phone is where the instrumentiste and the
  // sterilisation agent actually open them.
  for (const path of r.extra) {
    await go(phone.page, path);
    const problem = await screenOk(phone.page);
    check(`${r.role} · phone · ${path}`, !problem, problem ?? '');
    const cutOff = await pastTheEdge(phone.page);
    check(`${r.role} · phone · ${path} · nothing cut off at the edge`, cutOff.length === 0, cutOff.join(' | '));
  }
  const wide = await phone.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(`${r.role} · phone · no sideways page scroll`, !wide);
  check(`${r.role} · phone · no page error`, phone.errors.length === 0, phone.errors[0] ?? '');
  await phone.page.close();
}

// ---- Arabic, right to left ----
{
  const { page, errors } = await open('BN-10001', { width: 1440, height: 1000 });
  await go(page, '/settings');
  await page.locator('[aria-label="العربية"]').first().click({ timeout: 30000 });
  await page.waitForTimeout(1500);
  await go(page, '/');
  const text = await page.locator('body').innerText();
  check('arabic · dashboard renders in Arabic', /لوحة القيادة/.test(text));
  const problem = await screenOk(page);
  check('arabic · no error state', !problem, problem ?? '');
  check('arabic · no page error', errors.length === 0, errors[0] ?? '');
  await page.close();
}

if (A11Y) {
  const dossier = new URL('../../output/a11y/', import.meta.url);
  fs.mkdirSync(dossier, { recursive: true });
  fs.writeFileSync(new URL('axe.json', dossier), JSON.stringify(audits, null, 2));
  const parRegle = new Map();
  for (const a of audits) {
    for (const v of a.violations ?? []) {
      const e = parRegle.get(v.id) ?? { impact: v.impact, aide: v.aide, pages: 0 };
      e.pages++;
      parRegle.set(v.id, e);
    }
  }
  console.log(`\nAccessibilité : ${audits.length} pages auditées, ${parRegle.size} règle(s) en défaut (output/a11y/axe.json)`);
  for (const [id, e] of [...parRegle].sort((a, b) => b[1].pages - a[1].pages)) {
    console.log(`  ${e.impact.padEnd(9)} ${id} · ${e.pages} page(s) · ${e.aide}`);
  }
}

console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
