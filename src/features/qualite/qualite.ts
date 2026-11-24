import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/AuthProvider';
import type { EtapeRetraitement } from '@/features/sterilisation/types';
import type { BlocNovaClient } from '@/lib/supabase';

/*
 * Priorité 1 des Recommandations (1.8) : retraitement, blocage, comptage des
 * instruments, indicateur biologique, non-conformités, préparation du jour.
 * Chaque geste passe par une fonction de la base, qui refuse et dit pourquoi.
 *
 * ponytail: `src/types/database.ts` ne connaît pas encore ces tables (pas de
 * CLI Supabase sur ce PC) ; un client non typé le temps de régénérer les types.
 */
type Reponse<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
interface ClientLibre {
  rpc<T>(nom: string, args?: Record<string, unknown>): Reponse<T>;
  from(table: string): {
    select(colonnes: string): {
      eq(colonne: string, valeur: unknown): { order(colonne: string, o?: { ascending: boolean }): Reponse<unknown[]> };
      order(colonne: string, o?: { ascending: boolean }): { limit(n: number): Reponse<unknown[]> };
    };
  };
}
const libre = (client: BlocNovaClient) => client as unknown as ClientLibre;

async function appel<T>(client: BlocNovaClient, nom: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await libre(client).rpc<T>(nom, args);
  if (error) throw new Error(error.message);
  return data as T;
}

function useGeste<A>(executer: (client: BlocNovaClient, a: A) => Promise<unknown>) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: A) => executer(client!, a),
    // Un geste change la boîte, le cycle ou l'intervention : tout ce qui les montre se relit.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sterilisation'] });
      void qc.invalidateQueries({ queryKey: ['qualite'] });
      void qc.invalidateQueries({ queryKey: ['interventions'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

// --- Retraitement et blocage ---------------------------------------------------

export interface PassageRetraitement {
  id: string;
  etape: EtapeRetraitement;
  conforme: boolean;
  commentaire: string | null;
  fait_le: string;
  auteur: { nom: string; prenom: string } | null;
}

export function useRetraitements(boiteId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'retraitements', boiteId ?? ''],
    queryFn: async () => {
      const { data, error } = await libre(client!)
        .from('boite_retraitements')
        .select('id, etape, conforme, commentaire, fait_le, auteur:profiles!boite_retraitements_fait_par_fkey(nom, prenom)')
        .eq('boite_id', boiteId!)
        .order('fait_le', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as PassageRetraitement[];
    },
    enabled: !!client && !!boiteId,
  });
}

export const useEtapeRetraitement = () =>
  useGeste((c, a: { boiteId: string; etape: EtapeRetraitement; conforme: boolean; commentaire?: string }) =>
    appel(c, 'etape_retraitement', {
      p_boite_id: a.boiteId,
      p_etape: a.etape,
      p_conforme: a.conforme,
      p_commentaire: a.commentaire || null,
    }),
  );

export const useBloquerBoite = () =>
  useGeste((c, a: { boiteId: string; motif: string }) => appel(c, 'bloquer_boite', { p_boite_id: a.boiteId, p_motif: a.motif }));

export const useRemettreEnService = () =>
  useGeste((c, a: { boiteId: string; commentaire: string }) =>
    appel(c, 'remettre_en_service', { p_boite_id: a.boiteId, p_commentaire: a.commentaire }),
  );

// --- Indicateur biologique ----------------------------------------------------

export const useCloturerAttenteBi = () =>
  useGeste((c, a: { cycleId: string; physico: boolean }) =>
    appel(c, 'cloturer_cycle_attente_bi', { p_cycle_id: a.cycleId, p_physico: a.physico }),
  );

export const useLireIndicateur = () =>
  useGeste((c, a: { cycleId: string; conforme: boolean; commentaire?: string }) =>
    appel(c, 'lire_indicateur_biologique', { p_cycle_id: a.cycleId, p_conforme: a.conforme, p_commentaire: a.commentaire || null }),
  );

// --- Comptage des instruments ------------------------------------------------------

export type MomentComptage = 'initial' | 'intermediaire' | 'final';

export interface LigneComptee {
  boite_id: string;
  moment: MomentComptage;
  instrument_id: string;
  attendu: number;
  compte: number;
  compte_at: string;
}

export function useComptagesInstruments(interventionId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'comptages', interventionId ?? ''],
    queryFn: async () => {
      const { data, error } = await libre(client!)
        .from('comptages_instruments')
        .select('boite_id, moment, instrument_id, attendu, compte, compte_at')
        .eq('intervention_id', interventionId!)
        .order('compte_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as LigneComptee[];
    },
    enabled: !!client && !!interventionId,
  });
}

