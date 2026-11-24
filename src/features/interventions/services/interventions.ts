import { lireEtiquette } from '@/features/sterilisation/services/qr';
import { api, usingSpring } from '@/lib/api';
import type { BlocNovaClient } from '@/lib/supabase';
import type { AppRole } from '@/types/domain';
import type { Database, Json } from '@/types/database';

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
  id, numero, date_prevue, heure_debut, heure_fin, statut, urgence, score_asa,
  position_patient, instruments_supplementaires, chirurgien_id,
  instrumentiste_id, panseur_id,
  chirurgien:chirurgien_id(nom, prenom),
  instrumentiste:instrumentiste_id(nom, prenom),
  panseur:panseur_id(nom, prenom),
  patient:patients(id, mrn, nom, prenom, date_naissance, allergies),
  acte:actes(id, code, libelle, specialite, duree_estimee_min),
  salle:salles(id, code, nom, statut, bloc:blocs(code))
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
  const { dateLocale, debut, fin } = bornesDuJour(day);

  if (usingSpring()) {
    // Le service attend une date de calendrier. `toISOString()` donnerait ici la
    // date UTC, c'est-à-dire la veille dès qu'il est minuit passé à l'est de
    // Greenwich : à 00h35 le 9 septembre à Tunis, le bloc demanderait le
    // programme du 8 — vide, sans rien pour l'expliquer.
    return api.get<Intervention[]>(`/api/interventions?date=${dateLocale}`);
  }

  return unwrap(
    await client
      .from('interventions')
      .select(INTERVENTION_SELECT)
      // Ici, à l'inverse, on compare des instants à une colonne `timestamptz`,
      // et `toISOString()` est exactement ce qu'il faut : il exprime minuit
      // *local* dans le fuseau du serveur. Passer la chaîne « 2026-09-09 »
      // paraissait plus cohérent avec la ligne au-dessus, mais PostgreSQL la
      // convertit selon le fuseau de la base — UTC ici, vérifié — soit une heure
      // après minuit à Tunis. La journée affichée glissait alors d'une heure :
      // une intervention de 00h30 disparaissait du programme.
      .gte('date_prevue', debut.toISOString())
      .lt('date_prevue', fin.toISOString())
      .order('date_prevue'),
  ) as unknown as Intervention[];
}

export async function getIntervention(
  client: BlocNovaClient,
  id: string,
): Promise<Intervention> {
  if (usingSpring()) return api.get<Intervention>(`/api/interventions/${id}`);

  return unwrap(
    await client.from('interventions').select(INTERVENTION_SELECT).eq('id', id).single(),
  ) as unknown as Intervention;
}

export async function listInterventionBoites(
  client: BlocNovaClient,
  interventionId: string,
): Promise<InterventionBoite[]> {
  if (usingSpring()) {
    return api.get<InterventionBoite[]>(`/api/interventions/${interventionId}/boites`);
  }

  return unwrap(
    await client
      .from('intervention_boites')
      .select('boite_id, scanne_at, sterilite_confirmee, boite:boites(code, libelle, date_expiration)')
      .eq('intervention_id', interventionId),
  ) as unknown as InterventionBoite[];
}

export interface BoiteDuCas {
  intervention_id: string;
  scanne_at: string;
  boite: { id: string; code: string; libelle: string; statut: string; date_sterilisation: string | null; date_expiration: string | null; qr_hash: string } | null;
}

/** Les boîtes associées à plusieurs interventions d'un coup : la colonne « Boîte » des tableaux de bord. */
export async function listBoitesDesInterventions(client: BlocNovaClient, ids: string[]): Promise<BoiteDuCas[]> {
  if (ids.length === 0 || usingSpring()) return [];
  return unwrap(
    await client
      .from('intervention_boites')
      .select('intervention_id, scanne_at, boite:boites(id, code, libelle, statut, date_sterilisation, date_expiration, qr_hash)')
      .in('intervention_id', ids)
      .order('scanne_at'),
  ) as unknown as BoiteDuCas[];
}

export async function listConsommables(client: BlocNovaClient): Promise<Consommable[]> {
  if (usingSpring()) return api.get<Consommable[]>('/api/consommables');

  return unwrap(
    await client.from('consommables').select('id, code, libelle, type, unite').order('libelle'),
  );
}

