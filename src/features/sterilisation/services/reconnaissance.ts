/**
 * Reconnaissance d'un instrument par sa photo : la partie qui se calcule.
 *
 * Le modèle (MobileNetV3-Small réentraîné sur des photos d'instruments
 * chirurgicaux, `ml/instruments/` ; embarqué, sans réseau) transforme une photo
 * en 1 024 nombres, son « empreinte ». Reconnaître un instrument, c'est trouver,
 * parmi les empreintes que l'hôpital a apprises, celle qui lui ressemble le
 * plus. Sur le poste, rien d'autre : pas de boîte noire, et de quoi répondre à
 * « pourquoi cette proposition ? » — parce que cette photo-ci ressemble à
 * celle-là.
 *
 * Tout ici est pur, donc testable sans navigateur ni modèle.
 */

/**
 * Empreintes de modèles différents ne se comparent pas : le nom les sépare.
 * Jusqu'à 1.3.1, `mobilenet_v3_small_100_224`, le modèle ImageNet d'origine ;
 * en 1.4, `blocnova_instruments_v1`. Les empreintes d'un ancien modèle restent en
 * base, ignorées, et l'instrument se réapprend.
 */
export const MODELE = 'blocnova_instruments_v2';

export interface Empreinte {
  instrument_id: string;
  vecteur: number[];
  /**
   * `reference` : chargée d'avance depuis un jeu de photos public, pour que l'IA
   * reconnaisse l'instrument dès l'installation. Elle sert à proposer, jamais à
   * mesurer : la précision affichée porte sur les photos de l'hôpital.
   */
  origine?: 'hopital' | 'reference';
}

/** Les photos prises par l'hôpital, seules à compter dans la précision mesurée. */
export const deLHopital = (empreintes: readonly Empreinte[]) =>
  empreintes.filter((e) => e.origine !== 'reference');

export interface Proposition {
  instrument_id: string;
  /** Cosinus entre la photo et la photo apprise la plus proche, de -1 à 1. */
  score: number;
}

export type Confiance = 'probable' | 'incertaine' | 'inconnue';

/**
 * Seuils mesurés pour ce modèle (`ml/instruments/seuils.py`) sur 4 480 photos
 * d'une source qu'il n'a jamais vue (Mendeley « SURGICAL TOOLS », 7 instruments
 * dont 3 ciseaux qui se ressemblent), 5 à 10 photos apprises par instrument et
 * un instrument laissé sans photo pour voir ce que devient un inconnu : au-dessus
 * de 0,75 et détachée de 0,08 de la suivante, la proposition est juste 88 % du
 * temps, et un instrument jamais appris n'y arrive que 2 à 4 fois sur cent (avec
 * les seuils d'avant, 0,55 et 0,05 : 80 % et 28 %). Sous 0,30, une proposition
 * est plus souvent fausse que juste.
 *
 * ponytail: seuils fixes, mesurés sur des photos publiques et pas sur celles de
 * l'hôpital. Ils ne décident que du libellé affiché — l'agent confirme
 * toujours. À recaler sur le journal `ai_suggestions` quand il aura du volume.
 */
const SEUIL_INCONNU = 0.3;
const SEUIL_PROBABLE = 0.75;
const MARGE_PROBABLE = 0.08;

/**
 * La photo et ses trois miroirs (gauche-droite, haut-bas, les deux), à la
 * suite, pour le modèle : un instrument posé dans l'autre sens donne la même
 * empreinte, et la moyenne des quatre reconnaît mieux qu'une seule vue (62,8 %
 * contre 60,3 % en premier choix sur les photos de l'essai ci-dessus).
 * Entrée : les pixels RGBA d'un carré `cote` × `cote` ; sortie : 4 images RGB de 0 à 1.
 */
export function quatreVues(rgba: ArrayLike<number>, cote: number): Float32Array {
  const n = cote * cote * 3;
  const out = new Float32Array(4 * n);
  for (let y = 0; y < cote; y++) {
    for (let x = 0; x < cote; x++) {
      const i = (y * cote + x) * 4;
      const miroirs = [
        [y, x],
        [y, cote - 1 - x],
        [cote - 1 - y, x],
        [cote - 1 - y, cote - 1 - x],
      ];
      miroirs.forEach(([yy, xx], v) => {
        const j = v * n + (yy! * cote + xx!) * 3;
        out[j] = rgba[i]! / 255;
        out[j + 1] = rgba[i + 1]! / 255;
        out[j + 2] = rgba[i + 2]! / 255;
      });
    }
  }
  return out;
}

