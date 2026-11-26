import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/AuthProvider';
import { interventionKeys } from '@/features/interventions/hooks/useInterventions';

import * as api from '../services/planning';

/**
 * Les listes qui remplissent le formulaire de programmation, et l'envoi.
 *
 * Les catalogues — patients, actes, salles, équipe — changent rarement au cours
 * d'une journée, d'où le `staleTime` généreux : rouvrir l'écran dix fois pour
 * programmer dix interventions ne doit pas relire dix fois la même liste.
 */
const planningKeys = {
  all: ['planning'] as const,
  patients: () => [...planningKeys.all, 'patients'] as const,
  actes: () => [...planningKeys.all, 'actes'] as const,
  salles: () => [...planningKeys.all, 'salles'] as const,
  equipe: () => [...planningKeys.all, 'equipe'] as const,
};

const CATALOGUE = 30 * 60 * 1000;

export function usePatients() {
  const { client } = useAuth();
  return useQuery({
    queryKey: planningKeys.patients(),
    queryFn: () => api.listPatients(client!),
    enabled: !!client,
    staleTime: CATALOGUE,
  });
}

export function useActes() {
  const { client } = useAuth();
  return useQuery({
    queryKey: planningKeys.actes(),
    queryFn: () => api.listActes(client!),
    enabled: !!client,
    staleTime: CATALOGUE,
  });
}

export function useSalles() {
  const { client } = useAuth();
  return useQuery({
    queryKey: planningKeys.salles(),
    queryFn: () => api.listSalles(client!),
    enabled: !!client,
    staleTime: CATALOGUE,
  });
}

export function useEquipe() {
  const { client } = useAuth();
  return useQuery({
    queryKey: planningKeys.equipe(),
    queryFn: () => api.listEquipe(client!),
    enabled: !!client,
    staleTime: CATALOGUE,
  });
}

export function usePlanifierIntervention() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: (input: api.NouvelleIntervention) => api.planifierIntervention(client!, input),
    // Une intervention programmée pour aujourd'hui doit apparaître tout de suite
    // dans le programme du jour — sinon le planificateur reprogramme, croyant
    // que rien n'a été enregistré.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: interventionKeys.all });
    },
  });
}
