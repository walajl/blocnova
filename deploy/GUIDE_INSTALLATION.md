# BlocNova à l'hôpital : guide d'installation

Ce guide s'adresse à la personne qui installe BlocNova dans un hôpital, en général le
service informatique. Il part d'une machine vide et va jusqu'au premier patient :
installer Ubuntu, donner une adresse fixe au serveur, installer BlocNova, préparer les
PC et les téléphones, créer les comptes, puis l'entretien sur dix ans. Aucune
connaissance de BlocNova n'est nécessaire ; savoir taper une commande sous Linux suffit.

Dans tout le guide, **`192.168.1.50`** est l'adresse d'exemple du serveur : remplacez-la
par la vôtre. Les lignes dans un cadre gris sont des commandes à taper telles quelles.

> **Essayé de bout en bout le 30/11/2026** sur un serveur Ubuntu neuf : les huit
> services, la base, le premier compte, un compte de chaque rôle, chaque écran ouvert par
> chaque rôle en http puis en https (231 vérifications), la restauration d'une
> sauvegarde, et l'application Android sur un vrai téléphone, sans internet. Faites
> quand même une première installation sur une machine d'essai : c'est le moyen de
> découvrir ce que votre réseau a de particulier.

## Comment fonctionne BlocNova

<!-- schema -->

- **Un serveur**, une machine de l'hôpital allumée en permanence, contient tout : la base
  de données, les comptes, l'application, les sauvegardes. Rien n'est hébergé ailleurs.
- **Les PC** du bloc et de la stérilisation ouvrent BlocNova dans Chrome ou Edge, à
  l'adresse du serveur. Rien à installer, sauf un certificat (étape 7).
- **Les téléphones Android** du personnel installent l'application, téléchargée depuis le
  serveur lui-même (étape 8), et s'y connectent par le Wi-Fi de l'hôpital.
- **Le réseau local suffit.** Internet ne sert que le jour de l'installation, pour
  télécharger les logiciels. Ensuite toutes les fonctions marchent sans internet :
  connexion, QR des boîtes, comptages, stérilisation, reconnaissance des instruments par
  photo, alertes en direct, sauvegardes.
- **Aucune donnée patient ne sort de l'hôpital**, aucun abonnement, aucune licence : rien
  ne peut être coupé ou mis en pause de l'extérieur.

## Ce que vous recevez

| Fichier (clé USB) | Contenu |
|---|---|
| `BlocNova-source.zip` | Le programme, les scripts d'installation et ce guide. Aucun mot de passe, aucune donnée. |
| `BlocNova-hopital.apk` | L'application Android. La même pour tous les hôpitaux : elle ne contient l'adresse d'aucun serveur. |
| `Guide_Utilisation_BlocNova_*.pdf` | Le guide du personnel, rôle par rôle. |
| `Guide_Apprendre_IA_BlocNova_FR.pdf` | Comment apprendre les instruments de l'hôpital à l'IA. |

## Ce qu'il faut prévoir

| Besoin | Détail |
|---|---|
| Une machine serveur | 8 Go de mémoire au moins, 4 cœurs, **deux disques SSD de 1 To** : un pour le système et la base, un pour les sauvegardes. Elle reste allumée jour et nuit : on opère la nuit. |
| Un onduleur (UPS) | Une coupure de courant brutale peut abîmer la base. |
| Une adresse IP fixe | Le serveur doit garder la même adresse (étape 2). |
| Le réseau local | Les PC (câble ou Wi-Fi) et le Wi-Fi des téléphones doivent atteindre le serveur. Sur le Wi-Fi du personnel, **l'isolation des clients doit être désactivée** (elle est souvent activée sur un Wi-Fi « invités ») : sinon les téléphones ne voient pas le serveur. |
| Internet, le jour de l'installation | Pour télécharger Ubuntu, Docker et les composants. Ensuite, on peut débrancher. |
| Une clé USB de 8 Go et un PC Windows | Pour préparer la clé d'installation d'Ubuntu (étape 1). |
| Les accords | La direction, le service informatique, et l'autorisation de l'INPDP pour les données de santé. |

Durée : environ deux heures, dont la moitié d'attente pendant les téléchargements.

## Les étapes

