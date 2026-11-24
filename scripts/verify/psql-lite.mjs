// Runs a verification suite without psql: `node scripts/verify/psql-lite.mjs scripts/verify/bypass.sql`.
// Understands what the suites use: \echo, \set (ignored: errors always stop), a
// one-line `select ... \gset`, and :'var' substitution. NOTICE/WARNING are printed.
// ponytail: line-based, no multi-line \gset; install psql if a suite needs more.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const env = Object.fromEntries(
  fs.readFileSync(path.join(racine, '.env'), 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trimStart().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]),
);
const fichier = process.argv[2];
if (!fichier) throw new Error('usage: node scripts/verify/psql-lite.mjs <suite.sql>');

const client = new pg.Client({
  host: env.POOLER_HOST || 'aws-1-eu-west-1.pooler.supabase.com',
  port: 5432,
  database: 'postgres',
  user: `postgres.${env.SUPABASE_PROJECT_REF}`,
  password: env.SUPABASE_DB_PASSWORD,
  ssl: { rejectUnauthorized: false },
});
client.on('notice', (n) => console.log(n.severity === 'NOTICE' ? n.message : `${n.severity}: ${n.message}`));

const vars = {};
const subst = (sql) => sql.replace(/:'([a-z_]+)'/g, (m, v) => (v in vars ? `'${String(vars[v]).replace(/'/g, "''")}'` : m));
let tampon = [];
const vider = async () => {
  const sql = tampon.join('\n');
  tampon = [];
  if (!sql.trim()) return;
  // Some suites report through `select ligne from resultat`: print one-column results, as psql would.
  for (const r of [await client.query(subst(sql))].flat()) {
    if (r.fields?.length === 1) for (const row of r.rows) console.log(Object.values(row)[0]);
  }
};

await client.connect();
try {
  for (const ligne of fs.readFileSync(fichier, 'utf8').split(/\r?\n/)) {
    const echo = ligne.match(/^\s*\\echo\s?(.*)$/);
    if (echo) {
      await vider();
      console.log(echo[1].replace(/^'(.*)'$/, '$1'));
    } else if (/^\s*\\set\b/.test(ligne)) {
      continue;
    } else if (/\\gset\s*$/.test(ligne)) {
      await vider();
      const { rows } = await client.query(subst(ligne.replace(/\\gset\s*$/, '')));
      Object.assign(vars, rows[0] ?? {});
    } else {
      tampon.push(ligne);
    }
  }
  await vider();
} catch (e) {
  console.error(`ERROR: ${e.message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
