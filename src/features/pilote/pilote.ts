import type { BlocNovaClient } from '@/lib/supabase';

/**
 * Les statistiques d'un pilote en conditions réelles.
 *
 * Tout est agrégé par la base (`statistiques_pilote`) : aucun nom ni numéro de
 * dossier n'en sort, si bien que le tableau et son export peuvent être remis à
 * un ministère ou à un jury tels quels.
 */
export interface StatistiquesPilote {
  periode: { debut: string; fin: string; donnees_de_demonstration: boolean };
  activite: {
    interventions: number;
    terminees: number;
    annulees: number;
    urgences: number;
    par_salle: { salle: string; n: number }[];
    par_acte: { acte: string; n: number }[];
  };
  temps: {
    actes_mesures: number;
    retard_debut_median_min: number | null;
    duree_mediane_min: number | null;
    ecart_prediction_moyen_min: number | null;
    ecart_catalogue_moyen_min: number | null;
  };
  securite: {
    clotures_refusees_comptage: number;
    clotures_refusees_oms: number;
    checklists_avec_probleme: number;
    alertes_critiques: number;
    acquittement_median_min: number | null;
    anomalies: number;
    anomalies_resolues: number;
    resolution_mediane_min: number | null;
  };
  sterilisation: { cycles: number; cycles_non_conformes: number };
  ia: {
    reconnaissance_propositions: number;
    reconnaissance_retenues: number;
    reconnaissance_premier_choix: number;
    memoire_bloc_propositions: number;
    memoire_bloc_retenues: number;
    filet_comptage_alertes: number;
  };
}

export async function statistiquesPilote(
  client: BlocNovaClient,
  input: { debut: string; fin: string; demonstration: boolean },
): Promise<StatistiquesPilote> {
  const { data, error } = await client.rpc('statistiques_pilote', {
    p_debut: input.debut,
    p_fin: input.fin,
    p_inclure_synthetiques: input.demonstration,
  });
  if (error) throw new Error(error.message);
  return data as unknown as StatistiquesPilote;
}

/** Un pourcentage lisible, ou un tiret quand il n'y a rien à diviser. */
export function part(n: number, sur: number): string {
  return sur > 0 ? `${Math.round((100 * n) / sur)} %` : '-';
}

/**
 * Le tableau en CSV : une ligne par indicateur, séparateur « ; » pour qu'Excel
 * l'ouvre directement avec des réglages français.
 */
export function enCsv(s: StatistiquesPilote): string {
  const lignes: [string, string, string | number | null][] = [
    ['Période', 'début', s.periode.debut],
    ['Période', 'fin', s.periode.fin],
    ['Période', 'données de démonstration incluses', s.periode.donnees_de_demonstration ? 'oui' : 'non'],
    ['Activité', 'interventions', s.activite.interventions],
    ['Activité', 'terminées', s.activite.terminees],
    ['Activité', 'annulées', s.activite.annulees],
    ['Activité', 'urgences', s.activite.urgences],
    ...s.activite.par_salle.map((x): [string, string, number] => ['Activité par salle', x.salle, x.n]),
    ...s.activite.par_acte.map((x): [string, string, number] => ['Activité par acte', x.acte, x.n]),
    ['Temps', 'actes mesurés', s.temps.actes_mesures],
    ['Temps', 'retard médian au début (min)', s.temps.retard_debut_median_min],
    ['Temps', 'durée médiane (min)', s.temps.duree_mediane_min],
    ['Temps', 'écart moyen à la durée prédite (min)', s.temps.ecart_prediction_moyen_min],
    ['Temps', 'écart moyen à la durée du catalogue (min)', s.temps.ecart_catalogue_moyen_min],
    ['Sécurité', 'clôtures arrêtées par un compte faux', s.securite.clotures_refusees_comptage],
    ['Sécurité', 'clôtures arrêtées par un Sign Out incomplet', s.securite.clotures_refusees_oms],
    ['Sécurité', 'checklists signalant un problème', s.securite.checklists_avec_probleme],
    ['Sécurité', 'alertes critiques', s.securite.alertes_critiques],
    ['Sécurité', 'délai médian d’acquittement (min)', s.securite.acquittement_median_min],
    ['Sécurité', 'anomalies déclarées', s.securite.anomalies],
    ['Sécurité', 'anomalies résolues', s.securite.anomalies_resolues],
    ['Sécurité', 'délai médian de résolution (min)', s.securite.resolution_mediane_min],
    ['Stérilisation', 'cycles', s.sterilisation.cycles],
    ['Stérilisation', 'cycles non conformes', s.sterilisation.cycles_non_conformes],
    ['IA', 'reconnaissance : propositions', s.ia.reconnaissance_propositions],
    ['IA', 'reconnaissance : retenues', s.ia.reconnaissance_retenues],
    ['IA', 'reconnaissance : premier choix retenu', s.ia.reconnaissance_premier_choix],
    ['IA', 'mémoire du bloc : propositions', s.ia.memoire_bloc_propositions],
    ['IA', 'mémoire du bloc : retenues', s.ia.memoire_bloc_retenues],
    ['IA', 'filet de comptage : alertes', s.ia.filet_comptage_alertes],
  ];
  const cellule = (v: string | number | null) => {
    const texte = v === null ? '' : String(v);
    return /[";\n]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
  };
  return ['rubrique;indicateur;valeur', ...lignes.map((l) => l.map(cellule).join(';'))].join('\n');
}
