import { usingSpring } from '@/lib/api';
import type { BlocNovaClient } from '@/lib/supabase';

/**
 * Composer le programme opératoire.
 *
 * C'était la seule étape du circuit qui n'existait nulle part : les six cas
 * venaient du seed, et le chef de service — qui compose le programme du
 * lendemain dans la vraie vie — n'avait aucun écran pour le faire.
 *
 * Tout passe par `planifier_intervention()`, qui porte les règles : le rôle
 * autorisé, la salle libre sur le créneau, et la cohérence de l'équipe
 * désignée. Rien n'est vérifié ici en double — un contrôle recopié dans le
 * client dérive, et celui de la base est le seul que deux postes simultanés
 * respectent tous les deux.
 *
 * Le chemin Spring n'expose pas encore ces opérations. Plutôt que d'échouer avec
 * un message obscur, on le dit franchement : une divergence entre les deux
 * back-ends doit être visible, pas découverte.
 */
const SPRING_ABSENT = "La programmation n'est pas encore disponible sur le back-end Spring.";

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('Réponse vide du serveur.');
  return result.data;
}

export interface OptionPatient {
  id: string;
  mrn: string;
  nom: string;
  prenom: string;
}

export interface OptionActe {
  id: string;
  code: string;
  libelle: string;
  duree_estimee_min: number | null;
}

export interface OptionSalle {
  id: string;
  code: string;
  nom: string | null;
  bloc?: { code: string } | null;
}

export interface MembreEquipe {
  id: string;
  matricule: string;
  nom: string;
  prenom: string;
  role: 'chirurgien' | 'instrumentiste' | 'panseur';
}

export async function listPatients(client: BlocNovaClient): Promise<OptionPatient[]> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  return unwrap(
    await client.from('patients').select('id, mrn, nom, prenom').order('nom').limit(500),
  ) as unknown as OptionPatient[];
}

export async function listActes(client: BlocNovaClient): Promise<OptionActe[]> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  return unwrap(
    await client.from('actes').select('id, code, libelle, duree_estimee_min').order('libelle'),
  ) as unknown as OptionActe[];
}

export async function listSalles(client: BlocNovaClient): Promise<OptionSalle[]> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  return unwrap(
    await client.from('salles').select('id, code, nom, bloc:blocs(code)').order('code'),
  ) as unknown as OptionSalle[];
}

export async function listEquipe(client: BlocNovaClient): Promise<MembreEquipe[]> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  return unwrap(await client.rpc('equipe_disponible')) as unknown as MembreEquipe[];
}

export interface NouvelleIntervention {
  patientId: string;
  acteId: string;
  salleId: string;
  /** Instant local choisi par le planificateur, converti ici en ISO. */
  datePrevue: Date;
  chirurgienId?: string | null;
  instrumentisteId?: string | null;
  panseurId?: string | null;
  urgence?: boolean;
  scoreAsa?: number | null;
  dureePrevueMin?: number | null;
}

export async function planifierIntervention(
  client: BlocNovaClient,
  input: NouvelleIntervention,
): Promise<{ id: string }> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  return unwrap(
    await client.rpc('planifier_intervention', {
      p_patient_id: input.patientId,
      p_acte_id: input.acteId,
      p_salle_id: input.salleId,
      // `toISOString()` est correct ici : on transmet un instant, pas une date de
      // calendrier. C'est la distinction qui avait déjà été manquée une fois dans
      // les deux sens — voir `bornesDuJour`.
      p_date_prevue: input.datePrevue.toISOString(),
      p_chirurgien_id: input.chirurgienId ?? undefined,
      p_instrumentiste_id: input.instrumentisteId ?? undefined,
      p_panseur_id: input.panseurId ?? undefined,
      p_urgence: input.urgence ?? false,
      p_score_asa: input.scoreAsa ?? undefined,
      p_duree_prevue_min: input.dureePrevueMin ?? undefined,
    }),
  ) as unknown as { id: string };
}
