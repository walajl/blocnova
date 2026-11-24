import { useQuery } from '@tanstack/react-query';

import { api, usingSpring } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthProvider';
import { listBoitesDesInterventions, type BoiteDuCas } from '@/features/interventions/services/interventions';

export interface Telemetry {
  interventions_jour: number;
  interventions_en_cours: number;
  interventions_terminees: number;
  interventions_annulees: number;
  salles_occupees: number;
  salles_total: number;
  cycles_en_cours: number;
  boites_steriles: number;
  boites_perimees: number;
  boites_en_sterilisation: number;
  boites_utilisees: number;
  alertes_ouvertes: number;
  signal_probleme: number;
  signal_alerte_chirurgien: number;
  signal_acte_annule: number;
}

export interface FailedCycle {
  cycle_id: string;
  autoclave: string;
  debut: string;
  physico: boolean | null;
  biologique: boolean | null;
  boites: number;
  cas_exposes: number;
}

export interface ExposedPatient {
  patient_id: string;
  mrn: string;
  nom: string;
  prenom: string;
  intervention_id: string;
  date_intervention: string;
  boite_code: string;
}

/** Activity series plus the duration model's measured error. */
export interface Statistiques {
  activite: { jour: string; cas: number; terminees: number }[];
  prediction_ecart_min: number | null;
  prediction_n: number | null;
  duree_mediane_min: number | null;
  taux_occupation: number | null;
}

export function useStatistiques(jours = 14) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['dashboard', 'statistiques', jours],
    queryFn: async (): Promise<Statistiques> => {
      if (usingSpring()) return api.get<Statistiques>(`/api/dashboard/statistiques?jours=${jours}`);
      const { data, error } = await client!.rpc('statistiques_bloc', { p_jours: jours });
      if (error) throw new Error(error.message);
      return (Array.isArray(data) ? data[0] : data) as Statistiques;
    },
    enabled: !!client,
    // History moves once a day; refetching it on every focus is pure noise.
    staleTime: 10 * 60 * 1000,
  });
}

export function useTelemetry() {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['dashboard', 'telemetry'],
    queryFn: async (): Promise<Telemetry> => {
      if (usingSpring()) return api.get<Telemetry>('/api/dashboard/telemetrie');
      const { data, error } = await client!.rpc('tableau_de_bord');
      if (error) throw new Error(error.message);
      // The function returns a single row; postgrest wraps it in an array.
      return (Array.isArray(data) ? data[0] : data) as Telemetry;
    },
    enabled: !!client,
    refetchInterval: 30_000,
  });
}

export function useFailedCycles() {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['dashboard', 'failed-cycles'],
    queryFn: async (): Promise<FailedCycle[]> => {
      if (usingSpring()) return api.get<FailedCycle[]>('/api/rappel/cycles');
      const { data, error } = await client!.rpc('cycles_non_conformes');
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    enabled: !!client,
  });
}

/** Patients exposed to a given load. Only fetched when a cycle is selected. */
export function useExposedPatients(cycleId: string | null) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['dashboard', 'exposed', cycleId],
    queryFn: async (): Promise<ExposedPatient[]> => {
      if (usingSpring()) return api.get<ExposedPatient[]>(`/api/rappel/cycles/${cycleId}/patients`);
      const { data, error } = await client!.rpc('patients_exposes_au_cycle', {
        p_cycle_id: cycleId!, // the query only runs with a cycle
      });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    enabled: !!client && !!cycleId,
  });
}

/** Les boîtes associées aux interventions affichées, par intervention. */
export function useBoitesDesInterventions(ids: string[]) {
  const { client } = useAuth();
  const cle = [...ids].sort().join(',');
  return useQuery({
    queryKey: ['dashboard', 'boites-des-cas', cle],
    queryFn: async () => {
      const lignes = await listBoitesDesInterventions(client!, ids);
      const parCas = new Map<string, BoiteDuCas['boite'][]>();
      for (const l of lignes) parCas.set(l.intervention_id, [...(parCas.get(l.intervention_id) ?? []), l.boite]);
      return parCas;
    },
    enabled: !!client && ids.length > 0,
    refetchInterval: 60_000,
  });
}

export interface Activite {
  quand: string;
  genre: 'debut_cycle' | 'fin_cycle' | 'echec_cycle' | 'scan' | `verification_${string}`;
  autoclave: string | null;
  boite_code: string | null;
  cycle_numero: number | null;
}

/** « Dernières activités » : cycles, contrôles et associations récents (RLS appliquée). */
export function useActiviteRecente(limite = 6) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['dashboard', 'activite', limite],
    queryFn: async (): Promise<Activite[]> => {
      if (usingSpring()) return [];
      const { data, error } = await client!.rpc('activite_recente', { p_limite: limite });
      if (error) throw new Error(error.message);
      return (data ?? []) as Activite[];
    },
    enabled: !!client,
    refetchInterval: 60_000,
  });
}