1. Installer Ubuntu Server sur la machine
2. Donner une adresse fixe au serveur
3. Copier les fichiers de la clé USB sur le serveur
4. Préparer le disque des sauvegardes
5. Décrire l'hôpital : salles, actes, consommables, autoclaves
6. Lancer l'installation de BlocNova
7. Préparer les PC
8. Installer l'application sur les téléphones
9. Premiers pas dans l'application
10. Vérifier avant d'aller plus loin
11. Avant le premier vrai patient

## Étape 1. Installer Ubuntu Server

Ubuntu Server est le système (gratuit) sur lequel BlocNova tourne.

**Préparer la clé d'installation, sur un PC Windows :**

1. Télécharger **Ubuntu Server 24.04 LTS** sur `ubuntu.com/download/server` (un fichier
   `.iso` d'environ 3 Go).
2. Télécharger **Rufus** sur `rufus.ie`, brancher la clé USB (elle sera effacée), ouvrir
   Rufus, choisir la clé, puis le fichier `.iso`, puis **Démarrer**.

**Installer, sur la machine serveur** (câble réseau branché) :

1. Brancher la clé, allumer, et appuyer sur la touche du menu de démarrage (souvent
   `F12`, `F11` ou `Échap` selon le fabricant) ; choisir la clé USB.
2. Langue **Français**, puis le clavier de vos claviers (souvent *French* AZERTY).
3. Type d'installation : **Ubuntu Server**.
4. Réseau : laisser tel quel (DHCP). **Notez l'adresse affichée**, par exemple
   `192.168.1.37/24`.
5. Proxy : vide. Miroir : celui proposé.
6. Stockage : **Utiliser un disque entier**, et choisir **le premier disque** (celui du
   système). Ne touchez pas au second : il servira aux sauvegardes (étape 4).
7. Profil : votre nom, le nom du serveur (`blocnova`), un nom d'utilisateur (par exemple
   `admin-bloc`) et un mot de passe solide. **Rangez ce mot de passe dans le coffre** de
   l'informatique.
8. **Cocher « Installer le serveur OpenSSH »** : il permet de travailler depuis un PC.
9. Logiciels proposés (*snaps*) : **n'en cocher aucun**, pas même Docker. L'installation
   de BlocNova installe la bonne version de Docker elle-même ; celle proposée ici ne
   convient pas.
10. Attendre la fin, retirer la clé, **Redémarrer**.

Connectez-vous avec le nom d'utilisateur et le mot de passe choisis, puis notez
l'adresse et l'identifiant matériel de la carte réseau :

```bash
ip a
```

Repérez la carte branchée (souvent `eno1`, `enp3s0` ou `eth0`) : la ligne `inet` donne
l'adresse, la ligne `link/ether` l'identifiant matériel (adresse MAC, de la forme
`a4:bb:6d:12:34:56`).

## Étape 2. Donner une adresse fixe au serveur

Les PC et les téléphones retrouvent le serveur par son adresse : elle ne doit jamais
changer.

**Recommandé : une réservation DHCP.** Donnez l'adresse MAC de l'étape 1 au service
informatique, qui réserve une adresse pour cette machine dans le routeur ou le serveur
DHCP (par exemple `192.168.1.50`). Redémarrez le serveur (`sudo reboot`) et vérifiez
avec `ip a` qu'il a bien reçu l'adresse réservée.

**Sinon, une adresse écrite dans le serveur.** Demandez à l'informatique une adresse
libre, la passerelle (le routeur, souvent `192.168.1.1`) et le DNS, puis :

```bash
echo 'network: {config: disabled}' | sudo tee /etc/cloud/cloud.cfg.d/99-reseau-fixe.cfg
sudo nano /etc/netplan/50-cloud-init.yaml
```

Remplacer le contenu par (nom de la carte, adresse, passerelle : les vôtres ; les espaces
comptent) :

```yaml
network:
  version: 2
  ethernets:
    eno1:
      addresses: [192.168.1.50/24]
      routes: [{to: default, via: 192.168.1.1}]
      nameservers: {addresses: [192.168.1.1]}
```

Enregistrer (`Ctrl` + `O`, `Entrée`, `Ctrl` + `X`), puis `sudo netplan apply`.

**Travailler depuis un PC.** Il est plus confortable de copier-coller les commandes de
ce guide depuis un PC Windows du même réseau. Dans le Terminal Windows :

```bash
ssh admin-bloc@192.168.1.50
```

## Étape 3. Copier les fichiers de la clé USB sur le serveur

Le plus simple : depuis le PC Windows où la clé USB est branchée (ici en `E:`), dans le
Terminal Windows :

