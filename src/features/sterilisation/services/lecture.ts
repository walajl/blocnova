/**
 * Les étiquettes lues sur cet appareil, le temps d'en faire quelque chose.
 *
 * Associer une boîte à une intervention exige son secret : c'est la preuve
 * qu'une étiquette a été lue (`scanner_boite_intervention`). La fiche ne
 * propose donc « Associer » qu'après une lecture, jamais depuis une liste ou un
 * code tapé, et le secret reste en mémoire, hors de toute adresse.
 */
const lues = new Map<string, { secret: string; at: number }>();
const DUREE_MS = 15 * 60_000;

export function noterLecture(boiteId: string, secret: string): void {
  lues.set(boiteId, { secret, at: Date.now() });
}

export function secretLu(boiteId: string): string | null {
  const lecture = lues.get(boiteId);
  return lecture && Date.now() - lecture.at < DUREE_MS ? lecture.secret : null;
}

/**
 * Une étiquette ouverte par l'appareil photo d'un téléphone pas encore
 * connecté : son secret attend la connexion dans l'onglet, puis /b reprend.
 */
const CLE = 'blocnova.etiquette';

export function garderEtiquette(secret: string): void {
  try {
    globalThis.sessionStorage?.setItem(CLE, secret);
  } catch {
    // Stockage refusé (navigation privée) : il suffira de rescanner.
  }
}

export function etiquetteGardee(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(CLE) ?? null;
  } catch {
    return null;
  }
}

export function oublierEtiquetteGardee(): void {
  try {
    globalThis.sessionStorage?.removeItem(CLE);
  } catch {
    // Rien à oublier.
  }
}