/**
 * Les sorties du modèle pour les `vues` d'une même photo, chacune ramenée à la
 * longueur 1, additionnées, ramenées à la longueur 1, puis arrondies : cinq
 * décimales suffisent au cosinus et allègent ce que chaque poste télécharge.
 */
export function moyenneDesVues(brut: ArrayLike<number>, vues: number): number[] {
  const d = brut.length / vues;
  const somme = Array.from({ length: d }, () => 0);
  for (let v = 0; v < vues; v++) {
    let norme = 0;
    for (let k = 0; k < d; k++) norme += brut[v * d + k]! ** 2;
    norme = Math.sqrt(norme) || 1;
    for (let k = 0; k < d; k++) somme[k] = somme[k]! + brut[v * d + k]! / norme;
  }
  const n = Math.sqrt(somme.reduce((s, x) => s + x * x, 0)) || 1;
  return somme.map((x) => Math.round((x / n) * 1e5) / 1e5);
}

export function cosinus(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) return 0;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  // Une empreinte nulle ne ressemble à rien, plutôt qu'à NaN.
  return aa === 0 || bb === 0 ? 0 : ab / Math.sqrt(aa * bb);
}

/**
 * Les instruments qui ressemblent le plus à la photo, le meilleur d'abord.
 * Chaque instrument est noté par sa photo apprise la plus proche.
 *
 * ponytail: comparaison à toutes les empreintes, une par une. Instantané pour
 * quelques centaines de photos (la base en borne le nombre par instrument) ;
 * au-delà, pgvector côté serveur.
 */
export function proposer(
  vecteur: readonly number[],
  empreintes: readonly Empreinte[],
  combien = 3,
): Proposition[] {
  const meilleur = new Map<string, number>();
  for (const e of empreintes) {
    const score = cosinus(vecteur, e.vecteur);
    if (score > (meilleur.get(e.instrument_id) ?? -Infinity)) meilleur.set(e.instrument_id, score);
  }
  return [...meilleur]
    .map(([instrument_id, score]) => ({ instrument_id, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, combien);
}

/** Ce que vaut la première proposition. Avec un seul instrument appris, rien de sûr. */
export function confiance(propositions: readonly Proposition[]): Confiance {
  const [premier, second] = propositions;
  if (!premier || premier.score < SEUIL_INCONNU) return 'inconnue';
  if (!second) return 'incertaine';
  return premier.score >= SEUIL_PROBABLE && premier.score - second.score >= MARGE_PROBABLE
    ? 'probable'
    : 'incertaine';
}

/**
 * La précision mesurée sur les photos de l'hôpital lui-même.
 *
 * Chaque photo apprise est retirée à son tour, puis reconnue à l'aide des
 * autres : on compte combien retrouvent leur instrument en premier choix. C'est
 * le chiffre affiché à l'écran — une mesure, pas une promesse.
 *
 * Une photo seule pour son instrument ne peut pas se retrouver une fois
 * retirée : elle ne compte pas. Avec moins de deux instruments appris il n'y a
 * rien à confondre, donc rien à mesurer.
 */
export function precisionMesuree(
  empreintes: readonly Empreinte[],
): { justes: number; total: number } | null {
  const parInstrument = new Map<string, number>();
  for (const e of empreintes) {
    parInstrument.set(e.instrument_id, (parInstrument.get(e.instrument_id) ?? 0) + 1);
  }
  if (parInstrument.size < 2) return null;

  let justes = 0;
  let total = 0;
  empreintes.forEach((e, i) => {
    if ((parInstrument.get(e.instrument_id) ?? 0) < 2) return;
    total += 1;
    const [premier] = proposer(e.vecteur, empreintes.filter((_, j) => j !== i), 1);
    if (premier?.instrument_id === e.instrument_id) justes += 1;
  });
  return total === 0 ? null : { justes, total };
}
