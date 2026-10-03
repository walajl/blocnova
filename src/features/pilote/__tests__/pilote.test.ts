import { enCsv, part, type StatistiquesPilote } from '../pilote';

const stats: StatistiquesPilote = {
  periode: { debut: '2026-10-01', fin: '2026-10-31', donnees_de_demonstration: false },
  activite: {
    interventions: 42,
    terminees: 40,
    annulees: 2,
    urgences: 5,
    par_salle: [{ salle: 'Salle 01', n: 20 }],
    par_acte: [{ acte: 'Cure de hernie; inguinale', n: 7 }],
  },
  temps: {
    actes_mesures: 40,
    retard_debut_median_min: 12.5,
    duree_mediane_min: 74,
    ecart_prediction_moyen_min: 9.2,
    ecart_catalogue_moyen_min: null,
  },
  securite: {
    clotures_refusees_comptage: 3,
    clotures_refusees_oms: 1,
    checklists_avec_probleme: 2,
    alertes_critiques: 2,
    acquittement_median_min: 1.5,
    anomalies: 4,
    anomalies_resolues: 4,
    resolution_mediane_min: 6,
  },
  sterilisation: { cycles: 30, cycles_non_conformes: 1 },
  ia: {
    reconnaissance_propositions: 50,
    reconnaissance_retenues: 41,
    reconnaissance_premier_choix: 36,
    memoire_bloc_propositions: 10,
    memoire_bloc_retenues: 8,
    filet_comptage_alertes: 1,
  },
};

describe('export des statistiques du pilote', () => {
  const csv = enCsv(stats).split('\n');

  it('ouvre directement dans Excel en français : séparateur point-virgule, en-tête', () => {
    expect(csv[0]).toBe('rubrique;indicateur;valeur');
  });

  it('écrit un indicateur par ligne', () => {
    expect(csv).toContain('Sécurité;clôtures arrêtées par un compte faux;3');
    expect(csv).toContain('IA;reconnaissance : premier choix retenu;36');
  });

  it('laisse vide ce qui n’a pas pu être mesuré plutôt que d’écrire « null »', () => {
    expect(csv).toContain('Temps;écart moyen à la durée du catalogue (min);');
  });

  it('protège un libellé qui contient le séparateur', () => {
    expect(csv).toContain('Activité par acte;"Cure de hernie; inguinale";7');
  });
});

describe('part', () => {
  it('arrondit un pourcentage et ne divise jamais par zéro', () => {
    expect(part(41, 50)).toBe('82 %');
    expect(part(0, 0)).toBe('-');
  });
});
