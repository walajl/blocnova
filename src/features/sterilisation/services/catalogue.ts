import type { Instrument } from '@/features/sterilisation/types';

/** « Écarteur » et « ecarteur » sont le même mot pour qui tape vite, ganté. */
function plier(texte: string): string {
  return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Le catalogue compte une centaine d'instruments : on le cherche, on ne le
 * parcourt pas. Chaque mot tapé doit se retrouver dans le nom, le code ou la
 * catégorie, dans n'importe quel ordre (« kocher pince », « ins-pin », « os »).
 */
export function chercherInstruments<T extends Pick<Instrument, 'code' | 'libelle' | 'categorie'>>(
  instruments: readonly T[],
  recherche: string,
): T[] {
  const mots = plier(recherche).split(/\s+/).filter(Boolean);
  if (mots.length === 0) return [...instruments];
  return instruments.filter((ins) => {
    const texte = plier(`${ins.libelle} ${ins.code} ${ins.categorie ?? ''}`);
    return mots.every((m) => texte.includes(m));
  });
}