```bash
scp E:\BlocNova-source.zip E:\BlocNova-hopital.apk admin-bloc@192.168.1.50:~
```

Puis, sur le serveur :

```bash
sudo apt update && sudo apt install -y unzip
unzip BlocNova-source.zip
cd blocnova
cp ../BlocNova-hopital.apk deploy/www/app.apk
```

Le dossier `blocnova` contient maintenant tout BlocNova. **Toutes les commandes qui
suivent se tapent dans ce dossier** (`cd ~/blocnova` après chaque connexion).

## Étape 4. Préparer le disque des sauvegardes

BlocNova sauvegarde la base chaque nuit dans `deploy/backups`. Ce dossier doit être sur
le **second disque** : si le premier lâche, les sauvegardes survivent.

Repérez le second disque, vide, d'environ 1 To (souvent `sdb` ou `nvme1n1`) :

```bash
lsblk
```

> **Attention :** la commande suivante efface le disque nommé. Vérifiez deux fois que
> c'est le disque vide de 1 To, et non celui du système (celui qui porte `/`).

```bash
sudo mkfs.ext4 -L sauvegardes /dev/sdb
mkdir -p deploy/backups
echo "LABEL=sauvegardes $HOME/blocnova/deploy/backups ext4 defaults,nofail 0 2" | sudo tee -a /etc/fstab
sudo systemctl daemon-reload && sudo mount -a
df -h deploy/backups
```

La dernière ligne doit montrer environ 1 To : le dossier des sauvegardes est bien sur le
second disque, et il y reviendra seul à chaque démarrage.

## Étape 5. Décrire l'hôpital

Les salles, blocs, équipes, actes opératoires, consommables comptés en salle et
autoclaves sont chargés une fois, depuis un fichier. **Ils ne se créent pas depuis
l'application** : remplissez ce fichier avant l'installation.

```bash
cp deploy/sql/donnees_hopital.exemple.sql deploy/sql/donnees_hopital.sql
nano deploy/sql/donnees_hopital.sql
```

Le fichier contient des exemples à remplacer, un bloc par sujet ; chaque ligne entre
parenthèses est un élément. Ne changez que le texte entre apostrophes et les nombres :

| Bloc du fichier | À mettre |
|---|---|
| Le service | Le nom du service, par exemple `'Bloc opératoire central'`. |
| Les blocs | Un code et un nom par bloc opératoire. |
| Les salles | Un code, une spécialité, et le code du bloc où elle se trouve. |
| Les équipes | Les équipes qui se relaient (garde, jour, nuit…). |
| Les actes | Un code, le libellé, la spécialité et la durée habituelle en minutes. |
| Les consommables | Code, libellé, type (`compresse`, `champ`, `prothese`, `aiguille`, `lame` ou `autre`) et unité. Stock, seuil d'alerte et prix se règlent ensuite dans l'écran **Stocks**. |
| Les autoclaves | Un code et le modèle de chaque autoclave de la stérilisation. |

Les 570 instruments sont déjà fournis ; les boîtes et leur composition se créent dans
l'application. Sans modification, le fichier installe les exemples (deux salles, deux
actes…) : ce n'est pas grave, ils pourront être complétés.

**Ajouter plus tard** une salle, un acte, un consommable : ajouter la ligne dans ce
fichier, puis le recharger ; ce qui existe déjà n'est pas dupliqué.

```bash
docker compose -f deploy/docker-compose.yml exec -T db psql -U postgres -v ON_ERROR_STOP=1 < deploy/sql/donnees_hopital.sql
```

## Étape 6. Lancer l'installation de BlocNova

Le serveur doit être connecté à internet pendant cette étape.

```bash
sudo bash deploy/installer.sh
```

Le script affiche six parties ; compter 15 à 30 minutes selon la connexion :

| Partie | Ce qui se passe |
|---|---|
| 1/6 Docker | Installe Docker, le logiciel qui fait tourner les services de BlocNova. |
| 2/6 Secrets | Crée les mots de passe et les clés propres à ce serveur dans `deploy/.env`, et le certificat https (étape 7). |
| 3/6 Démarrage | Télécharge et lance les huit services : base de données, connexion, API, alertes en direct, gestion des comptes, passerelle, serveur web, sauvegardes. |
| 4/6 Base | Crée la base, le catalogue des 570 instruments, les références de l'IA et vos données (étape 5), et programme l'alerte de 18 h (boîtes nécessaires le lendemain). |
| 5/6 Premier compte | **Demande le matricule, le prénom et le nom du chef de service**, puis affiche son code d'accès. |
| 6/6 Application | Construit l'application web et la met à disposition des PC et des téléphones. |

