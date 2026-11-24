#!/usr/bin/env bash
# Creates the first chef de service, the one account nobody can create from the
# app (only a chef de service or an administrateur creates the others, in
# Personnel). Prints its password once; nothing stores it.
# Usage, from the project root: bash deploy/scripts/premier-chef.sh BN-00001 Mohamed Trabelsi
set -euo pipefail

MATRICULE="${1:?usage: premier-chef.sh <matricule> <prénom> <nom>}"
PRENOM="${2:?prénom manquant}"
NOM="${3:?nom manquant}"
set -a; . deploy/.env; set +a
psql() { docker compose -f deploy/docker-compose.yml exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -tA "$@"; }

if [[ "$(psql -c "select count(*) from public.profiles where role = 'chef_service'")" != "0" ]]; then
  echo "Un chef de service existe déjà : créez les autres comptes depuis Personnel." >&2
  exit 1
fi

# Same address scheme as the app and admin-users: BN-00001 -> bn-00001@blocnova.local
EMAIL="$(echo "$MATRICULE" | tr '[:upper:]' '[:lower:]')@blocnova.local"
MOT_DE_PASSE="$(openssl rand -base64 12 | tr -d '/+=')Aa1!"

REPONSE=$(curl -fsS "http://localhost:${KONG_HTTP_PORT}/auth/v1/admin/users" \
  -H "apikey: $SERVICE_ROLE_KEY" -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$MOT_DE_PASSE\",\"email_confirm\":true}")
ID=$(echo "$REPONSE" | grep -o '"id":"[0-9a-f-]\{36\}"' | head -1 | cut -d'"' -f4)
[[ -n "$ID" ]] || { echo "Création refusée : $REPONSE" >&2; exit 1; }

psql -v id="$ID" -v m="$MATRICULE" -v p="$PRENOM" -v n="$NOM" <<'SQL'
insert into public.profiles (id, matricule, prenom, nom, role, service_id, actif)
values (:'id', :'m', :'p', :'n', 'chef_service', (select id from public.services order by nom limit 1), true);
SQL

echo "Compte créé : $MATRICULE ($PRENOM $NOM), chef de service."
echo "Code d'accès, à remettre en main propre (Personnel peut le réinitialiser) : $MOT_DE_PASSE"
