#!/usr/bin/env bash
# Writes deploy/.env from .env.example with fresh secrets: Postgres password,
# JWT secret, and the anon / service_role keys signed with it (HS256, 100 years).
# Offline: openssl only. Usage, from the project root:
#   bash deploy/scripts/generer-secrets.sh 192.168.1.50
set -euo pipefail

IP="${1:?usage: generer-secrets.sh <adresse IP du serveur>}"
cd "$(dirname "$0")/.."
[[ -e .env ]] && { echo ".env existe déjà : rien n'est écrasé." >&2; exit 1; }

b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
jwt() {
  local now exp header payload sig
  now=$(date +%s); exp=$((now + 100 * 365 * 24 * 3600))   # a server meant to run untouched: no expiry in its lifetime
  header=$(printf '{"alg":"HS256","typ":"JWT"}' | b64url)
  payload=$(printf '{"role":"%s","iss":"supabase","iat":%s,"exp":%s}' "$1" "$now" "$exp" | b64url)
  sig=$(printf '%s.%s' "$header" "$payload" | openssl dgst -binary -sha256 -hmac "$JWT_SECRET" | b64url)
  printf '%s.%s.%s' "$header" "$payload" "$sig"
}

POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 32)
ANON_KEY=$(jwt anon)
SERVICE_ROLE_KEY=$(jwt service_role)

sed -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$POSTGRES_PASSWORD|" \
    -e "s|^JWT_SECRET=.*|JWT_SECRET=$JWT_SECRET|" \
    -e "s|^ANON_KEY=.*|ANON_KEY=$ANON_KEY|" \
    -e "s|^SERVICE_ROLE_KEY=.*|SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY|" \
    -e "s|^SITE_URL=.*|SITE_URL=http://$IP|" \
    -e "s|^API_EXTERNAL_URL=.*|API_EXTERNAL_URL=http://$IP:8000|" \
    .env.example > .env
chmod 600 .env
echo "deploy/.env écrit. Gardez-en une copie hors du serveur (coffre, clé USB sous clé)."
echo "Clé publique de l'application (ANON_KEY), pour la construction web et l'APK :"
echo "$ANON_KEY"
