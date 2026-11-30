# BlocNova à l'hôpital : guide d'installation

Pour la personne qui installe BlocNova sur le serveur de l'hôpital, après la
démonstration. Tout tourne sur une machine du réseau de l'hôpital : aucune donnée
patient ne sort de l'établissement, rien ne se met en pause, aucun abonnement.

> **À faire d'abord sur une machine d'essai.** Ce kit a été déroulé de bout en bout
> le 30/11/2026 sur un serveur Ubuntu neuf (machine virtuelle, 8 Go) : les huit
> services, la base, le premier compte, un compte de chaque rôle créé depuis
> Personnel, chaque écran ouvert par chaque rôle (223 vérifications,
> `scripts/demo/vm-check.mjs`). Une installation à blanc chez vous reste le moyen
> de découvrir ce que votre réseau a de particulier.

## En une commande

Sur le serveur Ubuntu, connecté à internet le temps de l'installation :

```bash
sudo apt update && sudo apt install -y git
git clone <adresse du dépôt BlocNova> blocnova && cd blocnova
sudo bash deploy/installer.sh
```

Le script fait les étapes 1 à 6 ci-dessous : Docker, secrets, services, base sans
démonstration, premier chef de service (il demande matricule, prénom et nom, puis
affiche le code d'accès), application web. Relancé, il saute ce qui est déjà fait.
Les étapes détaillées restent utiles pour comprendre ou réparer.

L'application ne contient l'adresse d'aucun hôpital : le serveur publie la sienne et sa
clé publique dans `http://<serveur>/blocnova.json`. Les PC ouvrent `https://<serveur>`
(certificat à installer une fois par PC, étape 6) ou `http://<serveur>` sans webcam ;
sur un téléphone, on installe l'APK : au premier lancement, il trouve seul le serveur sur le
Wi-Fi de l'hôpital (« Adresse du serveur » reste en secours, sous le bouton de connexion).

**Serveur Windows (Windows Server 2019/2022) :** les services de BlocNova n'existent
qu'en conteneurs Linux. Dans Hyper-V (inclus dans Windows Server), créer une machine
virtuelle Ubuntu Server 24.04 (8 Go, deux disques), régler « Action de démarrage
automatique » sur **Toujours démarrer cette machine virtuelle**, puis lancer la commande
ci-dessus à l'intérieur. Essayé de cette façon le 30/11/2026 (VMware).

## 0. Avant de commencer

| Besoin | Détail |
|---|---|
| Une machine allumée en permanence | Ubuntu 22.04 ou 24.04, 8 Go de mémoire, **2 disques SSD de 1 To** (un pour le système et la base, un pour les sauvegardes). Elle reste allumée : on opère la nuit. Un onduleur (UPS). |
| Une adresse IP fixe | Réservation DHCP auprès du service informatique, par exemple `192.168.1.50`. Si elle change, les téléphones déjà configurés doivent être repointés (Adresse du serveur). |
| Internet, le jour de l'installation | Pour télécharger Docker, les images et le module de la fonction de comptes. Ensuite, le réseau de l'hôpital suffit. |
| Les accords | Direction, service informatique, et l'autorisation de l'INPDP pour les données de santé. |

## 1. Préparer la machine

```bash
sudo apt update && sudo apt install -y git curl openssl
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER     # puis se déconnecter et se reconnecter
git clone <adresse du dépôt BlocNova> blocnova && cd blocnova
```

## 2. Générer les secrets

```bash
bash deploy/scripts/generer-secrets.sh 192.168.1.50   # l'adresse IP du serveur
bash deploy/scripts/certificat.sh 192.168.1.50        # le certificat https (étape 6)
```

Le script écrit `deploy/.env` avec des mots de passe et des clés neufs, et affiche
la clé publique de l'application (`ANON_KEY`). **Gardez une copie de `deploy/.env`
hors du serveur** (coffre, clé USB rangée sous clé) : sans elle, une sauvegarde ne se
restaure pas.

## 3. Démarrer

```bash
cd deploy && docker compose up -d && cd ..
docker compose -f deploy/docker-compose.yml ps    # tout doit être « running »
```

## 4. Créer la base, sans données de démonstration

```bash
cp deploy/sql/donnees_hopital.exemple.sql deploy/sql/donnees_hopital.sql
nano deploy/sql/donnees_hopital.sql    # vos salles, blocs, équipes, actes, consommables, autoclaves
bash deploy/scripts/installer-base.sh deploy/sql/donnees_hopital.sql
```

Le script applique toutes les migrations, le catalogue des 570 instruments, les
empreintes de référence de l'IA, vos données, et programme l'alerte de 18 h
(boîtes nécessaires le lendemain). Il refuse de tourner deux fois.

Les dessins du catalogue Holtex (affichés à côté des propositions de l'IA) ne sont
pas dans le dépôt : ce sont les images de Holtex. Les charger est facultatif
(`ml/instruments/catalogue/dessins_sql.py`, depuis le PDF du catalogue).

## 5. Le premier compte

```bash
bash deploy/scripts/premier-chef.sh BN-00001 Prénom Nom
```

Le code d'accès s'affiche une seule fois : remettez-le en main propre. Ce chef de
service crée ensuite tous les autres comptes depuis **Personnel**, et peut nommer
un **Administrateur** (comptes et réglages, sans accès aux données patient).

## 6. Publier l'application

L'application ne contient l'adresse d'aucun hôpital : `installer.sh` construit la version
web et écrit `deploy/www/blocnova.json` (l'adresse et la clé publique de CE serveur). Les PC
ouvrent `https://192.168.1.50` (ou `http://192.168.1.50`, voir ci-dessous).

**HTTPS, pour scanner les QR avec la webcam du PC.** Le navigateur n'ouvre la caméra qu'en
https. Sans internet, aucun certificat public n'est possible : l'installateur crée une
« autorité » propre à ce serveur (`deploy/certs/`, valable 20 ans ; le certificat du serveur
10 ans) et le serveur répond aussi en `https://192.168.1.50`. **Une fois par PC**, pour que
Chrome ou Edge lui fassent confiance :

1. Ouvrir `http://192.168.1.50/blocnova-ca.crt`, puis ouvrir le fichier téléchargé.
2. **Installer le certificat…** → **Ordinateur local** → **Placer tous les certificats dans
   le magasin suivant** → **Autorités de certification racines de confiance** → Terminer.
   (Ou, en administrateur : `certutil -addstore -f Root blocnova-ca.crt`.)
3. Fermer et rouvrir le navigateur, ouvrir `https://192.168.1.50` : plus d'avertissement.

Un antivirus qui inspecte le HTTPS (Avast, Kaspersky, ESET…) remplace le certificat du
serveur par le sien et l'avertissement revient : ajouter `192.168.1.50` à ses exceptions
HTTPS. Le dossier `deploy/certs/` contient la clé de l'autorité : il reste sur le serveur
(sauvegardé avec `deploy/.env`), jamais sur un PC. Si l'adresse du serveur change, relancer
`installer.sh` refait le certificat du serveur ; l'autorité, déjà installée sur les PC, reste
valable.

Un PC qui n'a pas le certificat utilise `http://192.168.1.50` : tout fonctionne, sauf la
webcam (un lecteur de QR USB à la place : il tape le code et valide). Les téléphones
utilisent l'APK et sa caméra, en http : rien à installer sur eux.

Pour les téléphones Android, le même APK sert tous les hôpitaux. Construit une fois
(`npx eas-cli build -p android --profile hopital`), il se dépose en `deploy/www/app.apk` ;
le personnel le télécharge depuis `http://192.168.1.50/app.apk`, l'installe et l'ouvre : il
trouve seul le serveur sur le Wi-Fi (le téléphone et le serveur doivent être sur le même
réseau). Sinon, « Adresse du serveur », sous le bouton de connexion : `http://192.168.1.50`.
Gardez cet APK avec les sauvegardes et ce guide.

Sur le téléphone, la reconnaissance des instruments par photo utilise le modèle servi par
ce serveur (rien à installer en plus), et les derniers écrans consultés restent lisibles si
le Wi-Fi tombe : ils sont chiffrés sur le téléphone et effacés à la déconnexion.

Sans `installer.sh`, à la main : sur un poste avec le dépôt, `npx expo export --platform web
--clear` **sans** variables `EXPO_PUBLIC_SUPABASE_*`, copier `dist/` dans `deploy/www/`, et
y écrire `blocnova.json` : `{"url":"http://192.168.1.50:8000","anonKey":"<ANON_KEY>"}`.

## 7. Vérifier

- Se connecter avec le premier compte, créer un compte de chaque rôle dans Personnel.
- Créer une boîte, une intervention, l'associer, compter, clôturer.
- Lancer une alerte et vérifier qu'elle arrive en direct sur un autre poste (ou, depuis un poste avec le dépôt : `node scripts/demo/realtime-check.mjs`, mode d'emploi en tête du fichier).
- **Faire un essai de restauration** (étape 8) avant d'accueillir de vraies données.

## 8. Au quotidien

| Tâche | Commande (dans `deploy/`) |
|---|---|
| État des services | `docker compose ps` |
| Journaux | `docker compose logs -f auth rest functions` |
| Sauvegarde manuelle | `docker compose exec pg-backup sh /scripts/backup.sh` |
| Restauration | voir ci-dessous |
| Essai de restauration (machine d'essai seulement : efface la base) | `bash scripts/essai-restauration.sh` |

**Restaurer sur un serveur neuf** (le même `deploy/.env`, étape 2), dans `deploy/` :

```bash
docker compose up -d          # base vide, attendre « healthy » (docker compose ps)
gunzip -c backups/blocnova-<date>.sql.gz | docker compose exec -T db psql -U postgres -q
docker compose exec -T db psql -U postgres -c "create extension if not exists pg_cron; select cron.schedule('preparation-demain', '0 17 * * *', 'select public.alerter_preparation_demain()')"
docker compose restart rest auth realtime functions kong
```

Quelques centaines de messages « existe déjà » / « must be member of role » sont normaux :
le serveur neuf a déjà créé ces objets. Essayé le 30/11/2026 : comptes, données, empreintes
de l'IA et journal reviennent à l'identique ; seule l'alerte de 18 h est à reprogrammer
(troisième ligne).

La sauvegarde automatique tourne chaque nuit à 2 h. Elle garde les 14 derniers jours
(`BACKUP_KEEP_DAYS`) et la sauvegarde du 1er de chaque mois pendant un an. Chacune est
notée dans la base : l'écran **Santé du système** affiche la dernière et passe en
« À vérifier » après 36 h sans sauvegarde. **Copiez `deploy/backups/` chaque semaine sur un autre support**
(second disque, autre machine) : une sauvegarde sur le même disque disparaît avec lui.
Restaurez une sauvegarde sur une machine d'essai une fois par mois.

## 9. Mettre à jour BlocNova

```bash
docker compose -f deploy/docker-compose.yml exec pg-backup sh /scripts/backup.sh   # d'abord
git pull
# appliquer seulement les nouvelles migrations, dans l'ordre :
docker compose -f deploy/docker-compose.yml exec -T db psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/<nouvelle>.sql
# puis republier l'application (étape 6)
```

## 10. Avant le premier vrai patient

- [ ] Autorisation INPDP obtenue, responsable des données nommé.
- [ ] Accord du service informatique (sauvegardes, accès au serveur, réseau).
- [ ] Une restauration réussie sur une machine d'essai.
- [ ] Les boîtes réelles et leur composition saisies, les besoins de chaque acte vérifiés.
- [ ] L'IA : 3 à 5 photos de chaque instrument des boîtes (Stérilisation → Apprendre).
- [ ] Durée de conservation des données décidée (l'anonymisation est prête).
- [ ] Un bloc pilote, 4 à 6 semaines **en parallèle du papier**, avant d'abandonner le papier.

## 11. Faire durer 10 ans sans développeur

Mesuré le 27/11/2026 sur l'historique (2 000 interventions), projeté sur 10 ans d'un bloc
régional (~20 interventions par jour, ~50 000 au total) :

| Contenu | Par unité | Sur 10 ans |
|---|---|---|
| Données cliniques | ~4 Ko par intervention | ~200 Mo |
| Journal d'audit | ~14 Ko par intervention | ~700 Mo |
| Tracés d'autoclave (photos) | ~93 Ko par cycle | ~3,7 Go |
| Documents patients (photos, PDF) | ~460 Ko par document | ~23 Go si un par intervention |
| **Base entière** | | **~28 Go** |

PostgreSQL tient ce volume sans effort : toutes les recherches des écrans passent par un
index (date, salle, statut, équipe, journal par table et date). Ce qui demande de la place,
ce sont les sauvegardes : ~26 copies gardées, d'où le second disque de 1 To.

**À faire une fois, sur la machine d'essai (jamais sur le cloud) :** le test de dix ans
`scripts/verify/charge10ans.sql` (commande en tête du fichier) recopie l'historique jusqu'à
~50 000 interventions, mesure les requêtes des écrans, puis annule tout. Chacune doit rester
sous ~200 ms. Sur une base neuve sans historique, il fabrique d'abord une année d'essai.
Mesuré le 30/11/2026 sur le serveur d'essai (51 100 interventions, 204 631 lignes de journal,
base de 288 Mo) : programme du jour 0,02 ms, salle sur un mois 0,3 ms, rappel des cycles
11 ms, journal 0,1 ms, recherche 73 ms (1,16 s avant la migration `recherche_rapide`).

**Pour que rien ne change tout seul :**
- Le serveur n'a pas accès à internet ; seul le réseau de l'hôpital l'atteint.
- Les versions sont figées : images Docker à version exacte dans `deploy/docker-compose.yml`,
  rien en « latest ». On ne fait pas `docker compose pull` sans raison.
- L'APK installé reste valable ; gardez-en une copie et ce guide avec les sauvegardes.

**Une fois par mois (10 minutes, la surveillante ou l'informatique) :**
- Écran **Santé du système** : sauvegarde « À jour », taille de la base raisonnable.
- Copier `deploy/backups/` sur un support rangé ailleurs (disque externe sous clé).

**Une fois par an :**
- Restaurer une sauvegarde sur une machine d'essai et s'y connecter (étape 8).
- Vérifier l'espace disque (`df -h`) et l'onduleur.

**Si le serveur tombe en panne :** une machine de remplacement, Docker, le dossier du
projet et `deploy/.env` (gardé hors du serveur, étape 2), puis `docker compose up -d` et la
restauration de la dernière sauvegarde. Compter une heure. C'est pourquoi `.env` et les
sauvegardes ne doivent jamais exister sur une seule machine.
