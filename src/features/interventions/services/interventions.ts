import type { BlocNovaClient } from '@/lib/supabase';

import type {
  ChecklistFlags,
  Consommable,
  Intervention,
  InterventionBoite,
  InterventionConsommable,
} from '../types';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('Réponse vide du serveur.');
  return result.data;
}

const INTERVENTION_SELECT = `
  id, date_prevue, heure_debut, heure_fin, statut, urgence, score_asa,
  position_patient, instruments_supplementaires, chirurgien_id,
  patient:patients(id, mrn, nom, prenom, date_naissance, allergies),
  acte:actes(id, code, libelle, duree_estimee_min),
  salle:salles(id, code)
`;

/**
 * The operating list for a given day.
 *
 * Historical synthetic rows are excluded: staff opening the app need today's
 * work, and 2000 seeded past cases would bury it.
 */
export async function listInterventionsDuJour(
  client: BlocNovaClient,
  day: Date = new Date(),
): Promise<Intervention[]> {
  const start = new Date(day);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  return unwrap(
    await client
      .from('interventions')
      .select(INTERVENTION_SELECT)
      .gte('date_prevue', start.toISOString())
      .lt('date_prevue', end.toISOString())
      .order('date_prevue'),
  ) as unknown as Intervention[];
}

export async function getIntervention(
  client: BlocNovaClient,
  id: string,
): Promise<Intervention> {
  return unwrap(
    await client.from('interventions').select(INTERVENTION_SELECT).eq('id', id).single(),
  ) as unknown as Intervention;
}

export async function listInterventionBoites(
  client: BlocNovaClient,
  interventionId: string,
): Promise<InterventionBoite[]> {
  return unwrap(
    await client
      .from('intervention_boites')
      .select('boite_id, scanne_at, sterilite_confirmee, boite:boites(code, libelle, date_expiration)')
      .eq('intervention_id', interventionId),
  ) as unknown as InterventionBoite[];
}

export async function listConsommables(client: BlocNovaClient): Promise<Consommable[]> {
  return unwrap(
    await client.from('consommables').select('id, code, libelle, type, unite').order('libelle'),
  );
}

export async function listInterventionConsommables(
  client: BlocNovaClient,
  interventionId: string,
): Promise<InterventionConsommable[]> {
  return unwrap(
    await client
      .from('intervention_consommables')
      .select(
        'id, consommable_id, quantite_initiale, quantite_restante, quantite_utilisee, consommable:consommables(id, code, libelle, type, unite)',
      )
      .eq('intervention_id', interventionId),
  ) as unknown as InterventionConsommable[];
}

/**
 * Scan a tray into an intervention.
 *
 * Takes the raw QR payload, never a tray code. The server refuses anything not
 * provably sterile, so a rejection here is a real clinical finding — surface
 * its message rather than a generic failure.
 */
export async function scannerBoite(
  client: BlocNovaClient,
  input: { interventionId: string; qrHash: string },
): Promise<{ code: string; libelle: string }> {
  return unwrap(
    await client.rpc('scanner_boite_intervention', {
      p_intervention_id: input.interventionId,
      p_qr_hash: input.qrHash,
    }),
  );
}

