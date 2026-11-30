"""Guide d'utilisation BlocNova 2.0 (PDF, français), pour le personnel du bloc.

usage: python scripts/docs/guide_utilisation.py [sortie.pdf]   (ReportLab)

Mise en page reprise de guide_demo.py, aux couleurs de la maquette du 24/11.
Les menus recopient NAV_BY_ROLE (src/features/navigation/routes.ts) et les
droits recopient capabilities.ts : changer l'un, c'est changer ce fichier.
Aucun code d'accès n'y figure, jamais.
"""
import sys

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.platypus import CondPageBreak, PageBreak, SimpleDocTemplate, Spacer

import guide_demo as g
from guide_demo import P, puces, tableau

VERSION = '2.5.0'
DATE = '25 novembre 2026'
URL = 'https://blocnova.vercel.app'

# La palette de la maquette (src/theme/tokens.ts) ; les helpers la lisent à l'appel.
g.PRIMAIRE = colors.HexColor('#144aa6')
g.FOND = colors.HexColor('#f1f6fa')
g.FILET = colors.HexColor('#e2ecf5')
g.SECONDAIRE = colors.HexColor('#3d4a60')
MARINE = colors.HexColor('#0f4c81')
g.S['h2'].keepWithNext = 1
g.S['h1'].keepWithNext = 1


def encadre(titre, texte, couleur=None):
    return g.encadre(titre, texte, couleur or g.PRIMAIRE)


