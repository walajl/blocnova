#!/usr/bin/env bash
#
# Publie BlocNova sur Vercel.
#
# À lancer APRÈS `npx vercel login` — l'authentification ouvre un navigateur et
# ne peut pas se faire sans interaction.
#
# Ce que ce script fait, et pourquoi chaque étape existe :
#
#   • lie le dossier à un projet Vercel nommé « blocnova » ;
#   • y pousse les deux variables EXPO_PUBLIC_* — sans elles le bundle se
#     construit sans erreur et pointe vers rien, ce qui donne un écran de
#     connexion qui refuse tout sans expliquer pourquoi ;
#   • déploie en production.
#
# Les valeurs viennent de .env, jamais d'un argument en clair : une clé passée
# sur la ligne de commande se retrouve dans l'historique du shell.
set -euo pipefail

cd "$(dirname "$0")/../.."

if [[ ! -f .env ]]; then
  echo "Fichier .env introuvable — il porte l'URL et la clé publiable." >&2
  exit 1
fi
set -a; . ./.env; set +a

: "${EXPO_PUBLIC_SUPABASE_URL:?absent de .env}"
: "${EXPO_PUBLIC_SUPABASE_ANON_KEY:?absent de .env}"

VERCEL="npx --yes vercel@latest"

echo "==> compte"
$VERCEL whoami || {
  echo
  echo "Non connecté. Lancez d'abord :  npx vercel login" >&2
  exit 1
}

echo "==> liaison du projet"
$VERCEL link --yes --project blocnova

echo "==> variables d'environnement"
# `vercel env add` lit la valeur sur stdin, donc rien n'apparaît dans
# l'historique. On retire d'abord une éventuelle valeur périmée : ajouter par
# dessus échouerait, et le déploiement partirait avec l'ancienne.
for cible in production preview development; do
  for nom in EXPO_PUBLIC_SUPABASE_URL EXPO_PUBLIC_SUPABASE_ANON_KEY; do
    $VERCEL env rm "$nom" "$cible" --yes >/dev/null 2>&1 || true
    printf '%s' "${!nom}" | $VERCEL env add "$nom" "$cible" >/dev/null
  done
  echo "    $cible : les deux variables sont posées"
done

echo "==> déploiement en production"
$VERCEL deploy --prod --yes

echo
echo "Terminé. Vérifiez que les liens profonds répondent bien 200 :"
echo "  curl -o /dev/null -w '%{http_code}\\n' <url>/interventions"
echo "Un 404 ici signifierait que vercel.json n'a pas été pris en compte."