export async function listInterventionConsommables(
  client: BlocNovaClient,
  interventionId: string,
): Promise<InterventionConsommable[]> {
  if (usingSpring()) {
    return api.get<InterventionConsommable[]>(
      `/api/interventions/${interventionId}/consommables`);
  }

  return unwrap(
    await client
      .from('intervention_consommables')
      .select(
        'id, consommable_id, quantite_initiale, quantite_restante, quantite_sur_table, quantite_utilisee, consommable:consommables(id, code, libelle, type, unite)',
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
 *
 * Since 1.6.1 a label holds a link (`…/b#<secret>`); older labels hold the
 * secret alone. Both come down to the secret here, the one place every scan
 * passes through; anything else goes as read and the server names it unknown.
 */
export async function scannerBoite(
  client: BlocNovaClient,
  input: { interventionId: string; qrHash: string },
): Promise<{ code: string; libelle: string }> {
  const qrHash = lireEtiquette(input.qrHash) ?? input.qrHash.trim();
  if (usingSpring()) {
    return api.post<{ code: string; libelle: string }>(
      `/api/interventions/${input.interventionId}/scan`, { qrHash });
  }

  return unwrap(
    await client.rpc('scanner_boite_intervention', {
      p_intervention_id: input.interventionId,
      p_qr_hash: qrHash,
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
  if (usingSpring()) {
    return api.post<void>(`/api/interventions/${input.interventionId}/checklist`, {
      phase: input.phase,
      salle_prete: input.flags.salle_prete,
      instrumentiste_prete: input.flags.instrumentiste_prete,
      probleme: input.flags.probleme,
      alerte_chirurgien: input.flags.alerte_chirurgien,
      acte_annule: input.flags.acte_annule,
      rien_a_signaler: input.flags.rien_a_signaler,
      commentaire: input.commentaire ?? null,
    });
  }

  const { error } = await client.rpc('enregistrer_checklist', {
    p_intervention_id: input.interventionId,
    p_phase: input.phase,
    p_salle_prete: input.flags.salle_prete,
    p_instrumentiste_prete: input.flags.instrumentiste_prete,
    p_probleme: input.flags.probleme,
    p_alerte_chirurgien: input.flags.alerte_chirurgien,
    p_acte_annule: input.flags.acte_annule,
    p_rien_a_signaler: input.flags.rien_a_signaler,
    p_commentaire: input.commentaire ?? undefined,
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
  if (usingSpring()) {
    return api.post<void>(
      `/api/interventions/${input.interventionId}/consommables`, input.lignes);
  }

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
  if (usingSpring()) {
    return api.patch<void>(
      `/api/interventions/${input.interventionId}/statut`, { statut: input.statut });
  }

  const patch: Database['public']['Tables']['interventions']['Update'] = { statut: input.statut };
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
  if (usingSpring()) {
    return api.get<ConsommationEvent[]>(`/api/interventions/${interventionId}/consommations`);
  }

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
  if (usingSpring()) {
    const result = await api.post<{ total: number }>(
      `/api/interventions/${input.interventionId}/consommations`,
      { consommableId: input.consommableId, quantite: input.quantite,
        clientEventId: input.clientEventId });
    return result.total;
  }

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
    lignes: { consommable_id: string; quantite_restante: number; quantite_sur_table: number }[];
  },
): Promise<void> {
  if (usingSpring()) {
    return api.post<void>(`/api/interventions/${input.interventionId}/comptage`, input.lignes);
  }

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
  if (usingSpring()) {
    return api.get<CountAssessment[]>(`/api/interventions/${interventionId}/evaluation`);
  }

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
  if (usingSpring()) {
    // ApiError porte le message écrit dans la fonction PL/pgSQL — celui qui
    // nomme le consommable et les deux nombres. C'est ce texte que l'écran de
    // clôture affiche, par les deux chemins.
    await api.post<unknown>(`/api/interventions/${interventionId}/cloture`);
    return;
  }

  const { error } = await client.rpc('close_intervention', {
    p_intervention_id: interventionId,
  });
  if (error) throw new Error(error.message);
}

/**
 * Pourquoi une clôture a été refusée, d'après le message de la base : c'est
 * l'un des chiffres qu'un pilote doit pouvoir montrer (combien d'erreurs ont
 * été arrêtées avant la fermeture).
 */
export function motifDuRefus(message: string): 'comptage' | 'oms' | 'autre' {
  if (/Écart de comptage|Recomptage/i.test(message)) return 'comptage';
  if (/Sign Out/i.test(message)) return 'oms';
  return 'autre';
}

/**
 * Garde la trace d'une clôture refusée. Le refus annule sa propre transaction,
 * il ne laisse donc rien en base : c'est l'écran qui le signale. Un échec ici
 * ne doit rien bloquer, c'est une statistique.
 */
export async function signalerRefusCloture(
  client: BlocNovaClient,
  input: { interventionId: string; message: string },
): Promise<void> {
  if (usingSpring()) return;
  await client.rpc('signaler_refus_cloture', {
    p_intervention_id: input.interventionId,
    p_motif: motifDuRefus(input.message),
  });
}

/** Records what the safety net said and whether the team acted on it. */
export async function journaliserSuggestion(
  client: BlocNovaClient,
  input: {
    interventionId: string;
    module: 'count_safety' | 'scheduling' | 'bloc_memory' | 'instrument_recognition';
    input: unknown;
    output: unknown;
    accepted: boolean | null;
  },
): Promise<void> {
  const { error } = await client.rpc('journaliser_suggestion', {
    p_intervention_id: input.interventionId,
    p_module: input.module,
    p_input: input.input as Json,
    p_output: input.output as Json,
    p_accepted: input.accepted ?? undefined,
  });
  if (error) throw new Error(error.message);
}

/**
 * Les bornes d'une journée de bloc, dans les deux formes dont l'application a besoin.
 *
 * Les deux back-ends n'attendent pas la même chose, et les confondre a déjà
 * produit un défaut dans chaque sens :
 *
 *   • `dateLocale` est la date du calendrier telle que la lit le personnel,
 *     pour le paramètre `?date=` du service Spring ;
 *   • `debut` et `fin` sont les instants de minuit local, à comparer à une
 *     colonne `timestamptz`.
 *
 * Extrait ici pour être vérifiable : la règle est trop facile à retourner.
 */
export function bornesDuJour(day: Date = new Date()): {
  dateLocale: string;
  debut: Date;
  fin: Date;
} {
  const debut = new Date(day);
  debut.setHours(0, 0, 0, 0);
  const fin = new Date(debut);
  fin.setDate(fin.getDate() + 1);

  const dateLocale = [
    debut.getFullYear(),
    String(debut.getMonth() + 1).padStart(2, '0'),
    String(debut.getDate()).padStart(2, '0'),
  ].join('-');

  return { dateLocale, debut, fin };
}

// ---------------------------------------------------------------------------
// Carnet du 19/09 : checklist OMS, poste, remarques.
//
// Le service Spring ne les expose pas encore ; on le dit plutôt que d'échouer
// avec un 404 que personne ne saurait lire.
// ---------------------------------------------------------------------------
const SPRING_ABSENT = "Cette fonction n'est pas encore disponible sur le back-end Spring.";

export type MomentOms = 'sign_in' | 'time_out' | 'sign_out';

export interface ItemOms {
  moment: MomentOms;
  cle: string;
  ordre: number;
  libelle_fr: string;
  libelle_ar: string;
}

export interface ChecklistOms {
  moment: MomentOms;
  items: Record<string, boolean>;
  complete: boolean;
  valide_at: string | null;
}

export async function listItemsOms(client: BlocNovaClient): Promise<ItemOms[]> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  return unwrap(
    await client
      .from('checklist_oms_items')
      .select('moment, cle, ordre, libelle_fr, libelle_ar')
      .order('ordre'),
  ) as ItemOms[];
}

export async function listChecklistOms(
  client: BlocNovaClient,
  interventionId: string,
): Promise<ChecklistOms[]> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  return unwrap(
    await client
      .from('checklist_oms')
      .select('moment, items, complete, valide_at')
      .eq('intervention_id', interventionId),
  ) as ChecklistOms[];
}

/** `complete` est calculé par la base, jamais envoyé : cocher tout est la seule voie. */
export async function enregistrerChecklistOms(
  client: BlocNovaClient,
  input: { interventionId: string; moment: MomentOms; items: Record<string, boolean> },
): Promise<void> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  const { error } = await client.rpc('enregistrer_checklist_oms', {
    p_intervention_id: input.interventionId,
    p_moment: input.moment,
    p_items: input.items,
  });
  if (error) throw new Error(error.message);
}

export async function prendrePoste(
  client: BlocNovaClient,
  input: { interventionId: string; poste: 'instrumentiste' | 'panseur' },
): Promise<void> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  const { error } = await client.rpc('prendre_poste', {
    p_intervention_id: input.interventionId,
    p_poste: input.poste,
  });
  if (error) throw new Error(error.message);
}

export async function envoyerRemarque(
  client: BlocNovaClient,
  input: { interventionId: string; destinataires: AppRole[]; equipes?: string[]; message: string },
): Promise<void> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  const { error } = await client.rpc('envoyer_remarque', {
    p_intervention_id: input.interventionId,
    p_destinataires: input.destinataires,
    p_message: input.message,
    p_equipes: input.equipes && input.equipes.length > 0 ? input.equipes : undefined,
  });
  if (error) throw new Error(error.message);
}

export interface Equipe {
  id: string;
  nom: string;
}

/** Les équipes du bloc (carnet, point 7 : l'équipe A écrit à l'équipe B). */
export async function listEquipes(client: BlocNovaClient): Promise<Equipe[]> {
  if (usingSpring()) return [];
  return unwrap(await client.from('equipes').select('id, nom').order('nom')) as Equipe[];
}

/** Une vigilance calculée par la base à l'instant de la lecture. */
export interface Vigilance {
  genre: 'intervention_proche' | 'plateau_en_sterilisation' | 'salle_non_nettoyee' | 'anomalie_ouverte';
  severite: 'info' | 'warning' | 'critique';
  message: string;
  intervention_id: string | null;
  salle_id: string | null;
  echeance: string | null;
}

export async function listVigilances(client: BlocNovaClient): Promise<Vigilance[]> {
  if (usingSpring()) return [];
  return unwrap(await client.rpc('vigilances')) as Vigilance[];
}

export async function declarerSallePropre(client: BlocNovaClient, salleId: string): Promise<void> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  const { error } = await client.rpc('declarer_salle_propre', { p_salle_id: salleId });
  if (error) throw new Error(error.message);
}

/** Ce que cet acte consomme d'habitude (médiane et 3e quartile des cas clos). */
export interface Habitude {
  consommable_id: string;
  mediane: number;
  q3: number;
  observations: number;
}

export async function listHabitudes(client: BlocNovaClient, acteId: string): Promise<Habitude[]> {
  if (usingSpring()) return [];
  return unwrap(
    await client
      .from('consommation_baseline')
      .select('consommable_id, mediane, q3, observations')
      .eq('acte_id', acteId),
  ) as Habitude[];
}

/** Carnet, point 13 : début ou fin de l'acte, maintenant ou à une heure corrigée. */
export async function enregistrerTempsOperatoire(
  client: BlocNovaClient,
  input: { interventionId: string; moment: 'debut' | 'fin'; heure?: Date | null },
): Promise<void> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  const { error } = await client.rpc('enregistrer_temps_operatoire', {
    p_intervention_id: input.interventionId,
    p_moment: input.moment,
    p_heure: input.heure ? input.heure.toISOString() : undefined,
  });
  if (error) throw new Error(error.message);
}

