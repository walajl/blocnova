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
 *   OUTDIR=. node scripts/demo/rehearsal.mjs
 */
import { chromium } from 'playwright';

const BASE = 'https://walajl.github.io/blocnova';
const SUPA = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const CASE = 'cccccccc-0000-0000-0000-000000000001';
const OUT = process.env.OUTDIR;
const R = [];
// GitHub Pages serves a project site under /<repo>, so every in-app route
// carries that prefix. Comparing against a bare "/sterilisation" would fail on
// the deployed site while passing locally.
const route = (u) => new URL(u).pathname.replace(/^\/blocnova/, '') || '/';
const check = (n, ok, d = '') => { R.push(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? ' — ' + d : ''}`); return ok; };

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

const browser = await chromium.launch();

async function signIn(page, matricule) {
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 });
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

// ---- Steps 1-2: CSSD composes, verifies and sterilises a tray -------------
const cssd = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
await signIn(cssd, 'BN-10006');
check('step 1 · agent lands on Stérilisation', route(cssd.url()) === '/sterilisation', cssd.url());
await cssd.waitForFunction(() => document.body.innerText.includes('TRAY-'), { timeout: 30000 }).catch(() => {});
let t = await cssd.locator('body').innerText();
check('step 1 · tray inventory visible', t.includes('TRAY-'));
check('step 2 · an unsterile tray is present to demonstrate refusal', t.includes('À STÉRILISER'));

// ---- Step 3: instrumentiste scans ----------------------------------------
const instru = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
await signIn(instru, 'BN-10004');
await instru.goto(`${BASE}/interventions/${CASE}`, { waitUntil: 'networkidle', timeout: 60000 });
await instru.waitForTimeout(4000);
t = await instru.locator('body').innerText();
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

// ---- Step 8: the recall ---------------------------------------------------
const chef = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
await signIn(chef, 'BN-10001');
check('step 8 · chef lands on the dashboard', route(chef.url()) === '/', chef.url());
await chef.goto(`${BASE}/tracabilite`, { waitUntil: 'networkidle', timeout: 60000 });
await chef.waitForTimeout(4500);
t = await chef.locator('body').innerText();
check('step 8 · exactly one non-conforming cycle is shown', (t.match(/NON CONFORME/g) || []).length === 1);
await chef.getByText('Voir les patients exposés').first().click();
await chef.waitForTimeout(4000);
t = await chef.locator('body').innerText();
check('step 8 · exposed patients listed with their tray', t.includes('TRAY-'));
await chef.screenshot({ path: `${OUT}/rehearsal-recall.png` });

console.log(R.join('\n'));
await browser.close();
process.exit(R.some((r) => r.startsWith('FAIL')) ? 1 : 0);
