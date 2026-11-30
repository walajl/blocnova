#!/usr/bin/env bash
# BlocNova : installation complète en une commande, sur un serveur Ubuntu neuf.
#
#   git clone <dépôt> blocnova && cd blocnova && sudo bash deploy/installer.sh
#
# Docker, secrets, les 8 services, la base (sans démonstration), le premier chef
# de service, l'application web. Relancée, elle saute ce qui est déjà fait.
# Internet n'est nécessaire que pendant cette installation.
set -euo pipefail
[[ $EUID -eq 0 ]] || exec sudo bash "$0" "$@"
cd "$(dirname "$0")/.."
etape() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
dc() { docker compose -f deploy/docker-compose.yml "$@"; }

etape "1/6 Docker"
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh

IP="${1:-$(hostname -I | awk '{print $1}')}"
etape "2/6 Secrets (adresse du serveur : $IP)"
if [[ -f deploy/.env ]]; then
  echo "deploy/.env existe déjà : conservé."
else
  bash deploy/scripts/generer-secrets.sh "$IP"
fi
ANON_KEY=$(grep '^ANON_KEY=' deploy/.env | cut -d= -f2)
URL_API=$(grep '^API_EXTERNAL_URL=' deploy/.env | cut -d= -f2)

etape "3/6 Démarrage des services (le premier démarrage prend quelques minutes)"
dc up -d
until [[ "$(dc ps db --format '{{.Health}}')" == "healthy" ]]; do sleep 5; done

etape "4/6 Base de données"
if [[ "$(dc exec -T db psql -U postgres -tAc "select to_regclass('public.profiles') is not null")" == "t" ]]; then
  echo "Base déjà installée : conservée."
else
  DONNEES=deploy/sql/donnees_hopital.sql
  [[ -f $DONNEES ]] || cp deploy/sql/donnees_hopital.exemple.sql "$DONNEES"
  bash deploy/scripts/installer-base.sh "$DONNEES"
fi

etape "5/6 Premier compte"
if [[ "$(dc exec -T db psql -U postgres -tAc "select count(*) from public.profiles where role = 'chef_service'")" != "0" ]]; then
  echo "Un chef de service existe déjà."
else
  read -rp "Matricule du chef de service (ex. BN-00001) : " MATRICULE
  read -rp "Prénom : " PRENOM
  read -rp "Nom : " NOM
  bash deploy/scripts/premier-chef.sh "$MATRICULE" "$PRENOM" "$NOM"
fi

etape "6/6 Application web"
# Construite sans clé : elle lit l'adresse et la clé publique de CE serveur dans
# blocnova.json. Le même APK sert donc tous les hôpitaux.
if [[ ! -f deploy/www/index.html ]]; then
  docker run --rm -v "$PWD":/app -w /app node:22 sh -c \
    "npm ci --no-audit --no-fund && npx expo export --platform web --output-dir /tmp/web && cp -r /tmp/web/. /app/deploy/www/"
fi
printf '{"url":"%s","anonKey":"%s"}\n' "$URL_API" "$ANON_KEY" > deploy/www/blocnova.json

printf '\n\033[1mBlocNova est installé.\033[0m\n'
echo "  PC        : ouvrir http://$IP"
echo "  Téléphone : télécharger http://$IP/app.apk, puis saisir l'adresse http://$IP"
echo "  Gardez une copie de deploy/.env hors du serveur (clé USB sous clé)."
