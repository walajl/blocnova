import { chercherInstruments } from '../catalogue';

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
