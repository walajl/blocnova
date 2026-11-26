import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/AuthProvider';
import type { AppRole } from '@/types/domain';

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
  return api.bornesDuJour(day).dateLocale;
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
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: (qrHash: string) => api.scannerBoite(client!, { interventionId, qrHash }),
    // A scan changes the tray's status too, so the sterilisation list is stale.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: interventionKeys.boites(interventionId) });
      void qc.invalidateQueries({ queryKey: ['sterilisation'] });
    },
  });
}

/** The same scan from a tray's record, where the case is chosen after the label is read. */
export function useAssocierBoite() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: (input: { interventionId: string; qrHash: string }) => api.scannerBoite(client!, input),
    onSuccess: (_boite, input) => {
      void qc.invalidateQueries({ queryKey: interventionKeys.boites(input.interventionId) });
      void qc.invalidateQueries({ queryKey: ['sterilisation'] });
    },
  });
}

export function useEnregistrerChecklist(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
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
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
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
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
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
      // Chaque ouverture s'ajoute au total ouvert, côté base.
      void qc.invalidateQueries({ queryKey: interventionKeys.consommables(interventionId) });
    },
  });
}

export function useComptageFinal(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (lignes: { consommable_id: string; quantite_restante: number; quantite_sur_table: number }[]) =>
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
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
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
      module: 'count_safety' | 'scheduling' | 'bloc_memory' | 'instrument_recognition';
      input: unknown;
      output: unknown;
      accepted: boolean | null;
    }) => api.journaliserSuggestion(client!, { interventionId, ...input }),
  });
}

export const carnetKeys = {
  itemsOms: () => [...interventionKeys.all, 'oms-items'] as const,
  oms: (id: string) => [...interventionKeys.all, 'oms', id] as const,
};

export function useItemsOms() {
  const { client } = useAuth();
  return useQuery({
    queryKey: carnetKeys.itemsOms(),
    queryFn: () => api.listItemsOms(client!),
    enabled: !!client,
    staleTime: 60 * 60 * 1000,
  });
}

export function useChecklistOms(id: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: carnetKeys.oms(id ?? ''),
    queryFn: () => api.listChecklistOms(client!, id!),
    enabled: !!client && !!id,
  });
}

export function useEnregistrerChecklistOms(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { moment: api.MomentOms; items: Record<string, boolean> }) =>
      api.enregistrerChecklistOms(client!, { interventionId, ...input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: carnetKeys.oms(interventionId) }),
  });
}

export function usePrendrePoste(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (poste: 'instrumentiste' | 'panseur') =>
      api.prendrePoste(client!, { interventionId, poste }),
    onSuccess: () => qc.invalidateQueries({ queryKey: interventionKeys.all }),
  });
}

export function useEnvoyerRemarque(interventionId: string | null) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { destinataires: AppRole[]; equipes: string[]; message: string }) =>
      api.envoyerRemarque(client!, { interventionId: interventionId as string, ...input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['alertes'] }),
  });
}

export function useEquipes() {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['equipes'],
    queryFn: () => api.listEquipes(client!),
    enabled: !!client,
    staleTime: 30 * 60 * 1000,
  });
}

/**
 * Les vigilances dépendent de l'heure : aucun changement de ligne ne les
 * annonce, donc on relit chaque minute plutôt que d'attendre un événement.
 */
export function useVigilances() {
  const { client } = useAuth();
  return useQuery({
    queryKey: [...interventionKeys.all, 'vigilances'],
    queryFn: () => api.listVigilances(client!),
    enabled: !!client,
    refetchInterval: 60_000,
  });
}

export function useDeclarerSallePropre() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (salleId: string) => api.declarerSallePropre(client!, salleId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: interventionKeys.all });
      void qc.invalidateQueries({ queryKey: ['supervision'] });
    },
  });
}

/** La mémoire du bloc : ce que cet acte consomme d'ordinaire. */
export function useHabitudes(acteId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: [...interventionKeys.all, 'habitudes', acteId ?? ''],
    queryFn: () => api.listHabitudes(client!, acteId!),
    enabled: !!client && !!acteId,
    staleTime: 60 * 60 * 1000,
  });
}

export function useEnregistrerTemps(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { moment: 'debut' | 'fin'; heure?: Date | null }) =>
      api.enregistrerTempsOperatoire(client!, { interventionId, ...input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: interventionKeys.all }),
  });
}

export function useAnomalies(interventionId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: [...interventionKeys.all, 'anomalies', interventionId ?? ''],
    queryFn: () => api.listAnomalies(client!, interventionId!),
    enabled: !!client && !!interventionId,
  });
}

export function useDeclarerAnomalie(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { categorie: api.CategorieAnomalie; description: string }) =>
      api.declarerAnomalie(client!, { interventionId, ...input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: interventionKeys.all });
      void qc.invalidateQueries({ queryKey: ['alertes'] });
    },
  });
}

export function useResoudreAnomalie() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { anomalieId: string; resolution: string }) => api.resoudreAnomalie(client!, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: interventionKeys.all }),
  });
}

export function useRecherche(q: string) {
  const { client } = useAuth();
  const terme = q.trim();
  return useQuery({
    queryKey: ['recherche', terme],
    queryFn: () => api.rechercher(client!, terme),
    enabled: !!client && terme.length >= 2,
    staleTime: 30_000,
  });
}

export function useRecommandations(interventionId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: [...interventionKeys.all, 'recommandations', interventionId ?? ''],
    queryFn: () => api.recommandations(client!, interventionId!),
    enabled: !!client && !!interventionId,
    staleTime: 10 * 60 * 1000,
  });
}