**Le code d'accès du chef de service ne s'affiche qu'une fois** : notez-le et
remettez-le en main propre. À la fin, le script rappelle les adresses à utiliser.

Si le script s'arrête (coupure internet, par exemple), relancez la même commande : il
reprend en sautant ce qui est déjà fait.

**Mettez à l'abri le fichier `deploy/.env` et le dossier `deploy/certs/`** : copiez-les
sur une clé USB rangée sous clé, hors du serveur. Ils contiennent les clés du serveur ;
**sans eux, aucune sauvegarde ne peut être restaurée**. Depuis le PC Windows, après avoir
créé le dossier `E:coffre-blocnova` :

```bash
scp -r admin-bloc@192.168.1.50:~/blocnova/deploy/.env admin-bloc@192.168.1.50:~/blocnova/deploy/certs E:\coffre-blocnova\
```

Tous les services redémarrent seuls après une coupure ou un redémarrage du serveur :
personne n'a besoin de se connecter au serveur pour que BlocNova reparte.

## Étape 7. Préparer les PC

Sur chaque PC, BlocNova s'ouvre dans Chrome ou Edge à l'adresse **`https://192.168.1.50`**.
Ajoutez-la aux favoris ou en page d'accueil.

**Pourquoi un certificat.** Le navigateur n'autorise la webcam (pour scanner les QR des
boîtes) que sur une connexion sécurisée, en https. Sur un réseau sans internet, aucun
certificat public n'est possible : l'installation a créé une « autorité » propre à ce
serveur (valable 20 ans), que chaque PC doit reconnaître. **Une fois par PC :**

1. Ouvrir `http://192.168.1.50/blocnova-ca.crt` : le fichier se télécharge. L'ouvrir.
2. **Installer le certificat…** → **Ordinateur local** → **Placer tous les certificats dans
   le magasin suivant** → **Parcourir** → **Autorités de certification racines de
   confiance** → **Suivant** → **Terminer**.
   (Ou, en administrateur, dans le dossier du fichier : `certutil -addstore -f Root blocnova-ca.crt`.)
3. Fermer et rouvrir le navigateur, ouvrir `https://192.168.1.50` : la page s'ouvre sans
   avertissement, avec un cadenas.

Un antivirus qui inspecte le HTTPS (Avast, Kaspersky, ESET…) remplace le certificat du
serveur par le sien, et l'avertissement revient : ajoutez `192.168.1.50` à ses exceptions
HTTPS.

**Un PC sans le certificat** peut utiliser `http://192.168.1.50` : tout fonctionne, sauf
la webcam. Il scanne alors avec un lecteur de QR USB, qui tape le code comme un clavier.

Le dossier `deploy/certs/` contient la clé de l'autorité : il reste sur le serveur et
dans le coffre, jamais sur un PC.

## Étape 8. Installer l'application sur les téléphones

Les téléphones Android utilisent l'application, avec leur propre caméra pour les QR et
les photos d'instruments. Rien à installer d'autre. Sur chaque téléphone, **connecté au
Wi-Fi de l'hôpital** :

1. Ouvrir Chrome et aller à `http://192.168.1.50/app.apk` : le fichier se télécharge.
2. L'ouvrir. Android demande d'**autoriser l'installation depuis cette source**
   (Chrome) : accepter, puis **Installer**. Un avertissement Play Protect peut
   s'afficher, car l'application ne vient pas du Play Store : **Installer quand même**.
3. Ouvrir **BlocNova**. Au premier lancement, il cherche le serveur sur le Wi-Fi et le
   trouve seul. S'il ne le trouve pas : **Adresse du serveur**, sous le bouton de
   connexion, et saisir `http://192.168.1.50`.
4. Se connecter avec son identifiant et son code d'accès.

Si le Wi-Fi tombe, les derniers écrans consultés restent lisibles (12 heures au plus) :
ils sont chiffrés sur le téléphone et effacés à la déconnexion. Enregistrer quelque chose
(un comptage, un scan, une clôture) demande toujours le serveur : l'écran indique
clairement quand le téléphone est hors connexion.

