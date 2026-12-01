/**
 * Dress rehearsal for the demonstration.
 *
 * Walks the key beats of SCENARIO.md against the deployed site so a broken step
 * is discovered before a jury finds it, not during. Run it after
 * scripts/demo/reset.sql, and run reset again afterwards — this raises a real
 * alert as part of step 5.
 *
 *   npm i -D playwright && npx playwright install chromium
 *   set -a; . ./.env; set +a
 *   BASE_URL=https://blocnova.vercel.app OUTDIR=. node scripts/demo/rehearsal.mjs
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// Variables already exported (CI, a shell) are enough without a .env file.
try {
  process.loadEnvFile('.env');
} catch {}
const { chromium } = require('playwright-core');

const BASE = process.env.BASE_URL ?? 'https://blocnova.vercel.app';
const SUPA = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const CASE = 'cccccccc-0000-0000-0000-000000000001';
const OUT = process.env.OUTDIR ?? 'output/captures';
const R = [];
if (!SUPA || !KEY) {
  throw new Error('Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY.');
}
// GitHub Pages served the old project site under /<repo>, while the jury demo
// now runs on Vercel at the domain root. Normalize both so one rehearsal script
// can audit either cloud target.
const route = (u) => new URL(u).pathname.replace(/^\/blocnova/, '') || '/';
const check = (n, ok, d = '') => { const l = `${ok ? 'PASS' : 'FAIL'}  ${n}${d ? ' — ' + d : ''}`; R.push(l); console.log(l); return ok; };

async function api(path, body, token) {
  const r = await fetch(SUPA + path, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(text.slice(0, 200));
  return text ? JSON.parse(text) : null;
}
const login = (m) => api('/auth/v1/token?grant_type=password',
  { email: `${m.toLowerCase()}@blocnova.local`, password: 'BlocNova2026!' });

const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : { channel: 'chrome' });

async function signIn(page, matricule) {
  // 'load', not 'networkidle': the realtime socket and a slow link can keep the
  // network busy indefinitely. The form field is what actually matters.
  await page.goto(BASE, { waitUntil: 'load', timeout: 90000 });
  await page.waitForSelector("input[type='password']", { timeout: 90000 });
  await page.locator("input[placeholder*='BN-10492']").fill(matricule);
  await page.locator("input[type='password']").fill('BlocNova2026!');
  await page.locator('button:has-text("Vérification")').click();
  // Wait for the sign-in form to go away rather than guessing a duration:
  // the app has to fetch the profile before it knows where to send anyone.
  await page.waitForFunction(
    () => !document.body.innerText.includes('Identifiant médical'),
    { timeout: 45000 },
  ).catch(() => {});
  await page.waitForTimeout(3500);
}

// The web session lives in memory only (a bearer token to patient data is not
// written to localStorage), so a page.goto() reload signs the user out. Move
// through the app the way a user does: change the URL in place and let the
// router pick it up.
async function go(page, path) {
  await page.evaluate((p) => {
    window.history.pushState({}, '', p);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, new URL(BASE).pathname.replace(/\/$/, '') + path);
  await page.waitForLoadState('networkidle').catch(() => {});
}

// Wait for what a check is about to read rather than for a fixed delay: against
// the deployed site, four seconds sometimes read a screen that was still
// loading, and five checks failed on a release that had nothing wrong. A text
// that never comes still fails its check, thirty seconds later.
async function shown(page, texts) {
  await page
    .waitForFunction((list) => list.every((s) => document.body.innerText.includes(s)), texts, { timeout: 30000 })
    .catch(() => {});
  await page.waitForTimeout(1000);
}

// ---- Steps 1-2: CSSD composes, verifies and sterilises a tray -------------
const cssd = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
await signIn(cssd, 'BN-10006');
await cssd.waitForFunction(() => document.body.innerText.includes('TRAY-'), { timeout: 30000 }).catch(() => {});
let t = await cssd.locator('body').innerText();
check('step 1 · agent reaches the Stérilisation module',
  route(cssd.url()) === '/sterilisation' || t.includes('TRAY-'), cssd.url());
check('step 1 · tray inventory visible', t.includes('TRAY-'));
await go(cssd, '/boites');
await cssd.waitForFunction(() => /à stériliser/i.test(document.body.innerText), { timeout: 30000 }).catch(() => {});
check('step 2 · an unsterile tray is present to demonstrate refusal', /à stériliser/i.test(await cssd.locator('body').innerText()));

// ---- Step 3: instrumentiste scans ----------------------------------------
const instru = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
await signIn(instru, 'BN-10004');
t = await instru.locator('body').innerText();
check('carnet · the instrumentiste lands on their dashboard (Interventions du jour)', /interventions du jour/i.test(t));
await go(instru, `/interventions/${CASE}`);
await shown(instru, ['ÉQUIPE', "Je suis l'instrumentiste", "VÉRIFICATION D'IDENTITÉ", 'Aucun plateau scanné']);
t = await instru.locator('body').innerText();
check('carnet · team shown, and the poste can be chosen before the act',
  t.includes('ÉQUIPE') && t.includes("Je suis l'instrumentiste"));
check('carnet · WHO Sign In and Time Out offered', /SIGN IN/i.test(t) && /TIME OUT/i.test(t));
check('step 3 · pre-op screen opens with identity pinned', t.includes("VÉRIFICATION D'IDENTITÉ"));
check('step 3 · no tray scanned yet (clean start)', t.includes('Aucun plateau scanné'));

const tok4 = (await login('BN-10004')).access_token;
let refused = false;
try {
  const bad = await api('/rest/v1/rpc/scanner_boite_intervention', { p_intervention_id: CASE, p_qr_hash: 'deadbeef'.repeat(8) }, tok4);
} catch (e) { refused = /non reconnu|QR/i.test(String(e.message)); }
check('step 3 · an unknown QR is refused', refused);

// ---- Steps 4-5: panseur raises the alert, surgeon receives it live --------
const surgeon = await browser.newPage({ viewport: { width: 1400, height: 950 } });
await signIn(surgeon, 'BN-10003');
check('step 5 · surgeon starts with no alert on screen', !(await surgeon.locator('body').innerText()).includes('ALERTE BLOC'));

const tok5 = (await login('BN-10005')).access_token;
await api('/rest/v1/rpc/enregistrer_checklist', {
  p_intervention_id: CASE, p_phase: 'avant_intervention',
  p_salle_prete: true, p_instrumentiste_prete: true, p_probleme: true,
  p_alerte_chirurgien: true, p_acte_annule: false, p_rien_a_signaler: false,
  p_commentaire: 'Saignement inattendu — chirurgien demandé en salle.',
}, tok5);

const arrived = await surgeon.waitForFunction(
  () => document.body.innerText.includes('ALERTE BLOC'), { timeout: 45000 },
).then(() => true).catch(() => false);
check('step 5 · alert reaches the surgeon live', arrived);
if (arrived) await surgeon.screenshot({ path: `${OUT}/rehearsal-alert.png` });

// ---- Steps 6-7: the count refusal, the closure, and the signature --------
// These were the last steps to be covered here, and they were the ones worth
// covering most: the closure gate and the signature guard both sit on this
// path, and both are enforced by database triggers that no amount of reading
// the code will exercise.
const CASE4 = 'cccccccc-0000-0000-0000-000000000004';
const state = async () => {
  const h = { apikey: KEY, Authorization: 'Bearer ' + (await login('BN-10001')).access_token };
  const i = await fetch(`${SUPA}/rest/v1/interventions?id=eq.${CASE4}&select=statut,salle:salles(statut)`, { headers: h }).then((r) => r.json());
  const c = await fetch(`${SUPA}/rest/v1/comptes_rendus?intervention_id=eq.${CASE4}&select=valide_par`, { headers: h }).then((r) => r.json());
  return { statut: i[0]?.statut, salle: i[0]?.salle?.statut, signed: !!c[0]?.valide_par };
};

const pans = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
await signIn(pans, 'BN-10005');
await go(pans, `/interventions/${CASE4}/cloture`);
await shown(pans, ['OUVERTES', 'Sur la table']);

// Carnet : 15 déclarées au départ, 5 ajoutées pendant l'acte = 20 ouvertes. Le
// panseur compte 15 sur la table et n'a pas encore regardé le paquet.
const plus = (quoi) => pans.locator(`[aria-label="${quoi} : +1"]`).first();
for (let i = 0; i < 15; i++) { await plus('Sur la table').click(); await pans.waitForTimeout(60); }
const t6 = await pans.locator('body').innerText();
check('step 6 · the mismatch is visible before anyone closes', /= 15, ouvertes 20 : recomptez/.test(t6),
  t6.match(/Sur la table \+ dans le paquet = [^\n]*/)?.[0]);
