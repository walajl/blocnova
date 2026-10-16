#!/usr/bin/env bash
#
# Verify the BlocNova schema against a stock PostgreSQL instance.
#
# Builds a throwaway database, applies the Supabase compatibility shim, then
# every migration in order, the seed, and the assertion suite. Existing
# databases on the server are untouched.
set -euo pipefail

export PATH="/c/Program Files/PostgreSQL/17/bin:$PATH"
DB="${BLOCNOVA_VERIFY_DB:-blocnova_verify}"

# Deux façons d'atteindre un serveur, parce qu'une seule ne suffisait pas.
#
# Le script supposait un PostgreSQL local joignable en `postgres@127.0.0.1` sans
# mot de passe. Sur cette machine `pg_hba.conf` est en `md5` et aucun `.pgpass`
# n'existe : psql attendait une saisie, et comme rien n'est branché sur son
# entrée, le script restait bloqué au premier `drop database` sans jamais rien
# afficher. Il paraissait tourner. Il n'a donc jamais vérifié quoi que ce soit,
# et personne ne pouvait le voir.
#
# `BLOCNOVA_VERIFY_URL` accepte désormais une base d'accueil quelconque —
# l'instance locale, un conteneur, ou le projet hébergé — et le script y crée sa
# base jetable. Sans la variable, l'ancien comportement est conservé.
if [[ -n "${BLOCNOVA_VERIFY_URL:-}" ]]; then
  HOST_URL="$BLOCNOVA_VERIFY_URL"
  TARGET_URL="${HOST_URL%/*}/$DB"
  PSQL=(psql -v ON_ERROR_STOP=1 --quiet)
  admin() { "${PSQL[@]}" "$HOST_URL" "$@"; }
  target() { "${PSQL[@]}" "$TARGET_URL" "$@"; }
else
  PSQL=(psql -U postgres -h 127.0.0.1 -v ON_ERROR_STOP=1 --quiet)
  admin() { "${PSQL[@]}" -d postgres "$@"; }
  target() { "${PSQL[@]}" -d "$DB" "$@"; }
fi

echo "==> recreating database $DB"
# Un pooler garde ses sessions ouvertes après la fin d'un client, et
# `drop database` échoue tant qu'il en reste une. On les ferme d'abord.
# `with (force)` termine lui-même les sessions restantes (PostgreSQL 13+).
# Sans cela, un pooler qui garde ses connexions ouvertes fait échouer le drop, et
# `pg_terminate_backend` ne suffit pas : il en rouvre une aussitôt.
admin -c "drop database if exists $DB with (force);" >/dev/null
admin -c "create database $DB;" >/dev/null

echo "==> supabase compatibility shim"
target -f scripts/verify/00-bootstrap.sql >/dev/null

echo "==> migrations"
for f in supabase/migrations/*.sql; do
  printf '    %s\n' "$(basename "$f")"
  target -f "$f" >/dev/null
done

echo "==> seed"
target -f supabase/seed.sql >/dev/null

echo "==> schema assertions"
target -f scripts/verify/99-assertions.sql

# The domain suites ran only against the live project until an audit noticed
# this script stopped at the schema assertions. Each opens its own transaction
# and rolls back, so order does not matter and the database is left as seeded.
for suite in sterilisation preop intraop recall alertes programme carnet vigilances resident temps_anomalies recherche empreintes pilote patient_pret dossiers absences dessins capacites bypass; do
  echo "==> $suite"
  target -f "scripts/verify/$suite.sql"
done
