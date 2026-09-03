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
if ! gzip -t "$OUT"; then
  echo "BACKUP CORRUPT: $OUT" >&2
  exit 1
fi

find /backups -name 'blocnova-*.sql.gz' -mtime "+${BACKUP_KEEP_DAYS:-30}" -delete
echo "backup ok: $OUT ($(du -h "$OUT" | cut -f1))"
