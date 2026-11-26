/**
 * Every 2.x module, action by action, with real sign-ins, against the deployed
 * project: what each role may do succeeds, what it may not is refused, and the
 * result is read back. Also the direct-write attacks closed on 26/11/2026.
 * It writes demo data: run `npm run demo:reset` afterwards (and before a jury).
 *
 *   npm run demo:modules
 */
process.loadEnvFile('.env');
const SUPA = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const CASE1 = 'cccccccc-0000-0000-0000-000000000001';
const CASE2 = 'cccccccc-0000-0000-0000-000000000002';
const CASE4 = 'cccccccc-0000-0000-0000-000000000004';
const R = [];
const check = (n, ok, d = '') => {
  const l = `${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && d ? ' — ' + String(d).slice(0, 160) : ''}`;
  R.push(ok);
  console.log(l);
  return ok;
};

async function http(method, path, token, body, prefer) {
  const r = await fetch(SUPA + path, {
    method,
    headers: {
      apikey: KEY, 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? KEY}`,
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: r.ok, status: r.status, data, message: data?.message ?? (r.ok ? '' : text) };
}
const rpc = (token, fn, args = {}) => http('POST', `/rest/v1/rpc/${fn}`, token, args);
const lire = async (token, path) => {
  const d = (await http('GET', `/rest/v1/${path}`, token)).data;
  return Array.isArray(d) ? d : [];
};
const login = async (m) => (await http('POST', '/auth/v1/token?grant_type=password', null,
  { email: `${m.toLowerCase()}@blocnova.local`, password: 'BlocNova2026!' })).data.access_token;
const tunis = (d = 0) => new Date(Date.now() + d * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

const [chef, surv, chir, instru, pans, agent, resident] = await Promise.all(
  ['BN-10001', 'BN-10002', 'BN-10003', 'BN-10004', 'BN-10005', 'BN-10006', 'BN-10013'].map(login));
const profils = await lire(chef, 'profiles?select=id,matricule,role');
const id = (m) => profils.find((p) => p.matricule === m)?.id;

// ---- Reservation ---------------------------------------------------------------
{
  const [boite] = await lire(chef, 'boites?select=id,code&statut=eq.sterile&order=code.desc&limit=1');
  let r = await rpc(instru, 'reserver_boite', { p_intervention_id: CASE1, p_boite_id: boite.id });
  check('réservation · l\'instrumentiste réserve une boîte stérile', r.ok, r.message);
  r = await rpc(surv, 'reserver_boite', { p_intervention_id: CASE2, p_boite_id: boite.id });
  check('réservation · la même boîte est refusée pour une autre intervention du jour', !r.ok && /déjà réservée/.test(r.message), r.message);
  r = await rpc(resident, 'reserver_boite', { p_intervention_id: CASE2, p_boite_id: boite.id });
  check('réservation · le résident ne réserve pas', !r.ok, r.message);
  r = await rpc(instru, 'annuler_reservation', { p_intervention_id: CASE1, p_boite_id: boite.id });
  check('réservation · annulation', r.ok, r.message);
}

// ---- Direct writes closed on 26/11 -----------------------------------------------
{
  const [sale] = await lire(chef, 'boites?select=id&statut=neq.sterile&limit=1');
  let r = await http('POST', '/rest/v1/intervention_boites', instru,
    { intervention_id: CASE4, boite_id: sale.id, sterilite_confirmee: true });
  check('attaque · associer une boîte non stérile en écrivant la table : refusé', !r.ok, r.status);
  r = await http('PATCH', `/rest/v1/boites?id=eq.${sale.id}`, agent, { statut: 'sterile' }, 'return=representation');
  check('attaque · déclarer une boîte stérile en écrivant la table : refusé', !r.ok || (Array.isArray(r.data) && r.data.length === 0), r.status);
  const [ligne] = await lire(pans, `intervention_consommables?select=consommable_id,quantite_initiale&intervention_id=eq.${CASE4}&limit=1`);
  r = await http('PATCH', `/rest/v1/intervention_consommables?intervention_id=eq.${CASE4}&consommable_id=eq.${ligne.consommable_id}`,
    pans, { quantite_initiale: Math.max(0, ligne.quantite_initiale - 5) }, 'return=representation');
  check('attaque · baisser le total ouvert en cours d\'acte : refusé', !r.ok, r.status);
  r = await http('POST', '/rest/v1/profiles', surv,
    { id: id('BN-10002'), matricule: 'BN-99999', nom: 'X', prenom: 'X', role: 'administrateur' });
  check('attaque · la surveillante se crée un profil administrateur : refusé', !r.ok, r.status);
  r = await http('PATCH', `/rest/v1/interventions?id=eq.${CASE4}`, id('BN-10011') ? await login('BN-10011') : pans,
    { salle_id: null }, 'return=representation');
  check('attaque · un panseur modifie une intervention qui n\'est pas la sienne : refusé', !r.ok || (Array.isArray(r.data) && r.data.length === 0), r.status);
}

// ---- Stock -------------------------------------------------------------------------
{
  const [c] = await lire(surv, 'consommables?select=id,stock&code=eq.CMP-10');
  let r = await rpc(surv, 'entree_stock', { p_consommable_id: c.id, p_quantite: 10, p_lot: 'LOT-TEST', p_peremption: tunis(365) });
  const [apres] = await lire(surv, `consommables?select=stock&id=eq.${c.id}`);
  check('stock · une livraison augmente le stock de 10', r.ok && apres.stock === c.stock + 10, r.message || `${c.stock} → ${apres?.stock}`);
  r = await rpc(surv, 'entree_stock', { p_consommable_id: c.id, p_quantite: 10, p_lot: 'LOT-PERIME', p_peremption: tunis(-1) });
  check('stock · un lot périmé est refusé', !r.ok, r.message);
  r = await rpc(pans, 'entree_stock', { p_consommable_id: c.id, p_quantite: 10 });
  check('stock · le panseur ne saisit pas de livraison', !r.ok, r.message);
  r = await rpc(surv, 'inventaire_stock', { p_consommable_id: c.id, p_quantite: c.stock, p_commentaire: 'retour au chiffre' });
  const [fin] = await lire(surv, `consommables?select=stock&id=eq.${c.id}`);
  check('stock · l\'inventaire remplace le chiffre', r.ok && fin.stock === c.stock, r.message);
}

// ---- Non-conformity ------------------------------------------------------------------
{
  const texte = `Essai modules ${Date.now()}`;
  // A non-conformity names its tray or cycle (the database refuses one without).
  const [boite] = await lire(chef, 'boites?select=id&order=code&limit=1');
  let r = await rpc(pans, 'signaler_non_conformite', { p_categorie: 'materiel', p_description: texte, p_gravite: 'info', p_boite_id: boite.id });
  check('non-conformité · sans boîte ni cycle, elle est refusée', !(await rpc(pans, 'signaler_non_conformite', { p_categorie: 'materiel', p_description: 'x' })).ok);
  check('non-conformité · le panseur la signale', r.ok, r.message);
  // The function returns the new non-conformity id.
  const nc = { id: typeof r.data === 'string' ? r.data : r.data?.id };
  r = await rpc(surv, 'assigner_anomalie', { p_anomalie_id: nc?.id, p_assigne_a: id('BN-10005'), p_echeance: tunis(2) });
  check('non-conformité · la surveillante l\'assigne avec une échéance', r.ok, r.message);
  r = await rpc(resident, 'cloturer_anomalie', { p_anomalie_id: nc?.id, p_action_corrective: 'x' });
  check('non-conformité · le résident ne la clôture pas', !r.ok, r.message);
  r = await rpc(surv, 'cloturer_anomalie', { p_anomalie_id: nc?.id, p_action_corrective: 'Instrument remplacé (essai)' });
  check('non-conformité · elle se clôture avec l\'action corrective', r.ok, r.message);
}

// ---- Equipment and leak test --------------------------------------------------------------
{
  const [endo] = await lire(chef, 'materiels?select=id,statut&code=eq.END-GAS-01');
  let r = await rpc(instru, 'controler_materiel', { p_materiel_id: endo.id, p_moment: 'apres_utilisation', p_items: { propre: true } });
  check('matériel · un endoscope après usage sans test d\'étanchéité : refusé', !r.ok, r.message);
  r = await rpc(instru, 'controler_materiel', { p_materiel_id: endo.id, p_moment: 'apres_utilisation', p_items: { propre: true }, p_etancheite: false, p_commentaire: "Fuite au test d'étanchéité (essai)" });
  const [hs] = await lire(chef, `materiels?select=statut&id=eq.${endo.id}`);
  check('matériel · une fuite met l\'endoscope hors service', r.ok && hs.statut === 'hors_service', r.message || hs?.statut);
  r = await rpc(pans, 'remettre_materiel_en_service', { p_materiel_id: endo.id, p_commentaire: 'x' });
  check('matériel · le panseur ne le remet pas en service', !r.ok, r.message);
  r = await rpc(agent, 'remettre_materiel_en_service', { p_materiel_id: endo.id, p_commentaire: 'Réparé, test conforme (essai)' });
  const [ok] = await lire(chef, `materiels?select=statut&id=eq.${endo.id}`);
  check('matériel · l\'agent le remet en service', r.ok && ok.statut === 'disponible', r.message || ok?.statut);
}

// ---- Absences and duty ----------------------------------------------------------------------
{
  const jour = tunis(3);
  let r = await rpc(surv, 'marquer_absence', { p_profile_id: id('BN-10012'), p_jour: jour, p_motif: 'conge' });
  check('absences · la surveillante marque une absence', r.ok, r.message);
  r = await rpc(surv, 'planifier_garde', { p_profile_id: id('BN-10012'), p_jour: jour, p_type: 'nuit' });
  check('gardes · une personne absente ne peut pas être mise de garde', !r.ok, r.message);
  r = await rpc(pans, 'planifier_garde', { p_profile_id: id('BN-10011'), p_jour: jour, p_type: 'nuit' });
  check('gardes · le panseur ne planifie pas', !r.ok, r.message);
  r = await rpc(surv, 'annuler_absence', { p_profile_id: id('BN-10012'), p_jour: jour });
  check('absences · l\'absence s\'annule', r.ok, r.message);
}

// ---- Messages ---------------------------------------------------------------------------------
{
  const corps = `Essai modules ${Date.now()}`;
  let r = await rpc(instru, 'envoyer_message', { p_corps: corps, p_destinataire_id: id('BN-10006') });
  check('messages · l\'instrumentiste écrit à l\'agent', r.ok, r.message);
  const [m] = await lire(agent, `messages?select=id,lu_at&corps=eq.${encodeURIComponent(corps)}`);
  check('messages · l\'agent le reçoit', !!m);
  r = await rpc(resident, 'envoyer_message', { p_corps: 'x', p_destinataire_id: id('BN-10006') });
  check('messages · le résident n\'écrit pas', !r.ok, r.message);
  r = await rpc(agent, 'marquer_message_lu', { p_message_id: m?.id });
  const [lu] = await lire(agent, `messages?select=lu_at&id=eq.${m?.id}`);
  check('messages · l\'agent le marque lu', r.ok && !!lu?.lu_at, r.message);
  const autres = await lire(chir, `messages?select=id&corps=eq.${encodeURIComponent(corps)}`);
  check('messages · un tiers ne le lit pas', autres.length === 0);
}

// ---- Tasks -------------------------------------------------------------------------------------
{
  const r = await rpc(agent, 'taches_sterilisation', {});
  check('tâches · l\'agent lit les boîtes à traiter', r.ok && Array.isArray(r.data), r.message);
  check('tâches · sans aucune identité de patient', r.ok && !JSON.stringify(r.data).match(/"(nom|prenom|mrn)"/));
}

const passes = R.filter(Boolean).length;
console.log(`\n${passes}/${R.length} actions vérifiées`);
console.log('Remettez la démonstration en place : npm run demo:reset');
process.exit(passes === R.length ? 0 : 1);
