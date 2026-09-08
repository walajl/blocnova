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
PSQL=(psql -U postgres -h 127.0.0.1 -v ON_ERROR_STOP=1 --quiet)

echo "==> recreating database $DB"
"${PSQL[@]}" -d postgres -c "drop database if exists $DB;" >/dev/null
"${PSQL[@]}" -d postgres -c "create database $DB;" >/dev/null

echo "==> supabase compatibility shim"
"${PSQL[@]}" -d "$DB" -f scripts/verify/00-bootstrap.sql >/dev/null

echo "==> migrations"
for f in supabase/migrations/*.sql; do
  printf '    %s\n' "$(basename "$f")"
  "${PSQL[@]}" -d "$DB" -f "$f" >/dev/null
done

echo "==> seed"
"${PSQL[@]}" -d "$DB" -f supabase/seed.sql >/dev/null

echo "==> schema assertions"
"${PSQL[@]}" -d "$DB" -f scripts/verify/99-assertions.sql

# The domain suites ran only against the live project until an audit noticed
# this script stopped at the schema assertions. Each opens its own transaction
# and rolls back, so order does not matter and the database is left as seeded.
for suite in sterilisation preop intraop recall alertes bypass; do
  echo "==> $suite"
  "${PSQL[@]}" -d "$DB" -f "scripts/verify/$suite.sql"
done
