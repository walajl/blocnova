import { etatBesoin } from '../besoins';

describe('préparation : une ligne de besoin', () => {
  it("est prête quand les boîtes associées suffisent", () => {
    expect(etatBesoin({ quantite: 1, associees: 1, disponibles: 0 })).toBe('prete');
  });
  it('est à préparer quand la réserve stérile couvre ce qui manque', () => {
    expect(etatBesoin({ quantite: 2, associees: 1, disponibles: 1 })).toBe('a_preparer');
  });
  it("est bloquante quand ni l'une ni l'autre ne suffit", () => {
    expect(etatBesoin({ quantite: 2, associees: 0, disponibles: 1 })).toBe('bloquante');
    expect(etatBesoin({ quantite: 1, associees: 0, disponibles: 0 })).toBe('bloquante');
  });
});
