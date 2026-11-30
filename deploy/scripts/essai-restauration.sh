#!/usr/bin/env bash
# Restore test, ON A TEST MACHINE ONLY: it wipes the database. Takes a backup,
# destroys the database, rebuilds an empty server, restores the backup, then
# compares row counts before and after. What the guide asks once a month / year.
#   bash deploy/scripts/essai-restauration.sh
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."
dc() { docker compose "$@"; }
compte() {
  dc exec -T db psql -U postgres -tA <<'SQL'
select 'comptes', count(*) from auth.users union all select 'profils', count(*) from public.profiles
union all select 'instruments', count(*) from public.instruments union all select 'empreintes', count(*) from public.instrument_empreintes
union all select 'salles', count(*) from public.salles union all select 'interventions', count(*) from public.interventions
union all select 'journal', count(*) from public.audit_logs union all select 'cron', count(*) from cron.job;
SQL
}

read -rp "Ceci EFFACE la base de cette machine. Taper ESSAI pour continuer : " OK
[[ $OK == ESSAI ]] || exit 1

dc exec -T pg-backup sh /scripts/backup.sh
SAUVEGARDE=$(ls -t backups/blocnova-*.sql.gz | head -1)
compte > /tmp/avant.txt

dc down -v
dc up -d
until [[ "$(dc ps db --format '{{.Health}}')" == healthy ]]; do sleep 5; done
until [[ "$(dc exec -T db psql -U postgres -tAc "select to_regclass('auth.users') is not null" </dev/null)" == t ]]; do sleep 3; done

gunzip -c "$SAUVEGARDE" | dc exec -T db psql -U postgres -q > /tmp/restauration.log 2>&1 || true
# The schedule lives in pg_cron's own table, which the dump does not bring back
# (measured 30/11/2026): the 18:00 alert is planned again.
dc exec -T db psql -U postgres -qc "create extension if not exists pg_cron; select cron.schedule('preparation-demain', '0 17 * * *', 'select public.alerter_preparation_demain()')" </dev/null
dc restart rest auth realtime functions kong >/dev/null
compte > /tmp/apres.txt

echo "Restauré depuis $SAUVEGARDE ($(grep -c ERROR /tmp/restauration.log) messages « existe déjà » attendus)"
paste -d' ' /tmp/avant.txt /tmp/apres.txt | awk -F'[| ]' '{printf "%-14s avant %-8s après %s\n", $1, $2, $4}'
if diff -q /tmp/avant.txt /tmp/apres.txt >/dev/null; then echo "RESTAURATION RÉUSSIE"; else echo "ÉCART : voir /tmp/restauration.log"; exit 1; fi
