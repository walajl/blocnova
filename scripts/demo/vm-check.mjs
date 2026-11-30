// First-install check of a hospital server (deploy/), run from a workstation:
//   VM_URL=http://<ip> VM_ANON=<ANON_KEY> VM_CHEF=BN-00001 VM_CODE=<code> node scripts/demo/vm-check.mjs
//   over https: VM_URL=https://<ip> VM_API=https://<ip> VM_SPKI=<hash> NODE_EXTRA_CA_CERTS=<blocnova-ca.crt>
// Creates one account per role through Personnel's server function, signs each
// one in, then opens every page of its menu in Chrome and reports page errors,
// failed requests and error banners. Leaves the created accounts (test server only).
import { chromium } from 'playwright-core';

const SITE = process.env.VM_URL; const API = process.env.VM_API ?? `${SITE}:8000`; const ANON = process.env.VM_ANON;
const ROLES = ['chirurgien', 'instrumentiste', 'panseur', 'agent_sterilisation', 'surveillant', 'resident', 'administrateur'];
const PAGES = ['/', '/agenda', '/programme', '/interventions', '/boites', '/sterilisation', '/sterilisation/cycles',
  '/supervision', '/tracabilite', '/alertes', '/non-conformites', '/releve', '/journal', '/stocks', '/materiel',
  '/gardes', '/formation', '/messages', '/rapports', '/settings', '/systeme', '/personnel', '/statistiques',
  '/recherche', '/scanner'];
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };

async function api(path, body, token) {
  const r = await fetch(API + path, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json',
    authorization: `Bearer ${token ?? ANON}` }, body: JSON.stringify(body) });
  const t = await r.text(); return { status: r.status, data: t ? JSON.parse(t) : null };
}
const email = (m) => `${m.toLowerCase()}@blocnova.local`;
const login = (m, p) => api('/auth/v1/token?grant_type=password', { email: email(m), password: p });

const chef = await login(process.env.VM_CHEF, process.env.VM_CODE);
ok(chef.status === 200, 'le premier chef de service se connecte');
const comptes = [[process.env.VM_CHEF, process.env.VM_CODE, 'chef_service']];
for (const [i, role] of ROLES.entries()) {
  const m = `BN-${process.env.VM_SERIE ?? "001"}0${i}`;
  const r = await api('/functions/v1/admin-users', { action: 'create', matricule: m, nom: 'Essai', prenom: role, role }, chef.data.access_token);
  const code = r.data?.password ?? r.data?.temporary_password ?? r.data?.code;
  if (r.status === 409 && /already|existe/i.test(r.data?.message ?? '')) { console.log(`(compte ${m} déjà créé)`); continue; }
  ok(r.status === 200 && code, `Personnel crée un compte ${role} (${r.status} ${r.data?.message ?? ''})`);
  if (code) { ok((await login(m, code)).status === 200, `${role} se connecte`); comptes.push([m, code, role]); }
}

// VM_SPKI: the https server's key hash, so Chrome trusts the local authority's certificate.
const browser = await chromium.launch({ channel: 'chrome', args: process.env.VM_SPKI ? [`--ignore-certificate-errors-spki-list=${process.env.VM_SPKI}`] : [] });
for (const [m, code, role] of comptes) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(`js: ${e.message.slice(0, 120)}`));
  page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(API)) erreurs.push(`${r.status()} ${r.url().replace(API, '').slice(0, 90)}`); });
  // Chrome's first navigation on this workstation sometimes hangs while the server
  // answers in under a second (curl): try again rather than report a false failure.
  for (let essai = 1; ; essai++) {
    const ok = await page.goto(SITE, { waitUntil: 'commit', timeout: 20000 }).then(() => true, () => false);
    if (ok || essai === 3) break;
  }
  await page.waitForSelector("input[type='password']", { timeout: 60000 });
  await page.locator("input[placeholder*='BN-10492']").fill(m);
  await page.locator("input[type='password']").fill(code);
  await page.locator('button:has-text("Vérification")').click();
  await page.waitForFunction(() => !document.body.innerText.includes('Identifiant médical'), { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(3000);
  ok(!(await page.locator('body').innerText()).includes('Identifiant médical'), `${role} : connexion dans le navigateur`);
  if (SITE.startsWith('https:')) ok(await page.evaluate(() => window.isSecureContext && !!navigator.mediaDevices?.getUserMedia), `${role} : https, caméra disponible`);
  for (const p of PAGES) {
    const avant = erreurs.length;
    await page.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate')); }, p);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(1500);
    const texte = await page.locator('main').first().innerText().catch(() => '');
    const banniere = /impossible de charger|erreur inattendue|une erreur est survenue/i.test(texte);
    ok(erreurs.length === avant && !banniere, `${role} ${p}${banniere ? ' (bandeau d\'erreur)' : ''}${erreurs.slice(avant).map((e) => `\n        ${e}`).join('')}`);
  }
  await page.close();
}
await browser.close();
console.log(fails ? `\n${fails} échec(s)` : '\nTout passe.');
process.exit(fails ? 1 : 0);