Les iPhone ne peuvent pas installer l'application hors App Store : ils utilisent
BlocNova dans Safari, à l'adresse du serveur, comme un PC.

## Étape 9. Premiers pas dans l'application

**1. Le chef de service se connecte** sur un PC avec le matricule et le code d'accès de
l'étape 6.

**2. Il crée les comptes** dans **Personnel** : pour chaque personne, le matricule, le
prénom, le nom et le rôle. Chaque compte reçoit un code d'accès, affiché une fois, à
remettre en main propre. Un code oublié se remplace dans Personnel (**Nouveau code**).

| Rôle | Ce qu'il fait dans BlocNova |
|---|---|
| Chef de service | Tout voir, valider, gérer le personnel, nommer les rôles de direction. |
| Surveillant | Programme opératoire, personnel, absences, gardes, stocks, préparation du lendemain. |
| Chirurgien | Ses interventions, l'équipe, le compte rendu opératoire signé. |
| Instrumentiste | Les boîtes de ses interventions, le scan, les comptages. |
| Panseur | Ses interventions, ses salles, les comptages. |
| Agent de stérilisation | Boîtes, cycles d'autoclave, retraitement, apprentissage de l'IA. Aucune donnée patient. |
| Résident | Lit tout, n'écrit rien. |
| Administrateur | Comptes et réglages, **sans aucun accès aux données patient**. Nommé par le chef de service. |

**3. La stérilisation crée les boîtes** : **Stérilisation → Nouvelle boîte**, la
composition instrument par instrument, puis l'**étiquette QR** à imprimer et à coller
sur la boîte.

**4. La stérilisation apprend les instruments à l'IA** : **Stérilisation → Apprendre**,
3 à 5 photos de chaque instrument des boîtes. Le guide « Apprendre à l'IA » explique
comment bien photographier. La précision affichée est mesurée sur vos propres photos.

**5. Le surveillant** saisit les stocks (**Stocks**), les gardes, et le programme
opératoire.

## Étape 10. Vérifier avant d'aller plus loin

- [ ] Sur un PC en `https://` : se connecter, ouvrir **Santé du système** (tout est vert).
- [ ] Créer une boîte, une intervention, scanner la boîte avec la webcam, compter,
  clôturer.
- [ ] Sur un téléphone : se connecter, photographier un instrument
  (**Stérilisation → Nouvelle boîte**), scanner l'étiquette QR d'une boîte.
- [ ] Envoyer une alerte depuis un poste et la voir arriver en direct sur un autre.
- [ ] Débrancher le câble internet du routeur (ou du serveur) : tout continue de
  fonctionner.
- [ ] Le lendemain, **Santé du système** affiche une sauvegarde de la nuit.
- [ ] **Un essai de restauration** (section « Restaurer ») sur une machine d'essai.

## Étape 11. Avant le premier vrai patient

- [ ] Autorisation INPDP obtenue, responsable des données nommé.
- [ ] Accord du service informatique : sauvegardes, accès au serveur, réseau.
- [ ] Une restauration réussie sur une machine d'essai.
- [ ] Les boîtes réelles et leur composition saisies, les besoins de chaque acte vérifiés.
- [ ] L'IA : 3 à 5 photos de chaque instrument des boîtes.
- [ ] Durée de conservation des données décidée (l'anonymisation des anciens patients
  est prête, dans **Paramètres**).
- [ ] Un bloc pilote, 4 à 6 semaines **en parallèle du papier**, avant d'abandonner le
  papier.

## Au quotidien

Les commandes se tapent dans le dossier `deploy` (`cd ~/blocnova/deploy`).

| Tâche | Commande |
|---|---|
| État des services | `docker compose ps` (tous « running », la base « healthy ») |
| Journaux en cas de souci | `docker compose logs -f auth rest functions` |
| Redémarrer BlocNova | `docker compose restart` |
| Sauvegarde manuelle | `docker compose exec pg-backup sh /scripts/backup.sh` |
| Espace disque | `df -h` |

**Les sauvegardes.** Chaque nuit à 2 h, une sauvegarde complète de la base est écrite
dans `deploy/backups` (second disque) et vérifiée. Sont gardées les 14 dernières nuits et
la sauvegarde du 1er de chaque mois pendant un an. L'écran **Santé du système** affiche
la dernière et passe à « À vérifier » après 36 h sans sauvegarde.

