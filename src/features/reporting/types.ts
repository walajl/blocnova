export interface CompteRenduData {
  intervention: {
    id: string;
    date: string;
    debut: string | null;
    fin: string | null;
    duree_min: number | null;
    statut: string;
    urgence: boolean;
    score_asa: number | null;
    position: string | null;
  };
  patient: {
    mrn: string;
    nom: string;
    prenom: string;
    date_naissance: string | null;
    allergies: string[];
  };
  acte: { code: string; libelle: string; specialite: string | null };
  salle: string | null;
  equipe: {
    chirurgien: string | null;
    instrumentiste: string | null;
    panseur: string | null;
    anesthesiste: string | null;
  };
  plateaux: {
    code: string;
    libelle: string;
    sterilise_le: string | null;
    lot: string | null;
    scanne_le: string | null;
  }[];
  consommables: {
    libelle: string;
    initial: number;
    restant: number | null;
    utilise: number | null;
  }[];
  checklists: {
    phase: string;
    salle_prete: boolean;
    instrumentiste_prete: boolean;
    probleme: boolean;
    alerte_chirurgien: boolean;
    acte_annule: boolean;
    rien_a_signaler: boolean;
    commentaire: string | null;
  }[];
  alertes: { severite: string; message: string; le: string }[];
}
