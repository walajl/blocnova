#!/bin/sh
# Nightly database dump.
#
# Self-hosting means no vendor pauses the system — and no vendor backs it up
# either. A hospital instance left alone for a year will eventually lose data
# without this, which is the real cost of "deploy once and go".
set -eu

STAMP=$(date +%Y%m%d-%H%M%S)
OUT="/backups/blocnova-${STAMP}.sql.gz"

pg_dump -h db -U postgres -d "${POSTGRES_DB:-postgres}" | gzip > "$OUT"

# Verify the dump is readable before trusting it. An unreadable backup that
# nobody checks is worse than no backup, because it removes the urgency to
# make a real one.
# Each dump is recorded in the base, so « Santé du système » shows the last good one.
noter() {
  psql -h db -U postgres -d "${POSTGRES_DB:-postgres}" -q -c     "insert into public.sauvegardes (fichier, taille_octets, ok) values ('$OUT', $(stat -c%s "$OUT" 2>/dev/null || echo 0), $1)"     || echo "could not record the backup in the base" >&2
}

if ! gzip -t "$OUT"; then
  echo "BACKUP CORRUPT: $OUT" >&2
  noter false
  exit 1
fi
noter true

# Rotation for a server left alone for years (measured 27/11/2026: documents and traces
# are stored in the base, about 28 GB after 10 years of a regional bloc, so 30 daily
# copies would reach ~750 GB): the last ${BACKUP_KEEP_DAYS:-14} days, plus the dump of the
# 1st of each month for a year. About 26 copies instead of 30, covering a year, not a month.
find /backups -name 'blocnova-*.sql.gz' -mtime "+${BACKUP_KEEP_DAYS:-14}" ! -name 'blocnova-??????01-*' -delete
find /backups -name 'blocnova-*.sql.gz' -mtime +400 -delete
echo "backup ok: $OUT ($(du -h "$OUT" | cut -f1))"
