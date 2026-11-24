// Remet la démonstration en place, le matin du jury : `npm run demo:reset`.
// Lit .env (SUPABASE_PROJECT_REF, SUPABASE_DB_PASSWORD), exécute reset.sql dans une
// transaction et affiche le bilan. Sans psql : les lignes « \set » sont retirées.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ici = path.dirname(fileURLToPath(import.meta.url));
const racine = path.join(ici, '..', '..');
const env = Object.fromEntries(
  fs.readFileSync(path.join(racine, '.env'), 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trimStart().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]),
);
if (!env.SUPABASE_PROJECT_REF || !env.SUPABASE_DB_PASSWORD) {
  console.error('SUPABASE_PROJECT_REF ou SUPABASE_DB_PASSWORD manquant dans .env');
  process.exit(1);
}

const sql = fs.readFileSync(path.join(ici, 'reset.sql'), 'utf8').split(/\r?\n/).filter((l) => !l.startsWith('\\')).join('\n');
const client = new pg.Client({
  host: env.POOLER_HOST || 'aws-1-eu-west-1.pooler.supabase.com',
  port: 5432,
  database: 'postgres',
  user: `postgres.${env.SUPABASE_PROJECT_REF}`,
  password: env.SUPABASE_DB_PASSWORD,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
try {
  const resultats = [await client.query(`begin;\n${sql}\ncommit;`)].flat();
  const bilan = resultats.reverse().find((r) => r.rows?.length);
  console.table(bilan?.rows ?? []);
  console.log('Démonstration prête. Les boîtes stériles restent valables environ 27 jours.');
} catch (e) {
  await client.query('rollback').catch(() => {});
  console.error('Échec, rien n\'a été modifié :', e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
