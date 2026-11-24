import type { Instrument } from '@/features/sterilisation/types';

/** « Écarteur » et « ecarteur » sont le même mot pour qui tape vite, ganté. */
export function plier(texte: string): string {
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

export type FiltreApprentissage = 'tous' | 'boites' | 'a-apprendre';

/**
 * Ce que l'écran d'apprentissage montre, et dans quel ordre. 570 instruments ne
 * s'apprennent pas d'un coup : ceux qui sont dans une boîte de l'hôpital passent
 * en tête, c'est par eux qu'on commence ; « à apprendre » ne garde que ceux que
 * l'IA ne connaît pas encore. L'ordre du catalogue est gardé à l'intérieur.
 */
export function prioriser<T extends { id: string }>(
  instruments: readonly T[],
  enBoite: ReadonlySet<string>,
  connus: ReadonlySet<string>,
  filtre: FiltreApprentissage,
): T[] {
  return instruments
    .filter((i) => filtre === 'tous' || (filtre === 'boites' ? enBoite.has(i.id) : !connus.has(i.id)))
    .map((i, rang) => ({ i, rang }))
    .sort((a, b) => Number(enBoite.has(b.i.id)) - Number(enBoite.has(a.i.id)) || a.rang - b.rang)
    .map(({ i }) => i);
}
