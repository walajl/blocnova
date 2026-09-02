import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/AuthProvider';

import * as api from '../services/interventions';
import type { ChecklistFlags } from '../types';

export const interventionKeys = {
  all: ['interventions'] as const,
  jour: (iso: string) => [...interventionKeys.all, 'jour', iso] as const,
  detail: (id: string) => [...interventionKeys.all, 'detail', id] as const,
  boites: (id: string) => [...interventionKeys.all, 'boites', id] as const,
  consommables: (id: string) => [...interventionKeys.all, 'consommables', id] as const,
  catalogue: () => [...interventionKeys.all, 'catalogue'] as const,
};

/** Day key without the time, so the cache is stable across a shift. */
function dayKey(day: Date): string {
  return day.toISOString().slice(0, 10);
}

export function useInterventionsDuJour(day: Date = new Date()) {
  const { client } = useAuth();
  return useQuery({
    queryKey: interventionKeys.jour(dayKey(day)),
    queryFn: () => api.listInterventionsDuJour(client!, day),
    enabled: !!client,
  });
}

export function useIntervention(id: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: interventionKeys.detail(id ?? ''),
    queryFn: () => api.getIntervention(client!, id!),
    enabled: !!client && !!id,
  });
}

export function useInterventionBoites(id: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: interventionKeys.boites(id ?? ''),
    queryFn: () => api.listInterventionBoites(client!, id!),
    enabled: !!client && !!id,
  });
}

export function useInterventionConsommables(id: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: interventionKeys.consommables(id ?? ''),
    queryFn: () => api.listInterventionConsommables(client!, id!),
    enabled: !!client && !!id,
  });
}

export function useConsommablesCatalogue() {
  const { client } = useAuth();
  return useQuery({
    queryKey: interventionKeys.catalogue(),
    queryFn: () => api.listConsommables(client!),
    enabled: !!client,
    staleTime: 30 * 60 * 1000,
  });
}

export function useScannerBoite(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (qrHash: string) => api.scannerBoite(client!, { interventionId, qrHash }),
    // A scan changes the tray's status too, so the sterilisation list is stale.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: interventionKeys.boites(interventionId) });
      void qc.invalidateQueries({ queryKey: ['sterilisation'] });
    },
  });
}

export function useEnregistrerChecklist(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      phase: 'avant_sterilisation' | 'avant_intervention' | 'apres_intervention';
      flags: ChecklistFlags;
      commentaire?: string | null;
    }) => api.enregistrerChecklist(client!, { interventionId, ...input }),
    // The checklist can cancel the intervention or raise an alert, so the
    // intervention itself and the day's list may both have changed.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: interventionKeys.detail(interventionId) });
      void qc.invalidateQueries({ queryKey: interventionKeys.all });
    },
  });
}

export function useDeclarerConsommables(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (lignes: { consommable_id: string; quantite_initiale: number }[]) =>
      api.declarerConsommables(client!, { interventionId, lignes }),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: interventionKeys.consommables(interventionId) }),
  });
}

export function useSetInterventionStatut(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (statut: 'patient_pret' | 'en_cours') =>
      api.setInterventionStatut(client!, { interventionId, statut }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: interventionKeys.detail(interventionId) });
      void qc.invalidateQueries({ queryKey: interventionKeys.all });
    },
  });
}

export const countKeys = {
  consommations: (id: string) => [...interventionKeys.all, 'consommations', id] as const,
  evaluation: (id: string) => [...interventionKeys.all, 'evaluation', id] as const,
};

export function useConsommations(id: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: countKeys.consommations(id ?? ''),
    queryFn: () => api.listConsommations(client!, id!),
    enabled: !!client && !!id,
  });
}

/**
 * Log one unit of consumption.
 *
 * Optimistic, because the panseur taps this repeatedly while the operation is
 * running and a spinner between taps would make counting slower than paper.
 * The idempotency key is minted here and reused by any retry, so an optimistic
 * entry that turns out to have already landed resolves to the same row rather
 * than a duplicate.
 */
export function useEnregistrerConsommation(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (input: { consommableId: string; quantite: number; clientEventId: string }) =>
      api.enregistrerConsommation(client!, { interventionId, ...input }),

    onMutate: async (input) => {
      const key = countKeys.consommations(interventionId);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<api.ConsommationEvent[]>(key);

      qc.setQueryData<api.ConsommationEvent[]>(key, (old = []) => [
        {
          id: input.clientEventId,
          consommable_id: input.consommableId,
          quantite: input.quantite,
          enregistre_at: new Date().toISOString(),
        },
        ...old,
      ]);
      return { previous };
    },

    // Roll back rather than leaving a count on screen that never reached the
    // server. Believing a compress was logged when it was not is the failure
    // this whole module exists to prevent.
    onError: (_e, _input, context) => {
      if (context?.previous) {
        qc.setQueryData(countKeys.consommations(interventionId), context.previous);
      }
    },

    onSettled: () => {
      void qc.invalidateQueries({ queryKey: countKeys.consommations(interventionId) });
    },
  });
}

export function useComptageFinal(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (lignes: { consommable_id: string; quantite_restante: number }[]) =>
      api.enregistrerComptageFinal(client!, { interventionId, lignes }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: interventionKeys.consommables(interventionId) });
      void qc.invalidateQueries({ queryKey: countKeys.evaluation(interventionId) });
    },
  });
}

/** The safety net's assessment. Advisory: it never gates the close button. */
export function useEvaluerComptage(id: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: countKeys.evaluation(id ?? ''),
    queryFn: () => api.evaluerComptage(client!, id!),
    enabled: !!client && !!id,
  });
}

export function useCloseIntervention(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.closeIntervention(client!, interventionId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: interventionKeys.detail(interventionId) });
      void qc.invalidateQueries({ queryKey: interventionKeys.all });
    },
  });
}

export function useJournaliserSuggestion(interventionId: string) {
  const { client } = useAuth();
  return useMutation({
    mutationFn: (input: {
      module: 'count_safety' | 'scheduling';
      input: unknown;
      output: unknown;
      accepted: boolean | null;
    }) => api.journaliserSuggestion(client!, { interventionId, ...input }),
  });
}