def pied(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(MARINE)
    canvas.rect(0, A4[1] - 6 * mm, A4[0], 6 * mm, stroke=0, fill=1)
    canvas.setFont('Inter', 8)
    canvas.setFillColor(g.SECONDAIRE)
    canvas.drawString(20 * mm, 12 * mm, f'BlocNova {VERSION} · Guide d’utilisation')
    canvas.drawRightString(190 * mm, 12 * mm, str(doc.page))
    canvas.restoreState()


def section(titre):
    return [CondPageBreak(110 * mm), Spacer(1, 6), P(titre, 'h1')]


def contenu():
    c = []
    # ---- Couverture ----------------------------------------------------------
    c += [Spacer(1, 30 * mm), P('BLOCNOVA', 'label'), Spacer(1, 4), P('Guide d’utilisation', 'titre'), Spacer(1, 6),
          P('Traçabilité · Sécurité · Performance. Le bloc opératoire, de la programmation à la stérilisation : '
            'boîtes et QR code, comptage, retraitement, non-conformités, stocks, matériel, implants et gardes.', 'sous'),
          Spacer(1, 4), P(f'Version {VERSION} · {DATE}', 'petit'), Spacer(1, 12 * mm),
          encadre('Pour qui', 'Chef de service, surveillante, chirurgiens, instrumentistes, panseurs, agents de '
                  'stérilisation et résidents. Chaque chapitre « Mon rôle » se lit seul.'),
          Spacer(1, 6),
          encadre('Accès', f'Sur PC : <b>{URL}</b> dans Chrome ou Edge, sans installation. Sur téléphone : le même '
                  'lien, ou l’application Android remise par le service. Le matricule et le code d’accès sont '
                  'remis en main propre par le chef de service ; ils ne figurent dans aucun document.'),
          Spacer(1, 6),
          encadre('Principe', 'BlocNova aide à décider, il ne décide jamais. Le comptage physique, la vérification '
                  'du contenu d’une boîte et la signature restent ceux d’une personne. Chaque règle de sécurité est '
                  'tenue par la base de données : un bouton absent n’est pas la protection, le refus de la base l’est.',
                  g.ERREUR)]

    # ---- Sommaire ------------------------------------------------------------
    c += [PageBreak(), P('Sommaire', 'h1')]
    c += puces(['1. Prise en main : connexion, écran, langue, scanner',
                '2. Mon rôle : ce que chaque profil voit et fait',
                '3. La boîte opératoire : QR code, fiche, association',
                '4. Pendant l’intervention : checklists, comptage, implants, prélèvements, clôture',
                '5. Après l’intervention : retraitement, stérilisation, libération, rangement',
                '6. Non-conformités, mise hors service et remise en service',
                '7. Stocks des consommables',
                '8. Matériel suivi : endoscopes, cœlioscopie, équipements de salle',
                '9. Organisation : préparation de demain, nettoyage, relève, gardes, messages',
                '10. Reconnaissance des instruments par photo',
                '11. Mode formation',
                '12. Confidentialité et sécurité',
                '13. Questions fréquentes',
                '14. Choix et suite'])

    # ---- 1. Prise en main ----------------------------------------------------
    c += section('1. Prise en main')
    c += [P('Se connecter', 'h2'),
          P('Saisissez votre matricule (de la forme <font name="Mono">BN-10001</font>) et votre code d’accès. '
            'L’écran indique si le serveur répond.'),
          P('L’état de la connexion', 'h2'),
          P('Sur PC, la barre du haut affiche toujours l’état : <b>« Système connecté »</b>, <b>« Hors ligne »</b> ou '
            '<b>« N modification(s) en attente »</b>. Sur téléphone, la même bande apparaît sous l’en-tête dès que le '
            'réseau manque ou qu’une saisie attend. Hors ligne, les écrans gardent ce qu’ils ont déjà lu ; dans '
            'l’application Android, ils restent lisibles même après l’avoir rouverte, pendant une garde (12 h), '
            'chiffrés sur le téléphone et effacés à la déconnexion. Une saisie '
            'qui n’a pas atteint le serveur repart d’elle-même au retour du réseau. Une saisie n’est enregistrée '
            'que lorsque l’indicateur revient à « Système connecté ».'),
          P('L’écran', 'h2'),
          P('Sur PC, le menu bleu marine à gauche liste les écrans de votre rôle ; l’élément actif est surligné. '
            'La barre du haut porte la recherche, le bouton <b>Scanner</b>, la cloche des alertes (avec leur nombre), '
            'la date et l’heure, et votre profil (Paramètres, Langue, Déconnexion). Sur téléphone, les écrans '
            'principaux sont en bas, le reste sous « Plus ».'),
          P('Le tableau de bord', 'h2'),
          P('Chaque rôle arrive sur son propre tableau de bord : chiffres du jour, interventions, boîte du jour, '
            'actions rapides. Tous les chiffres viennent de la base ; pendant le chargement, des blocs gris '
            's’affichent, jamais de valeurs inventées.'),
          P('Langue', 'h2'),
          P('Français ou arabe, depuis le profil ou Paramètres. En arabe, l’écran passe de droite à gauche.'),
          P('Lire un écran', 'h2')]
    c += puces(['Un statut n’est jamais porté par la couleur seule : chaque pastille a un symbole et un mot '
                '(✓ Stérile, ▼ Sous le seuil, ⊘ Hors service).',
                'Les chiffres (matricules, numéros, comptes, heures) sont en chiffres de largeur fixe pour éviter '
                'les inversions.',
                'Les numéros lisibles : <font name="Mono">INT-0261</font> pour une intervention, '
                '<font name="Mono">C-1082</font> pour un cycle d’autoclave.',
                'Toutes les zones tactiles font au moins 44 px : utilisables avec des gants.'])

    # ---- 2. Mon rôle ---------------------------------------------------------
    c += section('2. Mon rôle')
    c += [P('Les menus ci-dessous sont ceux de l’application. Un écran qui n’est pas dans votre menu ne vous montrerait '
            'rien : la base ne renvoie que les données de votre périmètre.'), Spacer(1, 4),
          tableau(['Rôle', 'Menu'], [
              ['Chef de service', 'Tableau de bord, Programme opératoire, Supervision, Interventions, Boîtes opératoires, '
               'Stérilisation, Traçabilité, Pilote, Stocks, Matériel, Alertes, Non-conformités, Relève, Gardes, '
               'Messages, Personnel, Journal, Formation, Paramètres'],
              ['Surveillante', 'Les mêmes, sans le Journal d’audit'],
              ['Chirurgien', 'Tableau de bord, Programme (lecture), Mes interventions, Boîtes opératoires, Traçabilité, '
               'Alertes, Non-conformités, Gardes, Messages, Formation, Paramètres'],
              ['Instrumentiste', 'Tableau de bord, Mes interventions, Boîtes opératoires, Matériel, Traçabilité, Alertes, '
               'Non-conformités, Relève, Gardes, Messages, Formation, Paramètres'],
              ['Panseur', 'Tableau de bord, Mes interventions, Boîtes opératoires, Matériel, Alertes, Non-conformités, '
               'Relève, Gardes, Messages, Formation, Paramètres'],
              ['Agent de stérilisation', 'Tableau de bord, Cycles, Boîtes, Matériel, Traçabilité, Alertes, '
               'Non-conformités, Relève, Gardes, Messages, Rapports, Formation, Paramètres'],
              ['Résident', 'Tableau de bord, Interventions, Alertes, Gardes, Formation, Paramètres (lecture seule)'],
              ['Administrateur', 'Tableau de bord, Personnel, Journal (sans données patient), Paramètres'],
          ], [38, 132], mono_col=-1),
          Spacer(1, 6), P('Qui fait quoi', 'h2'),
          tableau(['Geste', 'Rôles'], [
              ['Programmer une intervention, créer un patient', 'Chef de service, surveillante'],
              ['Scanner et associer une boîte', 'Instrumentiste, panseur, surveillante'],
              ['Checklist OMS', 'Instrumentiste, panseur'],
              ['Compter (compresses, aiguilles, lames, instruments), clôturer', 'Instrumentiste, panseur, surveillante'],
              ['Signer le compte rendu opératoire', 'Chirurgien (le sien uniquement)'],
              ['Tracer un implant ou un prélèvement', 'Chirurgien, instrumentiste, panseur, surveillante'],
              ['Retour de boîte', 'Agent, instrumentiste, panseur, surveillante'],
              ['Prédésinfection à conditionnement, cycles, libération', 'Agent de stérilisation, surveillante'],
              ['Mettre une boîte hors service', 'Agent, instrumentiste, panseur, surveillante, chef de service'],
              ['Remettre en service (boîte ou matériel)', 'Agent, surveillante, chef de service'],
              ['Contrôler un matériel', 'Instrumentiste, panseur, agent, surveillante'],
              ['Stocks, ajout de matériel', 'Chef de service, surveillante'],
              ['Absences, gardes', 'Surveillante'],
              ['Créer des comptes, changer un rôle', 'Chef de service, surveillante, administrateur ; les rôles chef de '
               'service et administrateur ne se donnent que par un chef de service ou un administrateur'],
              ['Assigner une non-conformité', 'Chef de service, surveillante'],
              ['Écrire un message', 'Tous, sauf le résident'],
          ], [85, 85], mono_col=-1)]

    c += [Spacer(1, 6), P('Le tableau de bord de chaque rôle', 'h2')]
    c += puces(['<b>Chirurgien</b> : interventions du jour, patients programmés, boîtes nécessaires et taux de '
                'préparation ; le tableau « Mes interventions » ; le détail de l’intervention choisie avec sa boîte et '
                'son QR ; la frise de la journée par salle ; les accès rapides.',
                '<b>Instrumentiste et panseur</b> : interventions, boîtes à préparer, en stérilisation, traçabilité '
                'complète ; « Ma boîte du jour » avec son contenu ; Scanner, Consulter le contenu, Signaler une '
                'anomalie, Demander une boîte.',
                '<b>Agent de stérilisation</b> : en attente, en cours, terminées aujourd’hui, prêtes ; les cycles ; la '
                'boîte en cours ; « Préparation de demain » ; dernières activités ; boîtes bientôt périmées. Aucun nom '
                'de patient.',
                '<b>Chef de service, surveillante, résident</b> : la supervision du bloc, salle par salle, et les '
                'équipes du jour avec les absents.'])

    # ---- 3. Boîte opératoire -------------------------------------------------
    c += section('3. La boîte opératoire et son QR code')
    c += [P('L’étiquette', 'h2'),
          P('Chaque boîte porte une étiquette QR imprimée depuis sa fiche (Boîtes → la boîte → Étiquette). Le QR contient '
            'un lien vers la fiche ; sa partie secrète ne quitte jamais le téléphone. L’appareil photo d’un téléphone '
            'ouvre donc directement la fiche, après connexion.'),
          P('Scanner', 'h2'),
          P('Bouton <b>Scanner</b> (barre du haut ou onglet) : visez l’étiquette. Sans caméra, tapez le code de la '
            'boîte : la fiche s’ouvre en lecture seule, car un code tapé ne prouve pas qu’on a la boîte en main.'),
          P('La fiche de la boîte', 'h2')]
    c += puces(['Statut et date de péremption (« périmée le …, retraitement requis » le cas échéant).',
                'Composition de référence, cycles d’autoclave, interventions servies (sans patient), emplacement et '
                'historique des déplacements.',
                '« Associer à une intervention » n’apparaît qu’après une vraie lecture du QR.'])
    c += [P('Avant d’ouvrir une boîte', 'h2'),
          P('L’association demande deux vérifications : <b>emballage intact</b> et <b>indicateur viré</b>. Un « non » '
            'met la boîte hors service et ouvre une non-conformité. Une boîte périmée, non stérile '
            'ou en attente de libération est refusée par la base.'),
          P('Réserver et remplacer', 'h2'),
          P('Sur la fiche de l’intervention, « Boîtes réservées » : cherchez une boîte et réservez-la. Une boîte réservée '
            'pour une intervention est refusée à toute autre intervention du même jour, à la réservation comme au scan. '
            '« En secours » ne bloque pas la boîte. « Remplacer » propose les boîtes stériles du même type, ou un sachet '
            'qui contient des instruments communs ; le remplacement se valide avec un motif et reste tracé.'),
          P('Historique et composition', 'h2'),
          P('La fiche de la boîte montre tout ce qui lui est arrivé : statuts, retraitement, cycles, interventions, '
            'emplacements, non-conformités, remplacements, modifications de composition. L’agent et la surveillante '
            'modifient une quantité ou retirent un instrument avec un motif ; chaque version est gardée.'),
          encadre('À retenir', 'Le scan atteste la lecture de l’étiquette, pas le contenu. Le contenu se vérifie à '
                  'l’ouverture, puis se compte.')]

    # ---- 4. Pendant l'intervention -------------------------------------------
    c += section('4. Pendant l’intervention')
    c += [P('Préopératoire', 'h2'),
          P('Sur la fiche de l’intervention : identité du patient vérifiée, poste choisi (instrumentiste ou panseur), '
            'boîtes scannées, consommables déclarés, checklist OMS. « Patient prêt » appelle par leur nom le '
            'chirurgien, l’instrumentiste et le panseur de l’acte, en plein écran jusqu’à acquittement.'),
          P('Comptage', 'h2')]
    c += puces(['<b>Compresses, aiguilles, lames</b> : ce qui est ouvert en cours d’intervention s’ajoute au total '
                'ouvert. Le compte final (sur la table + dans le paquet) doit être égal au total ouvert, exactement.',
                '<b>Instruments</b> : chaque boîte associée est comptée à l’ouverture, en intermédiaire (avant fermeture '
                'd’une cavité) et en final, ligne par ligne de sa composition.',
                'Un écart est enregistré, jamais masqué : il ouvre une non-conformité critique « comptage ». Un recompte '
                'juste la referme.'])
    c += [P('Implants', 'h2'),
          P('Carte « Implants » de l’écran per-opératoire : désignation, référence, lot, péremption, taille, posé ou '
            'ouvert non posé. Sans lot, ou périmé, l’implant est refusé.'),
          P('Prélèvements', 'h2'),
          P('Carte « Prélèvements » : nature, site, contenant, conservation, destinataire. La case « concorde avec la '
            'demande » est obligatoire : sans elle, l’envoi est refusé.'),
          P('Clôture', 'h2'),
          P('La base refuse la clôture tant qu’il manque un compte final par boîte, qu’un écart reste ouvert ou que les '
            'compresses ne tombent pas juste. Le chirurgien rédige puis signe son compte rendu opératoire ; signé, il ne '
            'se modifie plus.'),
          P('Nettoyage de la salle', 'h2'),
          P('Checklist « Salle propre » : déchets, surfaces, sol, équipements, linge. La salle redevient libre seulement '
            'quand tout est coché ; l’heure et la personne sont enregistrées.')]

    # ---- 5. Après l'intervention ---------------------------------------------
    c += section('5. Après l’intervention : le circuit de la boîte')
    c += [tableau(['Étape', 'Qui', 'Ce que fait l’écran'], [
              ['Retour', 'Agent, instrumentiste, panseur', 'Contenu vérifié ligne par ligne : présent, manquant, '
               'endommagé. Un manquant ou un endommagé ouvre une non-conformité.'],
              ['Prédésinfection', 'Agent', 'Daté et signé.'],
              ['Lavage', 'Agent', 'Daté et signé.'],
              ['Contrôle', 'Agent', 'Contenu revérifié ligne par ligne.'],
              ['Conditionnement', 'Agent', 'Intégrité de l’emballage ; la boîte passe « à stériliser ».'],
              ['Cycle d’autoclave', 'Agent', 'Démarrer, puis clôturer conforme ou non ; trace jointe.'],
              ['Libération', 'Agent', 'Immédiate, ou après lecture de l’indicateur biologique.'],
              ['Rangement', 'Agent, instrumentiste', 'Emplacement (zone, rayon, étagère) par scan.'],
          ], [32, 40, 98], mono_col=-1),
          Spacer(1, 6),
          P('L’ordre est imposé par la base : une étape sautée est refusée. Une boîte utilisée ne repasse jamais '
            '« à stériliser » sans conditionnement.'),
          P('Indicateur biologique', 'h2'),
          P('« Clôturer en attente de l’indicateur » met les boîtes en <b>attente de libération</b> : elles ne se scannent '
            'pas. À la lecture : négatif, elles deviennent stériles (péremption comptée depuis la fin du cycle) ; positif, '
            'elles sont contaminées, une non-conformité critique et une alerte sont créées.'),
          P('Boîtes à traiter', 'h2'),
          P('Le tableau de bord de l’agent liste les boîtes à retraiter, à stériliser ou en attente, la plus attendue '
            'd’abord. « Je m’en occupe » évite que deux agents prennent la même. Une boîte sans mouvement depuis 24 h '
            'est marquée <b>immobilisée</b>. À 18 h, chaque intervention du lendemain dont les boîtes ne suffisent pas '
            'alerte la surveillante et l’instrumentiste du cas.'),
          P('Rapports', 'h2'),
          P('L’agent imprime le registre des cycles depuis « Rapports ». Le stock s’imprime depuis « Stocks ».')]

    # ---- 6. Non-conformités --------------------------------------------------
    c += section('6. Non-conformités, hors service, remise en service')
    c += [P('Déclarer', 'h2'),
          P('Depuis une boîte, un cycle, une intervention ou l’écran Non-conformités : nature, gravité (info, attention, '
            'critique), description. Beaucoup sont ouvertes automatiquement : écart de comptage, retour incomplet, '
            'cycle non conforme, indicateur positif, boîte bloquée, contrôle de matériel raté.'),
          P('Suivre', 'h2'),
          P('Le chef de service ou la surveillante assigne une personne et une échéance. La personne chargée clôture '
            'avec l’action corrective, obligatoire. L’historique reste. Jusqu’à trois photos s’ajoutent à une '
            'non-conformité ouverte (« Ajouter une photo », depuis le navigateur).'),
          P('Mettre hors service', 'h2'),
          P('Motifs : endommagée, incomplète, emballage ou indicateur non conforme, introuvable. Une boîte hors service ne '
            's’associe plus. Sa remise en service la renvoie au début du retraitement, jamais directement en stock.')]

    # ---- 7. Stocks -----------------------------------------------------------
    c += section('7. Stocks des consommables')
    c += [P('Menu <b>Stocks</b> (chef de service, surveillante).'),
          P('Ce que fait l’application seule', 'h2')]
    c += puces(['Chaque consommable ouvert en salle est retiré du stock.',
                'Le passage sous le seuil d’alerte prévient la surveillante (alerte).',
                'Les lots qui périment dans moins de 60 jours sont listés en haut de l’écran.'])
    c += [P('Ce que vous saisissez', 'h2')]
    c += puces(['<b>Entrée en stock</b> : quantité, lot, péremption (JJ/MM/AAAA). Un lot déjà périmé est refusé.',
                '<b>Inventaire</b> : la quantité comptée remplace le stock calculé.',
                '<b>Fixer le seuil</b> : le niveau qui déclenche l’alerte.'])
    c += [Spacer(1, 4),
          tableau(['Pastille', 'Sens'], [['✓ Suffisant', 'Au-dessus du seuil'], ['▼ Sous le seuil', 'À commander'],
                                         ['! À régulariser', 'Stock négatif : des livraisons n’ont pas été saisies. '
                                          'Le soin n’est jamais bloqué pour autant.']], [40, 130], mono_col=-1),
          P('Coûts', 'h2'),
          P('Sur 30 jours : le coût des consommables par intervention et par article, aux prix unitaires saisis par '
            'l’hôpital. Un article sans prix n’est pas compté, et l’écran le signale.')]

    # ---- 8. Matériel ---------------------------------------------------------
    c += section('8. Matériel suivi')
    c += [P('Menu <b>Matériel</b> : endoscopes, colonne de cœlioscopie, bistouri électrique, aspiration, instruments hors '
            'boîte. Chaque appareil a sa fiche de vie : tous ses contrôles, datés et signés.'),
          P('Contrôler', 'h2'),
          P('Choisissez le moment (avant utilisation, après utilisation, retraitement, maintenance), cochez la liste propre '
            'à l’appareil, notez un défaut s’il y en a un.'),
          tableau(['Appareil', 'Points contrôlés'], [
              ['Endoscope', 'Aspect, canaux perméables, nettoyage fait ; test d’étanchéité'],
              ['Cœlioscopie', 'Optique, câbles, insufflateur, isolation des instruments'],
              ['Bistouri électrique', 'Autotest, plaque patient, câbles, pédale'],
              ['Aspiration', 'Vide obtenu, bocal en place, tuyaux intacts'],
              ['Autres', 'Aspect, fonctionnement'],
          ], [40, 130], mono_col=-1),
          Spacer(1, 6),
          encadre('Endoscopes', 'Après utilisation et en retraitement, le test d’étanchéité est obligatoire. Une fuite ou '
                  'un défaut met l’appareil hors service et ouvre une non-conformité critique. Seuls l’agent, la '
                  'surveillante ou le chef de service le remettent en service, avec un commentaire ; la non-conformité '
                  'se ferme alors.', g.ERREUR),
          Spacer(1, 4),
          P('La surveillante et le chef de service ajoutent un appareil (« Ajouter un matériel » : désignation, numéro de '
            'série, catégorie).')]

    # ---- 9. Organisation -----------------------------------------------------
    c += section('9. Organisation du bloc')
    c += [P('Préparation de demain', 'h2'),
          P('Pour chaque intervention du lendemain, les boîtes nécessaires (d’après l’acte et les habitudes du chirurgien) '
            'face aux boîtes prêtes : <b>prête</b>, <b>à préparer</b> (ce qui manque) ou <b>bloquante</b>. C’est aussi '
            'la liste des priorités de la stérilisation.'),
          P('Absences', 'h2'),
          P('La surveillante marque une absence (Personnel → jour → personne, motif). La base refuse ensuite de mettre '
            'cette personne sur une intervention ou une garde ce jour-là.'),
          P('Gardes', 'h2'),
          P('Menu <b>Gardes</b> : les sept prochains jours, par jour, nuit et astreinte. Tout le monde les consulte. La '
            'surveillante planifie (jour, type, personne) et retire une garde en touchant le nom. Les personnes '
            'proposées sont classées par charge du jour ; un absent ne peut pas être choisi.'),
          P('Retards', 'h2'),
          P('Une intervention qui démarre plus de 15 min après l’heure prévue demande sa cause (matériel, préparation, '
            'consommable, salle, équipe, patient, urgence, autre). Le Pilote en fait des statistiques par cause, par salle '
            'et par acte, jamais par personne.'),
          P('Relève', 'h2'),
          P('Un écran pour passer le service : interventions en cours, boîtes hors circuit, non-conformités ouvertes, salles '
            'à nettoyer, puis la remarque de relève envoyée à une équipe.'),
          P('Messages', 'h2'),
          P('Messages à une personne ou à l’équipe, attachés si besoin à une boîte ou une intervention. « Demander une '
            'boîte » et « Signaler à l’instrumentiste » passent par là.'),
          P('Alertes', 'h2'),
          P('La cloche compte les alertes ouvertes. Une alerte personnelle (patient prêt, par exemple) ne s’acquitte que '
            'par son destinataire.')]

    # ---- 10. IA --------------------------------------------------------------
    c += section('10. Reconnaissance des instruments par photo')
    c += [P('Dans « Nouvelle boîte » et sur la fiche d’une boîte, sur PC, dans le navigateur ou dans l’application Android : une photo, '
            'un instrument. Le modèle propose les trois noms les plus proches ; l’agent confirme ou corrige. Rien n’entre '
            'dans une boîte sans cette confirmation. Tout fonctionne sans internet.')]
    c += puces(['44 instruments sont reconnus dès l’installation ; les autres s’apprennent sur place (Apprendre, 5 '
                'photos chacun, 10 pour ceux qui se ressemblent). Le guide « Apprendre les instruments à l’IA » le '
                'détaille pas à pas.',
                'Dans l’application Android, la photo s’analyse dans l’application même, avec le modèle du serveur : '
                'mêmes résultats que sur PC. Seul « Scanner la boîte entière » reste sur PC ou navigateur.',
                'La précision affichée est mesurée sur vos propres photos, jamais un chiffre annoncé.',
                '« Scanner la boîte entière » : instruments étalés et séparés sur le champ, numérotés sur la photo, '
                'confirmés un par un.'])
    c += [Spacer(1, 4), encadre('Avertissement', 'La reconnaissance est une aide. Vous vérifiez et confirmez chaque '
                                'instrument ; la proposition ne vaut jamais validation, et le comptage physique reste '
                                'la référence.', g.ERREUR)]

    # ---- 11. Formation ------------------------------------------------------
    c += section('11. Mode formation')
    c += [P('Menu <b>Formation</b>, pour tous les rôles sauf l’administrateur. Rien n’y est enregistré, et rien n’y vaut '
            'validation officielle : sur le terrain, la référence reste la composition de la boîte, le comptage et la '
            'procédure du service.')]
    c += puces(['<b>Photothèque</b> : les instruments avec leur dessin du catalogue, à chercher par nom ou par famille.',
                '<b>Quiz</b> : un dessin, quatre noms ; le score reste à l’écran et disparaît en le quittant.',
                '<b>Fiches des boîtes</b> : la composition de référence de chaque boîte, avec le dessin de chaque instrument.',
                '<b>Étapes du retraitement</b> : retour, prédésinfection, lavage, contrôle, conditionnement, '
                'stérilisation et libération, avec ce qu’il faut faire à chacune.'])

    # ---- 12. Sécurité --------------------------------------------------------
    c += section('12. Confidentialité et sécurité')
    c += puces(['Chaque droit est vérifié par la base de données, pas seulement par l’écran.',
                'L’agent de stérilisation ne voit aucun nom de patient ; le résident lit sans jamais écrire.',
                'Chaque geste est signé (qui, quand) ; le chef de service consulte le Journal d’audit.',
                'Ne partagez jamais votre code d’accès ; déconnectez-vous sur un poste partagé.',
                'Le QR d’une boîte ne contient aucune donnée de patient.',
                'L’administrateur gère comptes et réglages sans jamais lire de donnée patient : la base ne lui en rend aucune.',
                'Un déploiement avec de vrais patients exige l’hébergement et les déclarations conformes à la loi '
                'tunisienne sur les données de santé (INPDP).'])

    # ---- 12. FAQ -------------------------------------------------------------
    c += section('13. Questions fréquentes')
    c += [tableau(['Situation', 'Que faire'], [
              ['« Boîte périmée » au scan', 'Elle doit repasser en retraitement ; prenez une autre boîte stérile.'],
              ['« Réservé pour INT-… » au scan', 'La boîte est prévue pour une autre intervention du jour : prenez-en '
               'une autre, ou faites annuler la réservation.'],
              ['La clôture est refusée', 'Le message dit ce qui manque : compte final d’une boîte, écart ouvert ou '
               'compresses qui ne tombent pas juste.'],
              ['Une étape de retraitement est refusée', 'L’ordre est imposé ; faites l’étape précédente.'],
              ['Le stock est négatif', 'Saisissez les livraisons oubliées, ou faites un inventaire.'],
              ['Un endoscope est hors service', 'Après réparation et test conforme, la surveillante ou l’agent le '
               'remet en service avec un commentaire.'],
              ['« Personne absente » en planifiant une garde', 'Retirez d’abord l’absence, ou choisissez quelqu’un '
               'd’autre.'],
              ['L’indicateur dit « Hors ligne » ou « en attente »', 'Restez sur l’écran : la saisie repart au retour du '
               'réseau. Elle compte quand l’indicateur revient à « Système connecté ».'],
              ['Un menu manque', 'Il n’appartient pas à votre rôle ; demandez à la surveillante.'],
          ], [55, 115], mono_col=-1)]

    # ---- 13. Ensuite ---------------------------------------------------------
    c += [Spacer(1, 8), P('14. Choix et suite', 'h1'),
          P('Hors connexion, le téléphone garde les derniers écrans lus, chiffrés, une garde au plus, effacés à la '
            'déconnexion ; les PC, partagés, ne gardent rien. Une saisie faite sans réseau repart au retour du réseau '
            'tant que l’application reste ouverte, mais n’est <b>jamais enregistrée pour plus tard</b> : un comptage ou '
            'une clôture ne doit pas être rejoué après coup sur des données qui ont changé.'),
          P('L’installation sur le serveur de l’hôpital suit le guide <font name="Mono">deploy/GUIDE_INSTALLATION.md</font> : '
            'serveur local, données réelles, autorisation INPDP, puis un pilote sur un bloc en parallèle du papier.')]
    c += [Spacer(1, 6), P('Le chef de service peut anonymiser les dossiers anciens (Paramètres) à une date qu’il '
                          'choisit, au moins un an en arrière ; la durée de conservation est fixée par l’établissement.'),
          Spacer(1, 6), P('La liste à jour se trouve dans Paramètres → « BlocNova : état du projet ».', 'petit')]
    return c


if __name__ == '__main__':
    sortie = sys.argv[1] if len(sys.argv) > 1 else f'Guide_Utilisation_BlocNova_v{VERSION}.pdf'
    doc = SimpleDocTemplate(sortie, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm,
                            bottomMargin=20 * mm, title=f'Guide d’utilisation BlocNova {VERSION}',
                            author='BlocNova', subject='Guide d’utilisation pour le personnel du bloc')
    doc.build(contenu(), onFirstPage=pied, onLaterPages=pied)
    print(sortie)
