/**
 * Manuel d'utilisation BlocNova, dans la mise en forme du manuel écrit par le
 * service (Word) : sections numérotées, sous-titres à tiret, puces « * »
 * terminées par « ; », étapes numérotées. Seul le contenu suit l'application.
 *
 *   node scripts/docs/manuel.mjs [dossier]   → Manuel_Utilisation_BlocNova_v<version>.docx (+ .pdf via Word)
 *
 * Le PDF est exporté par Word lui-même (PowerShell, COM) quand Word est installé.
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { AlignmentType, Document, LevelFormat, Packer, Paragraph, TextRun } = require('docx');

const VERSION = '1.6';
const DATE = '17 octobre 2026';
const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dossier = resolve(process.argv[2] ?? join(RACINE, 'output', 'pdf'));
const base = join(dossier, `Manuel_Utilisation_BlocNova_v${VERSION}`);

const POLICE = 'Calibri';
const enfants = [];
const p = (texte, o = {}) =>
  enfants.push(new Paragraph({ spacing: { after: 80 }, ...o, children: [].concat(texte).map((t) => (typeof t === 'string' ? new TextRun(t) : t)) }));
const titreSection = (t) =>
  enfants.push(new Paragraph({ spacing: { before: 300, after: 120 }, children: [new TextRun({ text: t, bold: true, size: 30 })] }));
const sous = (t) => enfants.push(new Paragraph({ spacing: { before: 160, after: 80 }, children: [new TextRun({ text: `-  ${t}`, bold: true, size: 24 })] }));
const interTitre = (t) => enfants.push(new Paragraph({ spacing: { before: 200, after: 80 }, children: [new TextRun({ text: t, bold: true, size: 26 })] }));
const puces = (l) => l.forEach((t, i) => enfants.push(new Paragraph({ numbering: { reference: 'etoile', level: 0 }, spacing: { after: 40 }, children: [new TextRun(i === l.length - 1 ? `${t}.` : `${t} ;`)] })));
let liste = 0;
const etapes = (l) => {
  liste += 1;
  l.forEach((t) => enfants.push(new Paragraph({ numbering: { reference: 'etapes', level: 0, instance: liste }, spacing: { after: 40 }, children: [new TextRun(t)] })));
};

// ---- Titre ------------------------------------------------------------------
enfants.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 600, after: 0 }, children: [new TextRun({ text: 'MANUEL', bold: true, size: 56 })] }));
enfants.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'D’UTILISATION', bold: true, size: 56 })] }));
enfants.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text: 'BlocNova', bold: true, size: 44 })] }));
enfants.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 360 }, children: [new TextRun({ text: `Version ${VERSION} – ${DATE}`, size: 22 })] }));

// ---- 1 ----------------------------------------------------------------------
titreSection('1. Gestion des utilisateurs et des accès');
p('Chaque utilisateur dispose d’un compte personnel : un matricule (par exemple BN-10042) et un code d’accès. L’application s’ouvre dans le navigateur (PC ou téléphone) ou par l’application installée sur Android. La langue (français ou arabe) se choisit dans Paramètres.');
p('Profils :');
puces(['Chef de service', 'Surveillant', 'Chirurgien', 'Instrumentiste', 'Panseur', 'Agent de stérilisation', 'Résident (consultation seulement)']);
p('Chaque profil ne voit que ses écrans, et la base de données refuse elle-même tout geste qui n’appartient pas à son rôle. Un code oublié est remplacé par le surveillant ou le chef de service (Personnel → Nouveau code).');

// ---- 2 ----------------------------------------------------------------------
titreSection('2. Module de stérilisation');
sous('Création des boîtes');
p('L’agent de stérilisation :');
puces([
  'compose les boîtes dans l’application ( une seule fois )',
  'choisit les instruments dans le catalogue (570 instruments, chacun sous son nom français, avec recherche par nom) ou les scanne',
  'peut aussi photographier un instrument, ou toute la boîte étalée sur le champ : l’IA propose le nom de chaque instrument et l’agent confirme',
  'l’application attribue un QR Code à chaque boîte ; l’étiquette s’imprime depuis la fiche de la boîte',
]);
sous('Vérification avant stérilisation');
p('Avant le cycle :');
etapes([
  'L’agent sélectionne la boîte.',
  'Il vérifie la présence de tous les instruments.',
  'Chaque instrument doit être coché (la quantité se corrige si elle diffère).',
  'La boîte est validée pour la stérilisation.',
]);
sous('Cycle d’autoclave');
p('L’agent de stérilisation ou l’instrumentiste démarre le cycle et met le temps de cycle.');
p('Pendant le cycle :');
puces(['statut = « En cours de stérilisation »']);
p('Après le cycle :');
puces([
  'l’agent clôture le cycle avec les deux indicateurs (physico-chimique et biologique)',
  'si les deux sont conformes : statut = « Stérile » et stockage dans la réserve stérile',
  'sinon : la boîte reste à restériliser et le rappel sanitaire se déclenche',
  'le tracé de stérilisation (ticket ou écran de l’autoclave) est photographié et joint au cycle',
]);
p('Chaque boîte garde l’historique de ses stérilisations : la date, l’autoclave, le résultat et le nom de celui qui a fait la stérilisation, à chaque fois.');
sous('Apprendre les instruments à l’IA');
p('L’IA connaît d’office 45 instruments courants (Mayo, Metzenbaum, Kocher, Kelly, Crile, Allis, Babcock, Deaver, Farabeuf, Kerrison, manches de bistouri…) ; les autres s’apprennent dans « Apprendre un instrument (IA) ». L’agent :');
etapes([
  'choisit le filtre « Dans les boîtes » : on commence par les instruments réellement utilisés dans les boîtes de l’hôpital ;',
  'vérifie avec « Voir le dessin » (le dessin du catalogue Holtex) qu’il a en main le bon instrument ;',
  'pour chaque instrument, ajoute au moins trois photos, seul sur le champ, de près (l’instrument remplit la photo), sous des angles différents (cinq à dix pour les instruments qui se ressemblent : Kelly, Crile, Halsted, les ciseaux) ;',
  'passe au filtre « À apprendre » pour voir ce qui reste.',
]);
p('Quand l’IA propose un instrument, le dessin du catalogue s’affiche à côté de son nom : l’agent compare avant de confirmer. L’écran affiche la précision mesurée sur les photos de l’hôpital et le nombre d’instruments connus, dans les boîtes et dans tout le catalogue. L’IA fonctionne sur l’appareil, sans internet ; seule l’empreinte de la photo est enregistrée.');

// ---- 3 ----------------------------------------------------------------------
titreSection('3. Avant l’intervention');
interTitre('Interface Instrumentiste');
sous('Tableau de bord');
p('L’instrumentiste :');
etapes([
  'ouvre son programme et choisit le patient ;',
  'choisit son poste (« Je suis l’instrumentiste ») ;',
  'vérifie : nom et prénom, numéro de dossier, type d’intervention, allergies ;',
  'scanne le QR Code de la boîte avec la caméra ;',
  'remplit la checklist OMS : Sign In puis Time Out.',
]);
p('L’application affiche :');
puces(['contenu de la boîte', 'confirmation que la boîte est stérile — une boîte non stérile est refusée']);
interTitre('Interface Panseur');
p('Le panseur renseigne (Déclarer les consommables) :');
puces(['nombre de compresses ouvertes', 'nombre de champs utilisés', 'prothèses utilisées (cas d’orthopédie)']);
p('Il peut également signaler ( cocher ) :');
puces(['salle prête', 'instrumentiste prête', 'problème', 'alerte chirurgien', 'acte annulé', 'rien à signaler']);
p('Quand le patient est prêt, il appuie sur « Patient prêt » : le chirurgien, l’instrumentiste et le panseur de l’intervention reçoivent un appel plein écran pour se présenter et faire le lavage.');

// ---- 4 ----------------------------------------------------------------------
titreSection('4. Pendant l’intervention');
p('Interface Panseur :');
p('Ajout des compresses ouvertes pendant l’intervention : chaque ajout s’additionne à la quantité de départ et donne le total ouvert.');
puces(['compresses', 'champs', 'autres consommables']);
p('Pendant l’intervention, l’équipe peut aussi :');
puces([
  'mettre le temps d’opération (instrumentiste et chirurgien)',
  'déclarer une anomalie (panseur et instrumentiste) : le surveillant et le chirurgien sont prévenus',
  'envoyer une remarque à un rôle ou à une équipe',
]);

// ---- 5 ----------------------------------------------------------------------
titreSection('5. Fin de l’intervention');
sous('Comptage final');
p('L’application donne le total ouvert de chaque consommable. On compte :');
puces(['le nombre de compresses sur la table', 'le nombre de compresses restées dans le paquet']);
p('Compresses : sur la table + dans le paquet = total ouvert, exactement. L’écran indique « le compte est juste » ou « recomptez » avec l’écart.');
sous('Si le compte est correct');
puces([
  'checklist OMS Sign Out',
  'fermeture de l’intervention',
  'validation de sécurité',
]);
p('Si le compte est faux ou le Sign Out incomplet, la fermeture est refusée et le message indique la raison. Après la fermeture, la salle passe en nettoyage (l’équipe la déclare propre ensuite) et la boîte utilisée devient non stérile automatiquement.');

// ---- 6 ----------------------------------------------------------------------
titreSection('6. Interface Chirurgien');
p('Le chirurgien peut consulter :');
sous('Programme du jour');
puces(['patient', 'salle', 'heure', 'instrumentiste', 'type d’acte']);
sous('Statut du patient');
p('L’intervention peut être marquée :');
puces(['prêt', 'en cours', 'terminée']);
sous('Alertes');
p('Si le panseur signale un problème :');
puces(['une alerte est envoyée au chirurgien', 'elle apparaît en rouge sur l’écran et ne disparaît pas tant qu’il n’appuie pas sur « Acquitter »']);
sous('Recommandation');
puces(['les instruments supplémentaires à prévoir', 'la position du patient', 'une notification est envoyée à l’instrumentiste']);
sous('Compte rendu');
puces([
  'le compte rendu du bloc est construit à partir du dossier ; le chirurgien le valide et le signe',
  'une partie à part, le compte rendu opératoire : le chirurgien écrit ce qui s’est passé pendant l’opération, exactement, et le signe avec son nom ; une fois signé, il ne peut plus être modifié',
]);

// ---- 7 ----------------------------------------------------------------------
titreSection('7. Interface Surveillant');
p('Le surveillant gère :');
puces([
  'le programme opératoire (avec le chef de service)',
  'les patients et leurs dossiers : bouton « Ajouter un patient », et photo des analyses et de l’imagerie',
  'les salles',
  'les chirurgiens',
  'le personnel et les équipes',
  'les absences du personnel',
]);
sous('Absences du personnel');
etapes([
  'Dans Personnel, choisir le jour (aujourd’hui, demain ou une autre date).',
  'Sur la personne, « Marquer absent », puis le motif : maladie, congé, formation ou autre.',
  '« Annuler l’absence » si la personne revient.',
]);
p('Une personne absente est signalée dans le programme, et l’application refuse de la mettre sur une intervention ce jour-là.');
p('Il visualise :');
p('Statut des patients');
puces(['terminé', 'en cours', 'en attente']);
p('Statut des salles');
puces(['libre', 'occupée', 'en nettoyage']);

// ---- 8 ----------------------------------------------------------------------
titreSection('8. Tableau de bord global');
p('Affichage en temps réel :');
p('Bloc opératoire');
puces(['nombre d’interventions du jour', 'salles libres et occupées', 'interventions terminées', 'interventions annulées', 'la liste de chaque équipe, avec les absents du jour']);
p('Stérilisation');
puces(['boîtes en cours de stérilisation', 'boîtes stériles disponibles', 'boîtes utilisées']);
p('Alertes (la partie alerte reçoit et envoie)');
puces(['problème signalé', 'alerte chirurgien', 'acte annulé', 'patient prêt', 'anomalie déclarée']);
p('Traçabilité');
puces(['patient', 'intervention', 'boîte utilisée', 'personnel impliqué', 'heure de début et de fin', 'rappel sanitaire : un cycle non conforme et les patients exposés']);
p('Statistiques (chef de service et surveillant) : activité, temps, sécurité, stérilisation et IA sur 7, 30 ou 90 jours, sans nom de patient, avec export CSV.');

// ---- Document -----------------------------------------------------------------
const doc = new Document({
  creator: 'BlocNova',
  title: `Manuel d’utilisation BlocNova ${VERSION}`,
  styles: { default: { document: { run: { font: POLICE, size: 24 } } } },
  numbering: {
    config: [
      { reference: 'etoile', levels: [{ level: 0, format: LevelFormat.BULLET, text: '*', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
      { reference: 'etapes', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
    ],
  },
  sections: [{ properties: {}, children: enfants }],
});

mkdirSync(dossier, { recursive: true });
writeFileSync(`${base}.docx`, await Packer.toBuffer(doc));
console.log(`${base}.docx`);

// Le PDF, exporté par Word : le rendu est celui que le service connaît.
try {
  const ps = `$w = New-Object -ComObject Word.Application; $w.Visible = $false; ` +
    `$d = $w.Documents.Open('${base}.docx'); $d.SaveAs2('${base}.pdf', 17); $d.Close(0); $w.Quit()`;
  execFileSync('powershell', ['-NoProfile', '-Command', ps], { stdio: 'inherit' });
  console.log(`${base}.pdf`);
} catch {
  console.log('Word introuvable : ouvrir le .docx et l’enregistrer en PDF.');
}
