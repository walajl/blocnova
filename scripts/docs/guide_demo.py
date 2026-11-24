"""Guide de démonstration BlocNova (PDF, français), pour le jury.

usage: python scripts/docs/guide_demo.py [sortie.pdf]   (ReportLab)

Le contenu suit le parcours vérifié par scripts/demo/rehearsal.mjs et
recognition-check.mjs : changer l'application, c'est changer ce fichier.
"""
import os
import sys

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table,
                                TableStyle)

VERSION = '2.5.0'
DATE = '24 novembre 2026'
URL = 'https://blocnova.vercel.app'
RACINE = os.path.join(os.path.dirname(__file__), '..', '..')
POLICES = os.path.join(RACINE, 'node_modules', '@expo-google-fonts')

# La charte de l'application (src/theme/tokens.ts).
PRIMAIRE = colors.HexColor('#144aa6')
TEXTE = colors.HexColor('#101828')
SECONDAIRE = colors.HexColor('#3d4a60')
FILET = colors.HexColor('#e2ecf5')
FOND = colors.HexColor('#f1f6fa')
ERREUR = colors.HexColor('#a51717')

for nom, chemin in [('Inter', 'inter/400Regular/Inter_400Regular.ttf'),
                    ('Inter-Medium', 'inter/500Medium/Inter_500Medium.ttf'),
                    ('Inter-SemiBold', 'inter/600SemiBold/Inter_600SemiBold.ttf'),
                    ('Inter-Bold', 'inter/700Bold/Inter_700Bold.ttf'),
                    ('Mono', 'jetbrains-mono/500Medium/JetBrainsMono_500Medium.ttf')]:
    pdfmetrics.registerFont(TTFont(nom, os.path.join(POLICES, chemin)))

S = {
    'titre': ParagraphStyle('titre', fontName='Inter-Bold', fontSize=30, leading=36, textColor=TEXTE),
    'sous': ParagraphStyle('sous', fontName='Inter', fontSize=13, leading=19, textColor=SECONDAIRE),
    'h1': ParagraphStyle('h1', fontName='Inter-SemiBold', fontSize=17, leading=22, textColor=TEXTE,
                         spaceBefore=6, spaceAfter=8),
    'h2': ParagraphStyle('h2', fontName='Inter-SemiBold', fontSize=12, leading=16, textColor=TEXTE,
                         spaceBefore=8, spaceAfter=3),
    'label': ParagraphStyle('label', fontName='Inter-SemiBold', fontSize=8, leading=11, textColor=SECONDAIRE),
    'corps': ParagraphStyle('corps', fontName='Inter', fontSize=10, leading=15, textColor=TEXTE, alignment=TA_LEFT),
    'petit': ParagraphStyle('petit', fontName='Inter', fontSize=8.5, leading=12, textColor=SECONDAIRE),
    'cellule': ParagraphStyle('cellule', fontName='Inter', fontSize=9, leading=12.5, textColor=TEXTE),
    'mono': ParagraphStyle('mono', fontName='Mono', fontSize=9, leading=12.5, textColor=TEXTE),
    'puce': ParagraphStyle('puce', fontName='Inter', fontSize=10, leading=15, textColor=TEXTE, leftIndent=12,
                           bulletIndent=0),
}


def P(texte, style='corps'):
    return Paragraph(texte, S[style])


def puces(lignes):
    return [Paragraph(l, S['puce'], bulletText='•') for l in lignes]


def encadre(titre, texte, couleur=PRIMAIRE):
    t = Table([[P(titre.upper(), 'label')], [P(texte)]], colWidths=[170 * mm])
    t.setStyle(TableStyle([('BOX', (0, 0), (-1, -1), 0.8, couleur), ('LINEBEFORE', (0, 0), (0, -1), 3, couleur),
                           ('LEFTPADDING', (0, 0), (-1, -1), 9), ('TOPPADDING', (0, 0), (-1, -1), 6),
                           ('BOTTOMPADDING', (0, 0), (-1, -1), 6)]))
    return t


def tableau(entete, lignes, largeurs, mono_col=0):
    data = [[P(h.upper(), 'label') for h in entete]]
    for l in lignes:
        data.append([P(c, 'mono' if i == mono_col else 'cellule') for i, c in enumerate(l)])
    t = Table(data, colWidths=[w * mm for w in largeurs], repeatRows=1)
    t.setStyle(TableStyle([('LINEBELOW', (0, 0), (-1, -1), 0.4, FILET), ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                           ('BACKGROUND', (0, 0), (-1, 0), FOND), ('TOPPADDING', (0, 0), (-1, -1), 4),
                           ('BOTTOMPADDING', (0, 0), (-1, -1), 4)]))
    return t