await pans.getByRole('button').filter({ hasText: 'Enregistrer le comptage' }).click();
await pans.waitForTimeout(4000);
check('step 6 · the safety net still calls the total normal',
  /Habituel \d+/.test(await pans.locator('body').innerText()));

await pans.getByRole('button').filter({ hasText: "Clôturer l'intervention" }).click();
await pans.waitForTimeout(3000);
t = await pans.locator('body').innerText();
check('step 6 · closure is refused, with the reason on screen', /Écart de comptage/.test(t),
  t.match(/Écart de comptage.*/)?.[0]?.slice(0, 70));
check('step 6 · and the case is still open in the database', (await state()).statut === 'en_cours');

// Les 5 qui manquaient sont dans le paquet : 15 + 5 = 20.
for (let i = 0; i < 5; i++) { await plus('Dans le paquet').click(); await pans.waitForTimeout(60); }
await pans.waitForTimeout(500);
check('step 6 · the counts reconcile once the packet is counted',
  (await pans.locator('body').innerText()).includes('le compte est juste'));

await pans.getByRole('button').filter({ hasText: 'Enregistrer le comptage' }).click();
await pans.waitForTimeout(5000);
const closeBtn = pans.getByRole('button').filter({ hasText: "Clôturer l'intervention" });

// A reconciled count is not enough on its own: the WHO Sign Out attests it.
await closeBtn.click();
await pans.waitForTimeout(3000);
check('step 6 · closure then waits for the WHO Sign Out',
  /Sign Out\) incomplète/.test(await pans.locator('body').innerText()));
