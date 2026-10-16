import { chercherInstruments, prioriser } from '../catalogue';

const CATALOGUE = [
  { code: 'INS-PIN-KOC', libelle: 'Pince de Kocher', categorie: 'Pince hémostatique' },
  { code: 'INS-ECA-FAR', libelle: 'Écarteur de Farabeuf', categorie: 'Écarteur' },
  { code: 'INS-RUG-DOY', libelle: 'Rugine de Doyen', categorie: 'Os' },
  { code: 'INS-VAL-DOY', libelle: 'Valve de Doyen', categorie: 'Écarteur' },
  { code: 'INS-HAR-REN', libelle: 'Haricot', categorie: null },
];
const codes = (q: string) => chercherInstruments(CATALOGUE, q).map((i) => i.code);

describe('chercherInstruments', () => {
  it('rend tout le catalogue quand rien n’est tapé', () => {
    expect(codes('  ')).toHaveLength(5);
  });

  it('ignore les accents et la casse', () => {
    expect(codes('ecarteur')).toEqual(['INS-ECA-FAR', 'INS-VAL-DOY']);
    expect(codes('ÉCARTEUR FARABEUF')).toEqual(['INS-ECA-FAR']);
  });

  it('cherche aussi le code et la catégorie, mots dans n’importe quel ordre', () => {
    expect(codes('ins-pin')).toEqual(['INS-PIN-KOC']);
    expect(codes('doyen os')).toEqual(['INS-RUG-DOY']);
    expect(codes('kocher pince')).toEqual(['INS-PIN-KOC']);
  });

  it('supporte un instrument sans catégorie', () => {
    expect(codes('haricot')).toEqual(['INS-HAR-REN']);
    expect(codes('introuvable')).toEqual([]);
  });
});

describe('prioriser', () => {
  const liste = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const enBoite = new Set(['c', 'a']);
  const connus = new Set(['a', 'b']);
  const ids = (l: { id: string }[]) => l.map((i) => i.id);

  it('met en tête les instruments des boîtes, dans l’ordre du catalogue', () => {
    expect(ids(prioriser(liste, enBoite, connus, 'tous'))).toEqual(['a', 'c', 'b', 'd']);
  });

  it('ne garde que ceux des boîtes', () => {
    expect(ids(prioriser(liste, enBoite, connus, 'boites'))).toEqual(['a', 'c']);
  });

  it('ne garde que ceux que l’IA ne connaît pas, ceux des boîtes d’abord', () => {
    expect(ids(prioriser(liste, enBoite, connus, 'a-apprendre'))).toEqual(['c', 'd']);
  });
});