/** Renvoie le nombre de lignes en écart ; au comptage final, un écart ouvre une non-conformité. */
export const useCompterBoite = () =>
  useGeste((c, a: { interventionId: string; boiteId: string; moment: MomentComptage; lignes: { instrument_id: string; compte: number }[] }) =>
    appel<number>(c, 'compter_boite', {
      p_intervention_id: a.interventionId,
      p_boite_id: a.boiteId,
      p_moment: a.moment,
      p_lignes: a.lignes,
    }),
  );

// --- Non-conformités ------------------------------------------------------------

export interface NonConformite {
  id: string;
  categorie: 'materiel' | 'sterilite' | 'patient' | 'comptage' | 'autre';
  description: string;
  gravite: 'info' | 'warning' | 'critique';
  declaree_at: string;
  echeance: string | null;
  resolue_at: string | null;
  action_corrective: string | null;
  resolution: string | null;
  intervention_id: string | null;
  assigne_a: string | null;
  boite: { id: string; code: string } | null;
  auteur: { nom: string; prenom: string } | null;
  assigne: { nom: string; prenom: string } | null;
}

export function useNonConformites() {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'non-conformites'],
    queryFn: async () => {
      const { data, error } = await libre(client!)
        .from('anomalies')
        .select(
          'id, categorie, description, gravite, declaree_at, echeance, resolue_at, action_corrective, resolution, ' +
            'intervention_id, assigne_a, boite:boites(id, code), ' +
            'auteur:profiles!anomalies_declaree_par_fkey(nom, prenom), assigne:profiles!anomalies_assigne_a_fkey(nom, prenom)',
        )
        .order('declaree_at', { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return (data ?? []) as NonConformite[];
    },
    enabled: !!client,
    refetchInterval: 60_000,
  });
}

export const useAssignerAnomalie = () =>
  useGeste((c, a: { id: string; assigneA: string; echeance: string | null }) =>
    appel(c, 'assigner_anomalie', { p_anomalie_id: a.id, p_assigne_a: a.assigneA, p_echeance: a.echeance }),
  );

export const useCloturerAnomalie = () =>
  useGeste((c, a: { id: string; action: string }) => appel(c, 'cloturer_anomalie', { p_anomalie_id: a.id, p_action_corrective: a.action }));

// --- Préparation du jour -------------------------------------------------------

export interface BesoinDuJour {
  intervention_id: string;
  numero: number;
  debut: string;
  salle: string | null;
  acte: string;
  type_boite: string;
  quantite: number;
  associees: number;
  disponibles: number;
}

/** Jour au format AAAA-MM-JJ, heure de Tunis. */
export function usePreparationJour(jour: string) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'preparation', jour],
    queryFn: () => appel<BesoinDuJour[]>(client!, 'preparation_jour', { p_jour: jour }),
    enabled: !!client,
    refetchInterval: 60_000,
  });
}

export { etatBesoin } from './besoins';

// --- Nettoyage des salles, emplacement des boîtes, journal (1.9) -------------

export const ITEMS_NETTOYAGE = ['dechets', 'surfaces', 'sol', 'equipements', 'linge'] as const;

export const useValiderNettoyage = () =>
  useGeste((c, a: { salleId: string; items: Record<(typeof ITEMS_NETTOYAGE)[number], boolean> }) =>
    appel(c, 'valider_nettoyage', { p_salle_id: a.salleId, p_items: a.items }),
  );

export const useRangerBoite = () =>
  useGeste((c, a: { boiteId: string; emplacement: string }) =>
    appel(c, 'ranger_boite', { p_boite_id: a.boiteId, p_emplacement: a.emplacement }),
  );

export interface Mouvement {
  id: string;
  emplacement: string;
  fait_le: string;
  auteur: { nom: string; prenom: string } | null;
}

export function useMouvements(boiteId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'mouvements', boiteId ?? ''],
    queryFn: async () => {
      const { data, error } = await libre(client!)
        .from('boite_mouvements')
        .select('id, emplacement, fait_le, auteur:profiles!boite_mouvements_fait_par_fkey(nom, prenom)')
        .eq('boite_id', boiteId!)
        .order('fait_le', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as Mouvement[];
    },
    enabled: !!client && !!boiteId,
  });
}

export interface LigneJournal {
  id: string;
  action: string;
  table_name: string;
  record_id: string | null;
  created_at: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  actor_id: string | null;
}

/** Le journal d'audit (lecture réservée au chef de service par la base). */
export function useJournal() {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'journal'],
    queryFn: async () => {
      const { data, error } = await libre(client!)
        .from('audit_logs')
        // Pas de clé étrangère vers profiles : le nom se retrouve dans la liste du personnel.
        .select('id, action, table_name, record_id, created_at, old_data, new_data, actor_id')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return (data ?? []) as LigneJournal[];
    },
    enabled: !!client,
  });
}