def etape(n, titre, compte, texte):
    pastille = Table([[P(f'<font color="white">{n}</font>', 'h2')]], colWidths=[9 * mm], rowHeights=[9 * mm])
    pastille.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, -1), PRIMAIRE), ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
                                  ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'), ('TOPPADDING', (0, 0), (-1, -1), 0)]))
    corps = [P(titre, 'h2'), P(f'Compte : <font name="Mono">{compte}</font>', 'petit'), Spacer(1, 2), P(texte)]
    t = Table([[pastille, corps]], colWidths=[13 * mm, 157 * mm])
    t.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LINEBELOW', (0, 0), (-1, -1), 0.4, FILET),
                           ('BOTTOMPADDING', (0, 0), (-1, -1), 8)]))
    return KeepTogether(t)


def pied(canvas, doc):
    canvas.saveState()
    canvas.setFont('Inter', 8)
    canvas.setFillColor(SECONDAIRE)
    canvas.drawString(20 * mm, 12 * mm, f'BlocNova {VERSION} · Guide de démonstration · Données fictives uniquement')
    canvas.drawRightString(190 * mm, 12 * mm, str(doc.page))
    canvas.restoreState()


def contenu():
    c = []
    # ---- Couverture -------------------------------------------------------
    c += [Spacer(1, 30 * mm), P('BLOCNOVA', 'label'), Spacer(1, 4), P('Guide de démonstration', 'titre'), Spacer(1, 6),
          P('Gestion du bloc opératoire : programme, traçabilité des boîtes, comptage, alertes et '
            'reconnaissance des instruments par photo, sans internet.', 'sous'),
          Spacer(1, 4), P(f'Version {VERSION} · {DATE}', 'petit'), Spacer(1, 14 * mm),
          encadre('Accès direct', f'Ouvrir <b>{URL}</b> dans Chrome ou Edge, sur PC ou téléphone. Aucune '
                  'installation. Sur Android, l’application installée (APK) offre les mêmes écrans, sauf la '
                  'reconnaissance par photo, qui se fait dans le navigateur du même téléphone.'),
          Spacer(1, 6),
          tableau(['Champ', 'Valeur'], [['Matricule', 'BN-10001 (chef de service)'],
                                         ['Code d’accès', 'remis séparément par le chef de service']], [50, 120], mono_col=-1),
          Spacer(1, 8),
          encadre('Attention', 'Cet environnement ne contient que des données fictives. Ne saisissez jamais le '
                  'nom, le dossier ou l’allergie d’un patient réel, ni la photo d’un vrai dossier.', ERREUR),
          PageBreak()]

    # ---- 1. Comptes ---------------------------------------------------------
    c += [P('1. Se connecter', 'h1'),
          *puces(['Entrer le <b>matricule</b> (pas d’adresse e-mail), puis le code d’accès remis séparément (jamais écrit dans un document diffusé).',
                  'Une fenêtre privée par rôle : la session reste ouverte au rafraîchissement, mais chaque '
                  'onglet a la sienne.',
                  'Pour l’alerte et l’appel en direct, garder deux fenêtres ouvertes côte à côte.']),
          Spacer(1, 6),
          tableau(['Matricule', 'Nom', 'Rôle', 'À montrer'], [
              ['BN-10001', 'Mohamed Trabelsi', 'Chef de service', 'Tableau de bord, équipes, programme, rappel, statistiques'],
              ['BN-10002', 'Leila Ben Amor', 'Surveillante', 'Programme, patients et dossiers, supervision'],
              ['BN-10003', 'Karim Gharbi', 'Chirurgien', 'Son programme, alertes, compte rendu signé'],
              ['BN-10004', 'Sonia Jelassi', 'Instrumentiste', 'Mon programme, poste, scan des boîtes'],
              ['BN-10005', 'Ahmed Mansouri', 'Panseur', 'Patient prêt, checklist OMS, comptage, clôture'],
              ['BN-10006', 'Nadia Ferchichi', 'Agent de stérilisation', 'Boîtes, étiquettes QR, cycles, IA'],
              ['BN-10013', 'Walid Mejri', 'Résident', 'Consultation seule : programme et dossiers'],
              ['BN-10007 à 12', '—', 'Chirurgiens, instrumentistes, panseurs', 'Comptes supplémentaires'],
          ], [26, 34, 38, 72]),
          Spacer(1, 4), P('Ces comptes sont réservés à la démonstration et partagent un code publié.', 'petit'),
          PageBreak()]

    # ---- 2. Parcours --------------------------------------------------------
    c += [P('2. Parcours du jury, en 20 minutes', 'h1'),
          P('Le fil : une boîte, une intervention, un appel, une alerte, un comptage, un compte rendu, un rappel. '
            'Chaque règle de sécurité est appliquée par la base de données, pas seulement par l’écran.'),
          Spacer(1, 6),
          etape(1, 'Composer une boîte, avec l’aide de l’IA', 'BN-10006 · agent de stérilisation',
                'Stérilisation → Nouvelle boîte. Chercher un instrument parmi les 570 du catalogue '
                '(« kocher », « écarteur »…). Ouvrir <b>Reconnaître par photo (IA)</b> : photographier un '
                'instrument, ou toute la boîte étalée sur le champ ; l’IA numérote chaque instrument et '
                'propose trois noms, l’agent confirme. Rien n’entre dans la boîte sans confirmation.'),
          etape(2, 'Vérifier, stériliser, joindre le tracé', 'BN-10006 · agent de stérilisation',
                'Ouvrir une boîte : l’historique dit qui l’a stérilisée à chaque fois, et son étiquette QR '
                's’imprime. Laisser un instrument non confirmé : refus. Tout confirmer, puis Cycles autoclave : '
                'démarrer, clôturer avec les deux indicateurs, et <b>joindre la photo du tracé</b>.'),
          etape(3, 'Scanner la boîte en salle', 'BN-10004 · instrumentiste',
                'Ouvrir la boîte TRAY-1104-ORT sur le PC (compte agent) pour afficher son QR. Sur le téléphone, '
                'l’instrumentiste ouvre l’intervention, choisit son poste, puis <b>scanne le QR à la caméra</b> : '
                'la base refuse une boîte non stérile. Scanner ensuite une boîte stérile : acceptée.'),
          etape(4, 'Patient prêt : l’équipe est appelée', 'BN-10005 · panseur',
                'Appuyer sur <b>Patient prêt</b>. Le chirurgien et l’instrumentiste de cet acte, et eux seuls, '
                'reçoivent « APPEL EN SALLE » plein écran : se présenter pour le lavage. Chacun acquitte son appel.'),
          etape(5, 'L’alerte critique en direct', 'BN-10005 → BN-10003',
                'Checklist : cocher Problème et Alerte chirurgien, commentaire « Saignement inattendu ». La fenêtre '
                'du chirurgien devient rouge en quelques secondes, sans rafraîchir, et le reste jusqu’à son OK.'),
          etape(6, 'Le comptage refuse une clôture fausse', 'BN-10005 · panseur',
                'Pendant l’acte, chaque compresse ouverte s’ajoute au total : 15 au départ + 5 ajoutées = '
                '<b>20 ouvertes</b>. Clôture : 15 sur la table, 0 dans le paquet → « recomptez », et la base '
                'refuse. Compter 5 dans le paquet : 15 + 5 = 20, juste. La clôture attend encore le Sign Out '
                'OMS ; le remplir, puis clôturer. La salle passe d’elle-même en nettoyage.'),
          etape(7, 'Le compte rendu du chirurgien', 'BN-10003 · chirurgien',
                'Compte rendu : à part du compte rendu du bloc, assemblé du dossier, le chirurgien <b>écrit ce '
                'qui s’est passé</b> et signe de son nom. Une fois signé, ni lui ni personne ne peut le réécrire.'),
          etape(8, 'Programme, dossier, rappel', 'BN-10001 · chef de service',
                'Tableau de bord : le programme du jour et la liste de chaque équipe. Programme opératoire : '
                '<b>ajouter un patient</b> et photographier une analyse ou une imagerie dans son dossier. '
                'Traçabilité : le cycle non conforme et la liste des patients exposés, avec la boîte impliquée.'),
          Spacer(1, 10)]

    # ---- 2b. Parcours complémentaire (1.8 à 2.5) -----------------------------
    c += [P('Parcours complémentaire, si le temps le permet', 'h1'),
          P('Chaque étape tient en deux minutes ; choisir selon les questions du jury.'),
          Spacer(1, 6),
          etape(9, 'Réserver, puis remplacer une boîte', 'BN-10004 · instrumentiste',
                'Fiche de l’intervention 1 → <b>Boîtes réservées</b> : une boîte y est déjà réservée. La réserver pour '
                'une autre intervention du jour est refusé, comme son scan. <b>Remplacer</b> propose les boîtes stériles '
                'du même type : en choisir une, donner le motif ; le remplacement est tracé sur la fiche de la boîte.'),
          etape(10, 'Le circuit retour → libération', 'BN-10006 · agent de stérilisation',
                'Tableau de bord : <b>Boîtes à traiter</b>, la plus attendue d’abord, avec « Je m’en occupe ». Une boîte '
                'revenue suit retour, prédésinfection, lavage, contrôle, conditionnement, dans l’ordre imposé par la base. '
                'Un cycle se clôture « en attente de l’indicateur biologique » : ses boîtes ne se scannent pas avant la lecture.'),
          etape(11, 'Comptage des instruments et non-conformité', 'BN-10004 · instrumentiste',
                'Per-op de l’intervention 4 : compter la boîte ligne par ligne. Un manquant au compte final ouvre une '
                'non-conformité critique et bloque la clôture. Écran Non-conformités : l’assigner (surveillante), '
                'joindre une photo, la clôturer avec l’action corrective.'),
          etape(12, 'Endoscope et test d’étanchéité', 'BN-10004 ou BN-10006',
                'Matériel → Gastroscope → contrôle « après utilisation ». Sans test d’étanchéité : refus. Test « Fuite » : '
                'l’appareil passe hors service et une non-conformité critique s’ouvre ; seul l’agent ou la surveillante le remet en service.'),
          etape(13, 'Stocks, coûts, retards, gardes', 'BN-10002 · surveillante',
                'Stocks : un article sous son seuil, les lots proches de la péremption, le coût des consommables sur 30 jours. '
                'Pilote : les retards au démarrage par cause, par salle et par acte, jamais par personne. Gardes : les sept '
                'jours à venir ; une personne absente ne peut pas être mise de garde.'),
          etape(14, 'Formation et téléphone', 'tout rôle',
                'Formation : photothèque des instruments, quiz, fiches des boîtes, étapes du retraitement, sans rien enregistrer. '
                'Sur un téléphone : quatre onglets en bas, le reste sous « Plus » ; l’état de la connexion reste visible.'),
          Spacer(1, 6),
          encadre('Administrateur', 'Le rôle Administrateur gère comptes, rôles et réglages, sans aucune donnée patient : la base '
                  'ne lui en rend aucune. Seuls le chef de service et l’administrateur attribuent les rôles de direction.'),
          Spacer(1, 10)]

    # ---- 3. Points forts et questions ---------------------------------------
    c += [P('3. Ce qu’il faut faire remarquer', 'h1'),
          *puces(['Une boîte non stérile est refusée par la base avant d’entrer en salle.',
                  'Le comptage est celui du bloc : ouvert = sur la table + dans le paquet, exactement. '
                  'Une estimation statistique « normale » n’ouvre jamais la clôture.',
                  'L’alerte critique et l’appel en salle ne s’effacent pas par accident ; un appel ne s’acquitte '
                  'que par la personne appelée.',
                  'Chaque signature (compte rendu, comptage, tracé) porte le nom de la personne connectée.',
                  'L’IA tourne sur l’appareil, sans internet ni abonnement ; sa précision affichée est mesurée '
                  'sur les photos de l’hôpital, pas annoncée.']),
          Spacer(1, 8), P('Questions fréquentes', 'h1'),
          P('L’IA connaît-elle tous les instruments ?', 'h2'),
          P('Le catalogue en compte 570, chacun une fois sous son nom français : les 108 courants et 462 du '
            'catalogue Holtex, la liste de référence du service. Le réseau de l’IA a été réentraîné sur 36 000 '
            'photos d’instruments de 78 types : sur des photos d’une autre source, jamais vues, un instrument appris '
            'avec 10 photos est reconnu en premier choix 73 fois sur 100 (50 avec le modèle d’origine), et figure '
            'dans les trois propositions 96 fois sur 100. 45 instruments courants sont connus d’office. Aucune source '
            'libre ne montre les 570 : l’hôpital photographie les siens, trois à dix photos chacun, de près, en '
            'commençant par ceux de ses boîtes ; la précision affichée est mesurée sur ces photos. À côté de chaque '
            'proposition, le dessin du catalogue Holtex permet de vérifier d’un coup d’œil.'),
          P('L’IA prend-elle une décision ?', 'h2'),
          P('Non. Elle propose, l’agent confirme. Le comptage physique reste l’autorité, et la base refuse ce '
            'que les règles interdisent, quoi que dise l’écran.'),
          P('Comment les rôles sont-ils protégés ?', 'h2'),
          P('Un bouton caché n’est pas une sécurité : les politiques RLS et les fonctions PostgreSQL décident de '
            'ce que chaque rôle lit et écrit. Une suite de tests attaque chaque règle avec un vrai compte.'),
          P('Et pour un vrai hôpital ?', 'h2'),
          P('Un serveur sur le réseau de l’hôpital (Docker), sans comptes de démonstration, avec des comptes '
            'individuels, des sauvegardes testées, et l’accord de la sécurité de l’établissement et de l’INPDP '
            'pour les données de santé.'),
          Spacer(1, 8),
          encadre('Phrase de conclusion', 'BlocNova ne remplace pas la décision clinique. Il sécurise la logistique, '
                  'la traçabilité, le comptage et le dossier opératoire ; le comptage physique reste l’autorité.'),
          PageBreak()]

    # ---- 4. Après --------------------------------------------------------
    c += [P('4. Après la démonstration', 'h1'),
          encadre('Le matin du jury', 'Dans le dossier du projet : <font name="Mono">npm run demo:reset</font>. Les interventions '
                  'de démonstration sont datées du jour : préparée la veille, la démonstration serait vide. Puis '
                  '<font name="Mono">npm run demo:check</font> vérifie chaque écran de chaque rôle, sur PC et téléphone (311 contrôles).'),
          Spacer(1, 6),
          *puces(['Paramètres → Déconnexion dans chaque fenêtre ; fermer les fenêtres privées.',
                  'Ne jamais photographier un écran qui montre une identité patient, même fictive.',
                  'Pour rejouer le parcours, le responsable technique relance la préparation de la démonstration ; '
                  'elle ne touche que l’environnement de démonstration.']),
          Spacer(1, 8), P('Dépannage rapide', 'h1'),
          tableau(['Symptôme', 'Que faire'], [
              ['Reste sur la connexion', 'Matricule sans espace, code exact. Après beaucoup de connexions de suite, '
               'attendre une minute : le serveur limite les tentatives.'],
              ['La caméra ne s’ouvre pas', 'Autoriser la caméra dans le navigateur (cadenas de la barre d’adresse). '
               'Sur PC sans caméra, coller le code du QR dans le champ sous la caméra.'],
              ['L’alerte ou l’appel n’arrive pas', 'La personne visée doit être connectée avant l’envoi. Sans temps '
               'réel, l’écran le dit et relit toutes les 20 secondes.'],
              ['Le programme est vide', 'La démonstration doit être remise en scène avant la présentation ; ne pas '
               'modifier la base à la main.'],
              ['Mauvais rôle affiché', 'Se déconnecter, puis ouvrir une nouvelle fenêtre privée.'],
          ], [45, 125], mono_col=-1),
          Spacer(1, 8), P('Vérification technique avant le jury', 'h1'),
          P('Depuis le dossier du projet, la répétition automatique rejoue le parcours contre le site hébergé :'),
          Spacer(1, 3),
          P('npm run demo:reset', 'mono'),
          P('npm run demo:check', 'mono'),
          P('BASE_URL=https://blocnova.vercel.app node scripts/demo/rehearsal.mjs', 'mono'),
          P('BASE_URL=https://blocnova.vercel.app node scripts/demo/recognition-check.mjs', 'mono'),
          Spacer(1, 10),
          encadre('Dernier rappel', 'Ce guide sert à la soutenance, avec des données fictives. Un déploiement réel '
                  'exige une validation séparée : sécurité, appareils, sauvegardes, conservation et hébergement '
                  'des données de santé (INPDP).', ERREUR)]
    return c


if __name__ == '__main__':
    sortie = sys.argv[1] if len(sys.argv) > 1 else f'Guide_Demonstration_BlocNova_FR_v{VERSION}.pdf'
    doc = SimpleDocTemplate(sortie, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm,
                            bottomMargin=20 * mm, title=f'Guide de démonstration BlocNova {VERSION}',
                            author='BlocNova', subject='Guide de démonstration pour le jury')
    doc.build(contenu(), onFirstPage=pied, onLaterPages=pied)
    print(sortie)
