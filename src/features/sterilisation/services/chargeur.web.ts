import type { Encodeur } from './encodeur.web';

let encodeur: Promise<Encodeur> | null = null;

/**
 * Le modèle se charge à la première photo, une fois pour toute la session,
 * qu'elle montre un instrument ou toute une boîte.
 */
export function chargerEncodeur(): Promise<Encodeur> {
  if (encodeur) return encodeur;

  const chargement = import('./encodeur.web').then((m) => m.creerEncodeur());
  encodeur = chargement;
  // Un chargement raté (réseau coupé au mauvais moment) doit pouvoir être retenté.
  chargement.catch(() => {
    encodeur = null;
  });
  return chargement;
}
