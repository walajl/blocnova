#!/bin/sh
# Nightly database dump.
#
# Self-hosting means no vendor pauses the system — and no vendor backs it up
# either. A hospital instance left alone for a year will eventually lose data
# without this, which is the real cost of "deploy once and go".
set -eu
# Without it a failed pg_dump still left gzip writing a valid, empty archive, recorded
# as a good backup (code review, 30/11/2026). busybox ash supports it.
set -o pipefail

STAMP=$(date +%Y%m%d-%H%M%S)
OUT="/backups/blocnova-${STAMP}.sql.gz"

# Each dump is recorded in the base, so « Santé du système » shows the last good one.
noter() {
  psql -h db -U postgres -d "${POSTGRES_DB:-postgres}" -q -c     "insert into public.sauvegardes (fichier, taille_octets, ok) values ('$OUT', $(stat -c%s "$OUT" 2>/dev/null || echo 0), $1)"     || echo "could not record the backup in the base" >&2
}

if ! pg_dump -h db -U postgres -d "${POSTGRES_DB:-postgres}" | gzip > "$OUT"; then
  echo "BACKUP FAILED: $OUT" >&2
  noter false
  rm -f "$OUT"   # an empty archive must not look like a backup in the folder
  exit 1
fi

# Verify the dump is readable before trusting it. An unreadable backup that
# nobody checks is worse than no backup, because it removes the urgency to
# make a real one.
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