**Copiez `deploy/backups/` chaque semaine sur un support rangé ailleurs** (disque
externe, autre machine) : un incendie ou un vol emporte les deux disques.

## Restaurer une sauvegarde

Sur une machine neuve préparée par les étapes 1 à 4, avec le dossier `blocnova`, le
`deploy/.env` et le `deploy/certs/` gardés au coffre, et la sauvegarde voulue copiée dans
`deploy/backups/`. Dans `deploy/` :

```bash
curl -fsSL https://get.docker.com | sudo sh   # Docker, si la machine est neuve
docker compose up -d          # base vide : attendre « healthy » (docker compose ps)
gunzip -c backups/blocnova-<date>.sql.gz | docker compose exec -T db psql -U postgres -q
docker compose exec -T db psql -U postgres -c "create extension if not exists pg_cron; select cron.schedule('preparation-demain', '0 17 * * *', 'select public.alerter_preparation_demain()')"
docker compose restart rest auth realtime functions kong
cd .. && sudo bash deploy/installer.sh    # republie l'application web
```

Quelques centaines de messages « existe déjà » ou « must be member of role » sont
normaux : le serveur neuf a déjà créé ces objets. Essayé le 30/11/2026 : comptes,
données, empreintes de l'IA et journal reviennent à l'identique ; seule l'alerte de 18 h
est à reprogrammer (troisième ligne). Compter une heure en tout.

**Sur la machine d'essai seulement** (efface la base) : `bash scripts/essai-restauration.sh`
fait l'essai complet seul.

## Mettre à jour BlocNova

Seulement si un développeur fournit une nouvelle version. D'abord une sauvegarde :

```bash
docker compose -f deploy/docker-compose.yml exec pg-backup sh /scripts/backup.sh
```

Puis remplacer le dossier par la nouvelle version en gardant `deploy/.env`,
`deploy/certs/`, `deploy/backups/` et `deploy/sql/donnees_hopital.sql`, appliquer
seulement les nouvelles migrations, dans l'ordre, et republier :

```bash
docker compose -f deploy/docker-compose.yml exec -T db psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/<nouvelle>.sql
rm deploy/www/index.html && sudo bash deploy/installer.sh
```

Sur les PC, `Ctrl` + `F5` charge la nouvelle version.

## Faire durer dix ans

**Le volume** (mesuré le 27/11/2026, projeté sur dix ans d'un bloc régional d'environ
20 interventions par jour, soit ~50 000) :

| Contenu | Par unité | Sur 10 ans |
|---|---|---|
| Données cliniques | ~4 Ko par intervention | ~200 Mo |
| Journal d'audit | ~14 Ko par intervention | ~700 Mo |
| Tracés d'autoclave (photos) | ~93 Ko par cycle | ~3,7 Go |
| Documents patients (photos, PDF) | ~460 Ko par document | ~23 Go si un par intervention |
| **Base entière** | | **~28 Go** |

PostgreSQL tient ce volume sans effort. Mesuré le 30/11/2026 sur le serveur d'essai
rempli de 51 100 interventions : chaque écran répond en moins de 12 ms, la recherche en
73 ms. Ce qui demande de la place, ce sont les sauvegardes (~26 copies gardées), d'où le
second disque de 1 To.

**Pour que rien ne change tout seul :**
- Le serveur n'a pas besoin d'internet ; seul le réseau de l'hôpital doit l'atteindre.
- Les versions sont figées (rien en « latest ») : ne lancez pas `docker compose pull`
  sans raison.
- L'APK installé reste valable ; gardez-en une copie avec ce guide et les sauvegardes.

