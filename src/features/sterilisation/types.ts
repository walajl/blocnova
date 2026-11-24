/** Lifecycle of an instrument tray, ordered as it physically travels. */
export const BOX_STATUSES = [
  'en_composition',
  'a_steriliser',
  'en_cours_sterilisation',
  'sterile',
  'en_utilisation',
  'contamine',
  'perime',
  // 1.8 : indicateur biologique pas encore lu ; matériel hors service.
  'en_attente_liberation',
  'indisponible',
] as const;

export type BoxStatus = (typeof BOX_STATUSES)[number];

export interface Boite {
  id: string;
  code: string;
  libelle: string;
  type: string | null;
  qr_hash: string;
  numero_lot: string | null;
  statut: BoxStatus;
  date_sterilisation: string | null;
  date_expiration: string | null;
  cycle_count: number;
  /** La dernière étape de retraitement faite depuis le retour (1.8). */
  etape_retraitement?: EtapeRetraitement | null;
  motif_indisponibilite?: string | null;
  /** Le dernier lieu enregistré : réserve stérile, salle, lavage… (1.9). */
  emplacement?: string | null;
}

/** Le circuit d'une boîte revenue d'intervention, dans l'ordre. */
export const ETAPES_RETRAITEMENT = ['retour', 'predesinfection', 'lavage', 'controle', 'conditionnement'] as const;
export type EtapeRetraitement = (typeof ETAPES_RETRAITEMENT)[number];

export interface Instrument {
  id: string;
  code: string;
  libelle: string;
  categorie: string | null;
}

/** One line of a tray's composition: what it should contain, and how many. */
export interface CompositionLine {
  instrument_id: string;
  quantite_attendue: number;
  instrument: Instrument;
}

/** One line of the verification matrix, as the operator fills it in. */
export interface VerificationLine {
  instrument_id: string;
  present: boolean;
  quantite_constatee: number;
}

export interface Autoclave {
  id: string;
  code: string;
  modele: string | null;
  actif: boolean;
}

export type CycleStatus = 'en_cours' | 'termine' | 'echec';

export interface CycleAutoclave {
  id: string;
  /** « C-1082 » : le numéro qu'on dit (1.7). */
  numero?: number | null;
  autoclave_id: string;
  autoclave?: { code: string } | null;
  /** Indicateur biologique lu plus tard (1.8) : en_attente, conforme, non_conforme. */
  bi_statut?: 'en_attente' | 'conforme' | 'non_conforme' | null;
  /** Les boîtes du cycle, pour les tableaux de bord. */
  cycle_boites?: { boite: { id: string; code: string; libelle: string; qr_hash: string } | null }[];
  debut: string;
  fin: string | null;
  statut: CycleStatus;
  temperature_c: number | null;
  pression_bar: number | null;
  validation_physico_chimique: boolean | null;
  test_biologique: boolean | null;
  /**
   * Durée programmée du cycle, en minutes — manuel §2.
   *
   * Elle était écrite au lancement et relue nulle part : absente de la requête,
   * absente de ce type, absente de tous les écrans. L'agent la saisissait et ne
   * la revoyait jamais, ce qui rend impossible de vérifier après coup qu'un
   * cycle a tourné le temps prévu.
   */
  duree_min: number | null;
}

/**
 * Is this tray close enough to expiry to warn about?
 *
 * A tray expiring in two days is neither sterile-and-fine nor contaminated.
 * Collapsing that into either extreme would either hide a problem or train
 * staff to ignore red.
 */
export const EXPIRY_WARNING_DAYS = 7;

export function daysUntilExpiry(boite: Pick<Boite, 'date_expiration'>): number | null {
  if (!boite.date_expiration) return null;
  const ms = new Date(boite.date_expiration).getTime() - Date.now();
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}
