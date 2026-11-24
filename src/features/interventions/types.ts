export const INTERVENTION_STATUSES = [
  'planifiee',
  'patient_pret',
  'en_cours',
  'terminee',
  'annulee',
] as const;

export type InterventionStatus = (typeof INTERVENTION_STATUSES)[number];

export interface Patient {
  id: string;
  mrn: string;
  nom: string;
  prenom: string;
  date_naissance: string | null;
  allergies: string[];
}

export interface Acte {
  id: string;
  code: string;
  libelle: string;
  /** « Orthopédie », « Chirurgie générale » : la ligne du dessus dans les tableaux. */
  specialite?: string | null;
  duree_estimee_min: number | null;
}

export interface SalleRef {
  id: string;
  code: string;
  /** « Salle 3 », quand la salle en porte un. */
  nom?: string | null;
  statut?: 'libre' | 'occupee' | 'nettoyage' | 'maintenance';
  /** Le bloc qui contient la salle (carnet : « Bloc A → Salle A »). */
  bloc?: { code: string } | null;
}

/** « Bloc A · Salle 02 », ou le seul code quand la salle n'a pas de bloc. */
export function nomSalle(salle: { code: string; bloc?: { code: string } | null } | null | undefined): string {
  if (!salle) return '—';
  return salle.bloc ? `${salle.bloc.code} · ${salle.code}` : salle.code;
}

export interface Personne {
  nom: string;
  prenom: string;
}

/** « K. GHARBI » — assez pour reconnaître un collègue sur une ligne de programme. */
export function nomCourt(p: Personne | null | undefined): string {
  return p ? `${p.prenom.charAt(0)}. ${p.nom.toUpperCase()}` : '—';
}

export interface Intervention {
  id: string;
  /** Le numéro qu'on dit à voix haute : INT-0261 (1.7). Absent du service Spring. */
  numero?: number | null;
  date_prevue: string;
  heure_debut: string | null;
  heure_fin: string | null;
  statut: InterventionStatus;
  urgence: boolean;
  score_asa: number | null;
  position_patient: string | null;
  instruments_supplementaires: string[];
  /** Feeds the per-surgeon factor in the duration model. */
  chirurgien_id: string | null;
  // L'équipe désignée. Optionnelle : le service Spring ne la renvoie pas encore.
  instrumentiste_id?: string | null;
  panseur_id?: string | null;
  chirurgien?: Personne | null;
  instrumentiste?: Personne | null;
  panseur?: Personne | null;
  patient: Patient;
  acte: Acte;
  salle: SalleRef | null;
}

/** A tray scanned into an intervention. */
export interface InterventionBoite {
  boite_id: string;
  scanne_at: string | null;
  sterilite_confirmee: boolean;
  boite: { code: string; libelle: string; date_expiration: string | null };
}

export interface Consommable {
  id: string;
  code: string;
  libelle: string;
  type: 'compresse' | 'champ' | 'prothese' | 'autre' | 'aiguille' | 'lame';
  unite: string;
}

export interface InterventionConsommable {
  id: string;
  consommable_id: string;
  quantite_initiale: number;
  quantite_restante: number | null;
  /** Compte final : retrouvées sur la table. Sur la table + restantes = ouvertes. */
  quantite_sur_table: number | null;
  quantite_utilisee: number | null;
  consommable: Consommable;
}

/** The six toggles from the manual's safety checklist. */
export interface ChecklistFlags {
  salle_prete: boolean;
  instrumentiste_prete: boolean;
  probleme: boolean;
  alerte_chirurgien: boolean;
  acte_annule: boolean;
  rien_a_signaler: boolean;
}

export const EMPTY_CHECKLIST: ChecklistFlags = {
  salle_prete: false,
  instrumentiste_prete: false,
  probleme: false,
  alerte_chirurgien: false,
  acte_annule: false,
  rien_a_signaler: false,
};

/**
 * "Rien à signaler" is mutually exclusive with reporting something.
 *
 * Allowing both would produce a record that says nothing happened and also
 * that the surgeon was alerted — unreadable afterwards, and exactly the kind
 * of contradiction an incident review cannot resolve.
 */
export function reconcileChecklist(
  flags: ChecklistFlags,
  changed: keyof ChecklistFlags,
): ChecklistFlags {
  const next = { ...flags, [changed]: !flags[changed] };

  if (changed === 'rien_a_signaler' && next.rien_a_signaler) {
    return { ...next, probleme: false, alerte_chirurgien: false, acte_annule: false };
  }
  if (next.probleme || next.alerte_chirurgien || next.acte_annule) {
    return { ...next, rien_a_signaler: false };
  }
  return next;
}

export function formatPatientAge(dateNaissance: string | null): number | null {
  if (!dateNaissance) return null;
  const birth = new Date(dateNaissance);
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const monthDelta = now.getMonth() - birth.getMonth();
  if (monthDelta < 0 || (monthDelta === 0 && now.getDate() < birth.getDate())) age -= 1;
  return age;
}
