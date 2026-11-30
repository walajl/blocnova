"""Guide « Apprendre les instruments à l'IA », pour l'agent de stérilisation.

Suit l'écran /sterilisation/apprendre tel qu'il est (textes de src/i18n/translations.ts) :
changer l'écran, c'est changer ce fichier. Même mise en page que guide_demo.py.
Usage : python guide_ia.py ../../output/pdf/Guide_Apprendre_IA_BlocNova_FR.pdf
"""
import sys

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.platypus import PageBreak, SimpleDocTemplate, Spacer

from guide_demo import (SECONDAIRE, VERSION, P, capture, encadre, etape, puces, rangee, tableau)

ROLE = 'agent de stérilisation ou surveillante'


def pied(canvas, doc):
    canvas.saveState()
    canvas.setFont('Inter', 8)
    canvas.setFillColor(SECONDAIRE)
    canvas.drawString(20 * mm, 12 * mm, f'BlocNova {VERSION} · Apprendre les instruments à l’IA')
    canvas.drawRightString(190 * mm, 12 * mm, str(doc.page))
    canvas.restoreState()


def contenu():
    c = [Spacer(1, 30 * mm),
         P('BLOCNOVA', 'label'), Spacer(1, 4),
         P('Apprendre les instruments à l’IA', 'titre'), Spacer(1, 6),
         P('Le guide pas à pas pour que la photo reconnaisse les instruments de vos boîtes.', 'sous'),
         Spacer(1, 14),
         encadre('En une phrase', 'L’IA reconnaît un instrument parce que <b>vous</b> lui en avez montré des photos. '
                 'De bonnes photos donnent une bonne reconnaissance ; de mauvaises photos l’embrouillent. '
                 'Ce guide dit exactement comment faire de bonnes photos.'),
         Spacer(1, 8),
         encadre('À retenir', 'L’IA <b>propose</b>, vous <b>confirmez</b>. Même quand elle a raison 98 fois sur 100, '
                 'vous regardez l’instrument et vous confirmez. Le comptage physique reste la référence.'),
         Spacer(1, 10),
         P('Avant de commencer', 'h1'),
         tableau(['Il vous faut', 'Pourquoi'], [
             ['Un compte agent de stérilisation ou surveillante', 'Ce sont les seuls rôles qui peuvent apprendre à l’IA.'],
             ['Un PC avec caméra, ou un téléphone (Chrome ou application Android)', 'Le même modèle partout : une '
              'photo apprise sur le PC vaut sur le téléphone, et l’inverse.'],
             ['Un champ opératoire uni (vert ou bleu), posé à plat', 'Le même fond pour toutes les photos, et le même qu’au travail.'],
             ['Une bonne lumière, sans reflet', 'Lumière de la pièce ou du jour. Pas de flash : il fait briller l’acier.'],
             ['Les instruments propres et secs', 'Une goutte ou une tache trompe l’IA.'],
             ['30 minutes pour 15 instruments', 'Environ 2 minutes par instrument.'],
         ], [70, 100], mono_col=-1),
         PageBreak()]

    c += [P('Les étapes', 'h1'),
          etape(1, 'Ouvrir l’écran d’apprentissage', ROLE,
                'Menu <b>Stérilisation</b> (ou Boîtes) → <b>Nouvelle boîte</b> → bouton '
                '<b>« Apprendre un instrument (IA) »</b>. L’écran s’appelle « Apprendre les instruments à l’IA ». '
                'En haut, la carte <b>« Précision mesurée sur vos photos »</b> : c’est votre note, elle se met à jour '
                'toute seule.'),
          etape(2, 'Choisir les instruments de vos boîtes d’abord', ROLE,
                'Appuyez sur le filtre <b>« Dans les boîtes »</b>. La liste ne montre plus que les instruments de vos '
                'boîtes : ce sont les seuls qui comptent au quotidien. À côté de chaque nom, une étiquette dit où il en est :'
                '<br/>• <b>« À apprendre »</b> : aucune photo encore.'
                '<br/>• <b>« 1 / 3 photos »</b> : commencé, pas assez.'
                '<br/>• <b>« 5 photos »</b> : appris.'
                '<br/>• <b>« Connu d’office »</b> : l’IA le connaît déjà. Ajoutez quand même 3 photos des vôtres : '
                'elle le reconnaîtra mieux sur votre champ et sous votre lumière.'),
          etape(3, 'Préparer la photo', ROLE,
                'Posez <b>un seul instrument</b> sur le champ, au milieu, avec de l’espace autour. Rien d’autre dans '
                'l’image : pas de main, pas d’étiquette, pas d’autre instrument, pas de papier. Tenez le téléphone '
                'au-dessus, à 30 ou 40 cm : l’instrument doit remplir environ les deux tiers de l’image. '
                'Attendez que l’image soit nette avant de déclencher.'),
          etape(4, 'Prendre 5 photos par instrument, toutes différentes', ROLE,
                'Appuyez sur <b>« Ajouter des photos »</b> à côté de l’instrument, puis photographiez-le dans ces '
                '5 positions, une photo chacune :'
                '<br/>1. Vu de dessus, <b>fermé</b>.'
                '<br/>2. Vu de dessus, <b>ouvert</b> (pinces, ciseaux).'
                '<br/>3. <b>Retourné</b> sur l’autre face.'
                '<br/>4. <b>Tourné</b> d’un quart de tour.'
                '<br/>5. Pris <b>de biais</b>, un peu de côté.'
                '<br/>Cinq photos identiques n’apprennent rien de plus qu’une seule : c’est la variété qui compte.'),
          etape(5, 'Les instruments qui se ressemblent : 10 photos', ROLE,
                'Kelly, Crile et Halsted ; les pinces d’Adson avec ou sans griffes ; les ciseaux droits et courbes ; '
                'les porte-aiguilles de tailles proches. Pour eux, <b>10 photos chacun</b> : les 5 positions, puis '
                '5 photos <b>de plus près</b> sur ce qui les distingue (le bout des mors, les griffes, la courbure). '
                'Apprenez les sosies <b>le même jour</b>, l’un après l’autre.'),
          etape(6, 'Lire la précision', ROLE,
                'Dès que deux instruments ont au moins deux photos, la carte affiche par exemple '
                '<b>« 57 photos sur 60 retrouvent leur instrument »</b>. Elle retire chaque photo à son tour et '
                'demande à l’IA de la reconnaître avec les autres. C’est une mesure réelle sur <b>vos</b> photos, '
                'pas un chiffre annoncé.'),
          etape(7, 'Tester comme au travail', ROLE,
                'Revenez à <b>Nouvelle boîte</b> → <b>« Photographier l’instrument »</b>. Prenez une <b>nouvelle</b> '
                'photo de chaque instrument, jamais apprise. Regardez la première proposition : juste ou fausse ? '
                'Notez-le sur la fiche de suivi (dernière page). Ne confirmez rien dans la boîte pendant le test : '
                'quittez sans enregistrer.'),
          etape(8, 'Corriger les erreurs', ROLE,
                'Si l’IA propose le mauvais nom, regardez <b>lequel</b>. Ajoutez 3 photos de l’instrument '
                'photographié <b>et</b> 3 photos de celui qu’elle a proposé à tort, en insistant sur ce qui les '
                'distingue. Si une photo a été apprise sous le mauvais nom, appuyez sur <b>« Oublier »</b> sur cet '
                'instrument, puis <b>« Confirmer l’oubli »</b> : toutes ses photos sont effacées ; reprenez-le à '
                'l’étape 4. Refaites le test de l’étape 7.'),
          PageBreak()]

    c += [P('Bonne photo, mauvaise photo', 'h1'),
          tableau(['Faire', 'Ne pas faire'], [
              ['Un seul instrument sur le champ', 'Deux instruments sur la même photo d’apprentissage'],
              ['Le même champ uni qu’au travail', 'Une table en inox, un plateau, une feuille blanche'],
              ['Lumière douce, sans reflet', 'Flash, plein soleil, ombre de la main sur l’instrument'],
              ['Photo nette, téléphone immobile', 'Photo floue ou bougée : supprimez-la et refaites-la'],
              ['L’instrument entier dans l’image', 'Un bout coupé par le bord de l’image'],
              ['Ouvert, fermé, retourné, tourné, de biais', 'Cinq fois la même position'],
              ['Vérifier le nom avant d’ajouter', 'Ajouter des photos sous le mauvais nom (c’est l’erreur la plus grave)'],
          ], [85, 85], mono_col=-1),
          Spacer(1, 10),
          rangee([capture('tel-apprendre.jpg', 55, 'L’écran « Apprendre les instruments à l’IA » sur téléphone. '
                          'En haut, la précision mesurée ; dessous, la recherche et les filtres.'),
                  [P('Ce que montre la carte', 'h2'),
                   *puces(['<b>Instruments appris</b> : combien ont des photos, sur les 570 du catalogue.',
                           '<b>Photos apprises</b> : le total de vos photos.',
                           '<b>Connus d’office</b> : ceux que l’IA connaissait avant vous (44).',
                           '<b>Connus, dans les boîtes</b> : combien des instruments de vos boîtes '
                           'l’IA connaît. <b>Le but : que les deux nombres soient égaux</b> (par exemple 23 / 23).']),
                   Spacer(1, 6),
                   P('<font color="#a51717"><b>Confidentialité.</b></font> L’IA ne garde jamais la photo : '
                     'seulement une suite de nombres calculée à partir d’elle. Ne photographiez jamais un patient, '
                     'un dossier ou une étiquette portant un nom.')]],
                 [60, 112]),
          PageBreak()]

    c += [P('Viser 98 %', 'h1'),
          encadre('Soyons honnêtes', '98 % est un <b>objectif</b>, pas une promesse. Personne ne peut garantir un '
                  'chiffre à l’avance : c’est la carte « Précision mesurée sur vos photos » qui dit la vérité, sur vos '
                  'instruments. Des instruments bien différents (écarteur, ciseaux, porte-aiguille) atteignent souvent '
                  '95 % et plus avec de bonnes photos ; les sosies (Kelly, Crile, Halsted) restent plus difficiles. '
                  'C’est pour cela que la personne confirme toujours.'),
          Spacer(1, 8),
          tableau(['La carte affiche', 'Ce que cela veut dire', 'Que faire'], [
              ['Moins de 80 %', 'Photos trop semblables, ou mal nommées', 'Vérifier les noms ; « Oublier » et refaire '
               'les instruments douteux avec les 5 positions'],
              ['80 à 90 %', 'Quelques sosies se confondent', 'Étape 5 : 10 photos pour chaque sosie, de près sur ce qui '
               'les distingue'],
              ['90 à 95 %', 'Bon', 'Tester (étape 7) et corriger les instruments qui se trompent encore'],
              ['95 % et plus', 'Très bon', 'Ajouter de temps en temps une photo prise en conditions réelles'],
          ], [32, 55, 83], mono_col=-1),
          Spacer(1, 8),
          P('Les cinq leviers qui font monter la précision', 'h2'),
          *puces(['<b>La variété</b> : 5 positions différentes valent mieux que 15 photos identiques.',
                  '<b>Les mêmes conditions qu’au travail</b> : même champ, même pièce, même lumière que là où l’on '
                  'composera les boîtes.',
                  '<b>Les bons noms</b> : une seule photo sous le mauvais nom suffit à créer des erreurs. '
                  'En cas de doute, « Oublier » et refaire.',
                  '<b>Les sosies en priorité</b> : ce sont eux qui font baisser la note.',
                  '<b>Un instrument par photo</b> : la boîte entière étalée se reconnaît bien, mais seulement '
                  'quand chaque instrument a été appris seul.']),
          Spacer(1, 8),
          P('Problèmes fréquents', 'h2'),
          tableau(['Problème', 'Solution'], [
              ['« Précision pas encore mesurable »', 'Il faut au moins deux instruments appris, avec deux photos chacun.'],
              ['La caméra ne s’ouvre pas', 'Autoriser la caméra dans Chrome (cadenas à gauche de l’adresse), puis recharger.'],
              ['Le bouton « Ajouter des photos » n’apparaît pas', 'Votre rôle ne permet pas d’apprendre : se connecter en '
               'agent de stérilisation ou surveillante.'],
              ['Dans l’application Android, la photo ne s’analyse pas', 'Le téléphone doit joindre le serveur '
               '(Wi-Fi de l’hôpital) : il en charge le modèle à la première photo. Sinon, ouvrir le site dans Chrome.'],
              ['La précision baisse après un ajout', 'La dernière photo est sans doute floue ou sous le mauvais nom : '
               '« Oublier » l’instrument concerné et le refaire.'],
          ], [62, 108], mono_col=-1),
          PageBreak()]

    lignes = [['&nbsp;<br/>&nbsp;', '', '', '', ''] for _ in range(16)]
    c += [P('Fiche de suivi', 'h1'),
          P('À imprimer. Une ligne par instrument de vos boîtes. Test 1 et Test 2 : une nouvelle photo, '
            'jamais apprise ; notez OUI si la première proposition est juste, NON sinon.'),
          Spacer(1, 6),
          tableau(['Instrument', 'Photos', 'Test 1', 'Test 2', 'Corrigé le'], lignes, [70, 22, 22, 22, 34], mono_col=-1),
          Spacer(1, 8),
          P('Date : ____________   Précision affichée : ______ %   Connus, dans les boîtes : ____ / ____   '
            'Fait par : ______________', 'petit')]
    return c


if __name__ == '__main__':
    sortie = sys.argv[1] if len(sys.argv) > 1 else 'Guide_Apprendre_IA_BlocNova_FR.pdf'
    doc = SimpleDocTemplate(sortie, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm,
                            bottomMargin=20 * mm, title='Apprendre les instruments à l’IA — BlocNova',
                            author='BlocNova', subject='Guide pour l’agent de stérilisation')
    doc.build(contenu(), onFirstPage=pied, onLaterPages=pied)
    print(sortie)