for (const box of await pans.getByRole('checkbox').all()) {
  if ((await box.getAttribute('aria-checked')) !== 'true') await box.click();
}
await pans.getByRole('button').filter({ hasText: 'Enregistrer la checklist' }).click();
await pans.waitForTimeout(4000);
check('step 6 · the Sign Out is recorded complete',
  /\bcomplet\b/i.test(await pans.locator('body').innerText()));

await closeBtn.click();
await pans.waitForTimeout(7000);
check('step 6 · a reconciled case closes', (await state()).statut === 'terminee');

// Acte terminé : la salle passe en nettoyage d'elle-même, l'équipe la déclare propre.
check('carnet · the closed room goes into cleaning by itself', (await state()).salle === 'nettoyage');
for (const box of await pans.getByRole('checkbox').all()) {
  if ((await box.getAttribute('aria-checked')) !== 'true') await box.click();
}
const valider = pans.getByRole('button').filter({ hasText: 'Valider le nettoyage' });
if (await valider.count()) { await valider.first().click(); await pans.waitForTimeout(4000); }
check('carnet · the team declares the room clean', (await state()).salle === 'libre');

const chir = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
await signIn(chir, 'BN-10003');
await chir.waitForFunction(() => /interventions du jour/i.test(document.body.innerText), { timeout: 30000 }).catch(() => {});
check('carnet · the surgeon lands on his dashboard (Interventions du jour)',
  /interventions du jour/i.test(await chir.locator('body').innerText()));
await go(chir, `/interventions/${CASE4}/compte-rendu`);
await chir.waitForTimeout(6000);

// The alert from step 5 is addressed to this surgeon and is still open, so it
// covers the screen and swallows taps until acknowledged. That is the intended
// behaviour — a critical alert should not be dismissible by accident — and it
// is also what the surgeon does in the room before carrying on.
const ack = chir.getByRole('button').filter({ hasText: 'Acquitter' });
if (await ack.count()) {
  await ack.first().click();
  // Wait for the screen itself, not for a fixed delay: the acknowledgement is a
  // round trip to the database, and on a slow link 3.5 s was not always enough.
  await chir
    .waitForFunction(() => !document.body.innerText.includes('ALERTE BLOC'), null, { timeout: 20000 })
    .catch(() => {});
}
check('step 5 · acknowledging the alert releases the screen',
  !(await chir.locator('body').innerText()).includes('ALERTE BLOC'));
check('step 7 · the report assembles from the case record',
  /Hystérectomie|AYARI/.test(await chir.locator('body').innerText()));
const signBtn = chir.getByRole('button').filter({ hasText: 'Valider et signer' });
if (await signBtn.count()) { await signBtn.first().click(); await chir.waitForTimeout(7000); }
check('step 7 · the surgeon signs it', (await state()).signed);

// ---- Step 8: the recall ---------------------------------------------------
const chef = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
await signIn(chef, 'BN-10001');
check('step 8 · chef lands on the dashboard', route(chef.url()) === '/', chef.url());
await chef.waitForFunction(() => document.body.innerText.includes('Salle 0'), { timeout: 30000 }).catch(() => {});
t = await chef.locator('body').innerText();
check("carnet · the chef dashboard carries the day's programme",
  t.includes('PROGRAMME OPÉRATOIRE DU JOUR') && /Salle 0\d/.test(t));
await go(chef, '/sterilisation');
await chef.waitForFunction(() => document.body.innerText.includes('TRAY-'), { timeout: 30000 }).catch(() => {});
check('carnet · the chef sees tray status without composing',
  !(await chef.locator('body').innerText()).includes('Nouvelle boîte'));
await go(chef, '/tracabilite');
await chef.waitForTimeout(4500);
t = await chef.locator('body').innerText();
check('step 8 · exactly one non-conforming cycle is shown', (t.match(/Voir les patients exposés/g) || []).length === 1, `${(t.match(/Voir les patients exposés/g) || []).length} cycle(s)`);
await chef.getByText('Voir les patients exposés').first().click();
// Wait for the panel's content rather than a fixed delay: expanding it issues a
// query, and four seconds was close enough to the boundary to fail sometimes.
await chef
  .waitForFunction(() => document.body.innerText.includes('TRAY-'), { timeout: 30000 })
  .catch(() => {});
t = await chef.locator('body').innerText();
check('step 8 · exposed patients listed with their tray', t.includes('TRAY-'));
await chef.screenshot({ path: `${OUT}/rehearsal-recall.png` });

console.log(`
${R.filter((r) => r.startsWith('PASS')).length}/${R.length} checks passed`);
await browser.close();
process.exit(R.some((r) => r.startsWith('FAIL')) ? 1 : 0);