export type CategorieAnomalie = 'materiel' | 'sterilite' | 'patient' | 'comptage' | 'autre';

export interface Anomalie {
  id: string;
  categorie: CategorieAnomalie;
  description: string;
  declaree_at: string;
  resolution: string | null;
  resolue_at: string | null;
}

export async function listAnomalies(client: BlocNovaClient, interventionId: string): Promise<Anomalie[]> {
  if (usingSpring()) return [];
  return unwrap(
    await client
      .from('anomalies')
      .select('id, categorie, description, declaree_at, resolution, resolue_at')
      .eq('intervention_id', interventionId)
      .order('declaree_at', { ascending: false }),
  ) as Anomalie[];
}

export async function declarerAnomalie(
  client: BlocNovaClient,
  input: { interventionId: string; categorie: CategorieAnomalie; description: string },
): Promise<void> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  const { error } = await client.rpc('declarer_anomalie', {
    p_intervention_id: input.interventionId,
    p_categorie: input.categorie,
    p_description: input.description,
  });
  if (error) throw new Error(error.message);
}

export async function resoudreAnomalie(
  client: BlocNovaClient,
  input: { anomalieId: string; resolution: string },
): Promise<void> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  const { error } = await client.rpc('resoudre_anomalie', {
    p_anomalie_id: input.anomalieId,
    p_resolution: input.resolution,
  });
  if (error) throw new Error(error.message);
}

/** Carnet, point 12. RLS décide de ce que chacun trouve. */
export interface ResultatRecherche {
  genre: 'intervention' | 'patient' | 'boite' | 'instrument' | 'salle' | 'personnel' | 'equipe';
  id: string;
  titre: string;
  detail: string | null;
  lien: string | null;
}

export async function rechercher(client: BlocNovaClient, q: string): Promise<ResultatRecherche[]> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  return unwrap(await client.rpc('rechercher', { p_q: q })) as ResultatRecherche[];
}

/** Carnet, points 8 et 11 : la mémoire du bloc pour cet acte. */
export interface Recommandations {
  cas: number;
  suffisant: boolean;
  duree_mediane_min: number | null;
  derniere: string | null;
  consommables: { libelle: string; mediane: number; q3: number }[];
  plateaux: { type: string; part: number }[];
  instruments: { libelle: string; quantite: number }[];
  incidents_pct: number | null;
}

export async function recommandations(client: BlocNovaClient, interventionId: string): Promise<Recommandations> {
  if (usingSpring()) throw new Error(SPRING_ABSENT);
  return unwrap(
    await client.rpc('recommandations_intervention', { p_intervention_id: interventionId }),
  ) as unknown as Recommandations;
}
