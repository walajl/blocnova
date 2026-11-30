#!/usr/bin/env bash
# BlocNova : installation complète en une commande, sur un serveur Ubuntu neuf.
#
#   git clone <dépôt> blocnova && cd blocnova && sudo bash deploy/installer.sh
#
# Docker, secrets, les 8 services, la base (sans démonstration), le premier chef
# de service, l'application web. Relancée, elle saute ce qui est déjà fait.
# Internet n'est nécessaire que pendant cette installation.
#
# Sans question (installation préparée) : CHEF_MATRICULE, CHEF_PRENOM, CHEF_NOM,
# et l'adresse IP en premier argument si la première de la machine n'est pas la bonne.
set -euo pipefail
SCRIPT="$(readlink -f "$0")"
cd "$(dirname "$SCRIPT")/.."
etape() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
dc() { docker compose -f deploy/docker-compose.yml "$@" </dev/null; }

etape "1/6 Docker"
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sudo sh
# Hors du groupe docker (le cas juste après l'avoir installé), la suite tourne en administrateur.
docker info >/dev/null 2>&1 || [[ $EUID -eq 0 ]] || exec sudo -E bash "$SCRIPT" "$@"

IP="${1:-$(hostname -I | awk '{print $1}')}"
etape "2/6 Secrets (adresse du serveur : $IP)"
if [[ -f deploy/.env ]]; then
  echo "deploy/.env existe déjà : conservé."
else
  bash deploy/scripts/generer-secrets.sh "$IP"
fi
ANON_KEY=$(grep '^ANON_KEY=' deploy/.env | cut -d= -f2)
URL_API=$(grep '^API_EXTERNAL_URL=' deploy/.env | cut -d= -f2)
# The address the secrets were made for, which may predate this run's guess.
IP=$(grep '^SITE_URL=' deploy/.env | cut -d= -f2 | sed 's|^https\?://||')
bash deploy/scripts/certificat.sh "$IP"

etape "3/6 Démarrage des services (le premier démarrage prend quelques minutes)"
dc up -d
for i in $(seq 1 120); do
  [[ "$(dc ps db --format '{{.Health}}')" == "healthy" ]] && break
  [[ $i -eq 120 ]] && { echo "La base ne démarre pas : docker compose -f deploy/docker-compose.yml logs db" >&2; exit 1; }
  sleep 5
done

etape "4/6 Base de données"
if [[ "$(dc exec -T db psql -U postgres -tAc "select to_regclass('public.profiles') is not null")" == "t" ]]; then
  echo "Base déjà installée : conservée."
else
  DONNEES=deploy/sql/donnees_hopital.sql
  [[ -f $DONNEES ]] || cp deploy/sql/donnees_hopital.exemple.sql "$DONNEES"
  bash deploy/scripts/installer-base.sh "$DONNEES" </dev/null
fi

etape "5/6 Premier compte"
if [[ "$(dc exec -T db psql -U postgres -tAc "select count(*) from public.profiles where role = 'chef_service'")" != "0" ]]; then
  echo "Un chef de service existe déjà."
else
  MATRICULE="${CHEF_MATRICULE:-}"; PRENOM="${CHEF_PRENOM:-}"; NOM="${CHEF_NOM:-}"
  [[ -n $MATRICULE ]] || read -rp "Matricule du chef de service (ex. BN-00001) : " MATRICULE
  [[ -n $PRENOM ]] || read -rp "Prénom : " PRENOM
  [[ -n $NOM ]] || read -rp "Nom : " NOM
  bash deploy/scripts/premier-chef.sh "$MATRICULE" "$PRENOM" "$NOM" </dev/null
fi

etape "6/6 Application web"
# Construite sans clé : elle lit l'adresse et la clé publique de CE serveur dans
# blocnova.json, écrit ci-dessous. Une version web ou un APK déjà construits sans
# clé servent donc n'importe quel hôpital : déposés dans deploy/www/, ils sont gardés.
if [[ ! -f deploy/www/index.html ]]; then
  docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/tmp/.npm \
    -v "$PWD":/app -w /app node:22 sh -c \
    "npm ci --no-audit --no-fund && npx expo export --platform web --output-dir /tmp/web && cp -r /tmp/web/. /app/deploy/www/" </dev/null
fi
printf '{"url":"%s","anonKey":"%s"}\n' "$URL_API" "$ANON_KEY" > deploy/www/blocnova.json
# Over https the API is reached through nginx on the same address (blocnova.conf).
printf '{"url":"https://%s","anonKey":"%s"}\n' "$IP" "$ANON_KEY" > deploy/www/blocnova-https.json

printf '\n\033[1mBlocNova est installé.\033[0m\n'
echo "  PC        : ouvrir https://$IP (une fois par PC : installer http://$IP/blocnova-ca.crt, voir le guide)"
echo "              ou http://$IP, sans caméra (lecteur de QR USB)"
if [[ -f deploy/www/app.apk ]]; then
  echo "  Téléphone : télécharger http://$IP/app.apk et l'installer ; il trouve seul le serveur (sinon : http://$IP)"
else
  echo "  Téléphone : déposez l'APK BlocNova (profil « hopital ») dans deploy/www/app.apk"
fi
echo "  Gardez une copie de deploy/.env hors du serveur (clé USB sous clé) : sans elle, une sauvegarde ne se restaure pas."
