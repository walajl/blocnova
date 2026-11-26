// Every callable database function × every role, in one transaction that rolls back.
// Each function is called with null arguments as each role: a refusal on the role gate
// raises SQLSTATE 42501, anything else (a validation error, or success) means the role
// got past the gate. The result is compared with the role contract the function itself
// declares (has_role(...) in its body); a mismatch is a hole or a lock-out.
// Usage: node scripts/verify/matrice.mjs
import pg from 'pg';

process.loadEnvFile('.env');
const env = process.env;
const ROLES = ['chef_service', 'surveillant', 'chirurgien', 'instrumentiste', 'panseur',
  'agent_sterilisation', 'resident', 'administrateur'];

const client = new pg.Client({
  host: env.POOLER_HOST || 'aws-1-eu-west-1.pooler.supabase.com', port: 5432, database: 'postgres',
  user: `postgres.${env.SUPABASE_PROJECT_REF}`, password: env.SUPABASE_DB_PASSWORD, ssl: { rejectUnauthorized: false },
});
await client.connect();

const { rows: fonctions } = await client.query(`
  select p.oid, p.proname, p.pronargs, pg_get_function_identity_arguments(p.oid) args, p.prosrc
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
     and has_function_privilege('authenticated', p.oid, 'execute')
   order by p.proname`);
const { rows: profils } = await client.query(
  `select distinct on (role) role, id from public.profiles where actif order by role, matricule`);
const idDe = Object.fromEntries(profils.map((p) => [p.role, p.id]));

// The roles a function admits, read from its first has_role(...) gate; null = no gate.
const contrat = (src) => {
  const m = src.match(/not\s+public\.has_role\(([^)]*)\)/i);
  return m ? m[1].split(',').map((s) => s.trim().replace(/'/g, '')) : null;
};

// Refusals that depend on the arguments, not the role: called without them, the function
// rightly refuses. Each one was read in the function body (26/11/2026).
const CONTEXTUELS = {
  // instrumentiste and panseur only do the « retour » step; null is not « retour ».
  'etape_retraitement:instrumentiste': true, 'etape_retraitement:panseur': true,
  // the surgeon signs only the report of a case he operated; no case given, not his.
  'signer_compte_rendu_operatoire:chirurgien': true, 'valider_compte_rendu:chirurgien': true,
};
const ecarts = [];
let cas = 0;
await client.query('begin');
for (const f of fonctions) {
  const attendu = contrat(f.prosrc);
  if (!attendu) continue; // no role gate: reads guarded by RLS, or helpers
  for (const role of ROLES) {
    if (!idDe[role]) continue;
    cas++;
    await client.query('savepoint s');
    let refuse = false;
    let message = '';
    try {
      await client.query(`select set_config('request.jwt.claims', $1, true)`,
        [JSON.stringify({ sub: idDe[role], role: 'authenticated' })]);
      await client.query('set local role authenticated');
      const nuls = Array.from({ length: f.pronargs }, () => 'null').join(', ');
      await client.query(`select public.${f.proname}(${nuls})`);
    } catch (e) {
      refuse = e.code === '42501';
      message = e.message;
    }
    await client.query('rollback to savepoint s');
    const doit = attendu.includes(role);
    if (doit === refuse && !CONTEXTUELS[`${f.proname}:${role}`]) ecarts.push(`${f.proname}(${f.args}) · ${role} · attendu ${doit ? 'autorisé' : 'refusé'} · obtenu ${refuse ? 'refus' : 'passage'} — ${message.slice(0, 90)}`);
  }
}
await client.query('rollback');
await client.end();

console.log(`${cas} cas (fonction × rôle) sur ${fonctions.length} fonctions appelables`);
if (ecarts.length) {
  console.log(`${ecarts.length} écart(s) :`);
  for (const e of ecarts) console.log('  ' + e);
  process.exitCode = 1;
} else {
  console.log('Aucun écart : chaque rôle passe exactement les portes que la fonction déclare.');
}
