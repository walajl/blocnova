#!/usr/bin/env bash
# Builds the production database: every migration, the instrument catalogue
# (570) and the AI's reference prints, then the hospital's own data. No seed:
# no demo account, patient or history. Runs once, from the project root, after
#   cd deploy && docker compose up -d
# Usage: bash deploy/scripts/installer-base.sh deploy/sql/donnees_hopital.sql
set -euo pipefail

DONNEES="${1:?usage: installer-base.sh <donnees_hopital.sql rempli>}"
[[ -f "$DONNEES" ]] || { echo "Fichier introuvable : $DONNEES" >&2; exit 1; }
psql() { docker compose -f deploy/docker-compose.yml exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }

if [[ "$(psql -tAc "select to_regclass('public.profiles') is not null")" == "t" ]]; then
  echo "La base contient déjà BlocNova : rien n'est fait (sauvegarde et mises à jour : voir le guide)." >&2
  exit 1
fi

# GoTrue creates the auth schema on its first start; the migrations need it.
until [[ "$(psql -tAc "select to_regclass('auth.users') is not null")" == "t" ]]; do
  echo "En attente du service d'authentification…"; sleep 5
done

for f in supabase/migrations/*.sql; do
  echo "migration $(basename "$f")"
  psql < "$f"
done

for f in instruments_catalogue instruments_holtex instruments_reference; do
  echo "référence $f"
  psql < "supabase/reference/$f.sql"
done

echo "données de l'hôpital"
psql < "$DONNEES"

# 18:00 in Tunis (UTC+1, no summer time) = 17:00 UTC: tomorrow's tray needs.
# On the cloud demo this was a Vercel cron (api/preparation.js).
psql <<'SQL'
create extension if not exists pg_cron;
select cron.schedule('preparation-demain', '0 17 * * *', 'select public.alerter_preparation_demain()');
SQL

echo
echo "Base prête. Étape suivante : bash deploy/scripts/premier-chef.sh <matricule> <prénom> <nom>"
