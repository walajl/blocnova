/**
 * Reconnaissance d'un instrument par sa photo : la partie qui se calcule.
 *
 * Le modèle (MobileNetV3-Small, embarqué, sans réseau) transforme une photo en
 * 1 024 nombres, son « empreinte ». Reconnaître un instrument, c'est trouver,
 * parmi les empreintes que l'hôpital a apprises, celle qui lui ressemble le
 * plus. Rien d'autre : pas d'entraînement, pas de boîte noire, et de quoi
 * répondre à « pourquoi cette proposition ? » — parce que cette photo-ci
 * ressemble à celle-là.
 *
 * Tout ici est pur, donc testable sans navigateur ni modèle.
 */

/** Empreintes de modèles différents ne se comparent pas : le nom les sépare. */
export const MODELE = 'mobilenet_v3_small_100_224';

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
 * Seuils tirés de l'essai sur 36 photos publiques de Wikimedia Commons
 * (7 instruments, fonds et cadrages disparates) : 53 % de bonnes réponses en
 * premier choix, 78 % dans les trois premiers, contre 14 % au hasard. Les
 * propositions à la fois au-dessus de 0,55 et détachées de 0,05 de la suivante
 * étaient toutes justes (9 sur 9) ; sous 0,30, presque aucune.
 *
 * ponytail: seuils fixes, mesurés sur peu de photos et pas sur celles de
 * l'hôpital. Ils ne décident que du libellé affiché — l'agent confirme
 * toujours. À recaler sur le journal `ai_suggestions` quand il aura du volume.
 */
const SEUIL_INCONNU = 0.3;
const SEUIL_PROBABLE = 0.55;
const MARGE_PROBABLE = 0.05;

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