**Chaque mois** (10 minutes, le surveillant ou l'informatique) : **Santé du système**
« À jour », et une copie de `deploy/backups/` sur le support rangé ailleurs.

**Chaque année** : restaurer une sauvegarde sur une machine d'essai et s'y connecter ;
vérifier l'espace disque (`df -h`) et la batterie de l'onduleur.

**Si le serveur tombe en panne** : une machine de remplacement, les étapes 1 à 4, le
dossier du projet, `deploy/.env` et `deploy/certs/` du coffre, puis « Restaurer une
sauvegarde ». Compter une heure. C'est pourquoi `.env` et les sauvegardes ne doivent
jamais exister sur une seule machine.

## Problèmes fréquents

| Ce qu'on voit | Cause probable | Que faire |
|---|---|---|
| Le téléphone ne trouve pas le serveur | Il n'est pas sur le Wi-Fi de l'hôpital, ou ce Wi-Fi isole ses clients | Vérifier le Wi-Fi ; demander à l'informatique de désactiver l'isolation ; sinon saisir `http://192.168.1.50` dans « Adresse du serveur » |
| « Installation bloquée » sur le téléphone | Android refuse par défaut les applications hors Play Store | Autoriser Chrome à installer des applications (étape 8), puis « Installer quand même » |
| Avertissement « connexion non sécurisée » sur un PC | Le certificat n'est pas installé sur ce PC, ou l'antivirus inspecte le HTTPS | Étape 7 ; exception dans l'antivirus ; en attendant, `http://` |
| La webcam ne s'ouvre pas pour scanner | Page ouverte en `http://` | Ouvrir `https://192.168.1.50`, ou utiliser un lecteur de QR USB |
| Personne ne peut se connecter | Un service est arrêté | Dans `deploy/` : `docker compose ps`, puis `docker compose up -d` ; sinon redémarrer le serveur (`sudo reboot`) : tout repart seul |
| Une seule personne ne peut pas se connecter | Code oublié ou compte désactivé | Le chef de service ou l'administrateur : **Personnel** → la personne → **Nouveau code** |
| Page blanche ou ancienne version après une mise à jour | Le navigateur garde l'ancienne version | `Ctrl` + `F5` |
| **Santé du système** affiche « À vérifier » | Pas de sauvegarde depuis 36 h, ou disque presque plein | `docker compose logs pg-backup`, `df -h` ; lancer une sauvegarde manuelle |
| Plus rien ne répond après un changement d'adresse IP | L'adresse est écrite dans `deploy/.env` | Remettre l'ancienne adresse (réservation DHCP). Sinon, remplacer l'ancienne par la nouvelle dans `deploy/.env` (`SITE_URL`, `API_EXTERNAL_URL`), relancer `sudo bash deploy/installer.sh` (le certificat déjà installé sur les PC reste valable) ; sur les téléphones, saisir la nouvelle dans « Adresse du serveur » |

## Annexe A. Serveur Windows

Les services de BlocNova n'existent qu'en version Linux. Sur un Windows Server 2019 ou
2022, dans Hyper-V (inclus) : créer une machine virtuelle de 8 Go de mémoire avec deux
disques virtuels, régler **Action de démarrage automatique** sur **Toujours démarrer cette
machine virtuelle**, et la relier au réseau de l'hôpital par un commutateur virtuel
**externe** (sinon les PC ne la voient pas). Puis suivre ce guide à partir de l'étape 1,
dans la machine virtuelle. Essayé de cette façon le 30/11/2026 (VMware).

## Annexe B. L'installation à la main

Pour comprendre ou réparer : ce que fait `installer.sh`, étape par étape, dans le
dossier `blocnova`.

```bash
curl -fsSL https://get.docker.com | sudo sh                              # Docker
bash deploy/scripts/generer-secrets.sh 192.168.1.50                      # deploy/.env
bash deploy/scripts/certificat.sh 192.168.1.50                           # deploy/certs/
cd deploy && docker compose up -d && cd ..                               # les services
bash deploy/scripts/installer-base.sh deploy/sql/donnees_hopital.sql     # la base (une seule fois)
bash deploy/scripts/premier-chef.sh BN-00001 Prénom Nom                  # le premier compte
```

L'application web : sur un poste avec le dépôt et Node.js, `npx expo export --platform web
--clear` **sans** variables `EXPO_PUBLIC_SUPABASE_*`, copier `dist/` dans `deploy/www/`, et
y écrire `blocnova.json` : `{"url":"http://192.168.1.50:8000","anonKey":"<ANON_KEY>"}` et
`blocnova-https.json` : `{"url":"https://192.168.1.50","anonKey":"<ANON_KEY>"}`
(`ANON_KEY` est dans `deploy/.env`).

L'application ne contient l'adresse d'aucun hôpital : elle lit celle du serveur dans
`blocnova.json`. Pour reconstruire l'APK, un développeur lance
`npx eas-cli build -p android --profile hopital` ; ce n'est jamais nécessaire pour
installer.

Les dessins du catalogue Holtex, affichés à côté des propositions de l'IA, ne sont pas
fournis : ce sont les images de Holtex. Les charger est facultatif
(`ml/instruments/catalogue/dessins_sql.py`, depuis le PDF du catalogue).
