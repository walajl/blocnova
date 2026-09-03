#!/usr/bin/env bash
# Manual equivalent of the scheduled workflow, for when the project is not on
# GitHub. Run it occasionally, or from a task scheduler.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 "${EXPO_PUBLIC_SUPABASE_URL}/rest/v1/")
echo "$(date -Iseconds)  HTTP $code"
[ "$code" = "000" ] || [ "$code" -ge 500 ] && { echo "project unreachable" >&2; exit 1; } || exit 0