export async function enregistrerChecklist(
  client: BlocNovaClient,
  input: {
    interventionId: string;
    phase: 'avant_sterilisation' | 'avant_intervention' | 'apres_intervention';
    flags: ChecklistFlags;
    commentaire?: string | null;
  },
): Promise<void> {
  const { error } = await client.rpc('enregistrer_checklist', {
    p_intervention_id: input.interventionId,
    p_phase: input.phase,
    p_salle_prete: input.flags.salle_prete,
    p_instrumentiste_prete: input.flags.instrumentiste_prete,
    p_probleme: input.flags.probleme,
    p_alerte_chirurgien: input.flags.alerte_chirurgien,
    p_acte_annule: input.flags.acte_annule,
    p_rien_a_signaler: input.flags.rien_a_signaler,
    p_commentaire: input.commentaire ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function declarerConsommables(
  client: BlocNovaClient,
  input: {
    interventionId: string;
    lignes: { consommable_id: string; quantite_initiale: number }[];
  },
): Promise<void> {
  const { error } = await client.rpc('declarer_consommables', {
    p_intervention_id: input.interventionId,
    p_lignes: input.lignes,
  });
  if (error) throw new Error(error.message);
}

/** Move an intervention along its status path. */
export async function setInterventionStatut(
  client: BlocNovaClient,
  input: { interventionId: string; statut: 'patient_pret' | 'en_cours' },
): Promise<void> {
  const patch: Record<string, unknown> = { statut: input.statut };
  // Starting the operation stamps the clock the duration model later learns from.
  if (input.statut === 'en_cours') patch.heure_debut = new Date().toISOString();

  const { error } = await client
    .from('interventions')
    .update(patch)
    .eq('id', input.interventionId);
  if (error) throw new Error(error.message);
}

/** One logged consumption event during the operation. */
export interface ConsommationEvent {
  id: string;
  consommable_id: string;
  quantite: number;
  enregistre_at: string;
}

export async function listConsommations(
  client: BlocNovaClient,
  interventionId: string,
): Promise<ConsommationEvent[]> {
  return unwrap(
    await client
      .from('intervention_consommations')
      .select('id, consommable_id, quantite, enregistre_at')
      .eq('intervention_id', interventionId)
      .order('enregistre_at', { ascending: false }),
  );
}

/**
 * Log one unit of consumption.
 *
 * The caller supplies the idempotency key so a retry after an uncertain
 * network failure resolves to the same row rather than a second one.
 */
export async function enregistrerConsommation(
  client: BlocNovaClient,
  input: {
    interventionId: string;
    consommableId: string;
    quantite: number;
    clientEventId: string;
  },
): Promise<number> {
  return unwrap(
    await client.rpc('enregistrer_consommation', {
      p_intervention_id: input.interventionId,
      p_consommable_id: input.consommableId,
      p_quantite: input.quantite,
      p_client_event_id: input.clientEventId,
    }),
  );
}

export async function enregistrerComptageFinal(
  client: BlocNovaClient,
  input: {
    interventionId: string;
    lignes: { consommable_id: string; quantite_restante: number }[];
  },
): Promise<void> {
  const { error } = await client.rpc('enregistrer_comptage_final', {
    p_intervention_id: input.interventionId,
    p_lignes: input.lignes,
  });
  if (error) throw new Error(error.message);
}

/** One consumable assessed against what this procedure normally takes. */
export interface CountAssessment {
  consommable_id: string;
  libelle: string;
  utilise: number;
  mediane: number | null;
  borne_haute: number | null;
  observations: number | null;
  anormal: boolean | null;
}

export async function evaluerComptage(
  client: BlocNovaClient,
  interventionId: string,
): Promise<CountAssessment[]> {
  return unwrap(await client.rpc('evaluer_comptage', { p_intervention_id: interventionId }));
}

/**
 * Close the intervention.
 *
 * Raises unless every count is recorded, the declared usage matches the logged
 * usage for every consumable, and a closing checklist exists. The message it
 * raises names the discrepancy, so surface it rather than a generic failure.
 */
export async function closeIntervention(
  client: BlocNovaClient,
  interventionId: string,
): Promise<void> {
  const { error } = await client.rpc('close_intervention', {
    p_intervention_id: interventionId,
  });
  if (error) throw new Error(error.message);
}

/** Records what the safety net said and whether the team acted on it. */
export async function journaliserSuggestion(
  client: BlocNovaClient,
  input: {
    interventionId: string;
    module: 'count_safety' | 'scheduling';
    input: unknown;
    output: unknown;
    accepted: boolean | null;
  },
): Promise<void> {
  const { error } = await client.rpc('journaliser_suggestion', {
    p_intervention_id: input.interventionId,
    p_module: input.module,
    p_input: input.input,
    p_output: input.output,
    p_accepted: input.accepted,
  });
  if (error) throw new Error(error.message);
}
