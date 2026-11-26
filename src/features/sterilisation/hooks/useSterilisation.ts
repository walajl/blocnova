import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/AuthProvider';

import type { Empreinte } from '../services/reconnaissance';
import * as api from '../services/sterilisation';
import type { VerificationLine } from '../types';

/**
 * Query keys for the sterilisation module.
 *
 * Centralised so an invalidation cannot silently miss a cache: closing an
 * autoclave cycle changes tray statuses too, and forgetting that would leave an
 * operator looking at a tray the database already moved on from.
 */
export const sterilisationKeys = {
  all: ['sterilisation'] as const,
  boites: () => [...sterilisationKeys.all, 'boites'] as const,
  boite: (id: string) => [...sterilisationKeys.all, 'boite', id] as const,
  composition: (id: string) => [...sterilisationKeys.all, 'composition', id] as const,
  historique: (id: string) => [...sterilisationKeys.all, 'historique', id] as const,
  instruments: () => [...sterilisationKeys.all, 'instruments'] as const,
  autoclaves: () => [...sterilisationKeys.all, 'autoclaves'] as const,
  cycles: () => [...sterilisationKeys.all, 'cycles'] as const,
  empreintes: () => [...sterilisationKeys.all, 'empreintes'] as const,
};

export function useBoites() {
  const { client } = useAuth();
  return useQuery({
    queryKey: sterilisationKeys.boites(),
    queryFn: () => api.listBoites(client!),
    enabled: !!client,
  });
}

export function useBoite(id: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: sterilisationKeys.boite(id ?? ''),
    queryFn: () => api.getBoite(client!, id!),
    enabled: !!client && !!id,
  });
}

export function useBoiteParEtiquette(secret: string | null) {
  const { client } = useAuth();
  return useQuery({
    queryKey: [...sterilisationKeys.boites(), 'etiquette', secret ?? ''],
    queryFn: () => api.boiteParEtiquette(client!, secret!),
    enabled: !!client && !!secret,
  });
}

export function useUtilisationsBoite(boiteId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: [...sterilisationKeys.boite(boiteId ?? ''), 'utilisations'],
    queryFn: () => api.utilisationsBoite(client!, boiteId!),
    enabled: !!client && !!boiteId,
  });
}

export function useHistoriqueBoite(boiteId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: sterilisationKeys.historique(boiteId ?? ''),
    queryFn: () => api.historiqueBoite(client!, boiteId!),
    enabled: !!client && !!boiteId,
  });
}

export function useComposition(boiteId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: sterilisationKeys.composition(boiteId ?? ''),
    queryFn: () => api.getComposition(client!, boiteId!),
    enabled: !!client && !!boiteId,
  });
}

/** Sous la clé des boîtes : composer une boîte la rafraîchit. */
export function useInstrumentsEnBoite() {
  const { client } = useAuth();
  return useQuery({
    queryKey: [...sterilisationKeys.boites(), 'instruments'],
    queryFn: async () => new Set(await api.listInstrumentsEnBoite(client!)),
    enabled: !!client,
    staleTime: 5 * 60 * 1000,
  });
}

// Le catalogue ne change pas d'une session à l'autre : rien ne se recharge.
export function useInstrumentsAvecDessin() {
  const { client } = useAuth();
  return useQuery({
    queryKey: [...sterilisationKeys.instruments(), 'dessins'],
    queryFn: async () => new Set(await api.listInstrumentsAvecDessin(client!)),
    enabled: !!client,
    staleTime: Infinity,
  });
}

export function useDessin(instrumentId: string, enabled = true) {
  const { client } = useAuth();
  return useQuery({
    queryKey: [...sterilisationKeys.instruments(), 'dessin', instrumentId],
    queryFn: () => api.dessinInstrument(client!, instrumentId),
    enabled: !!client && enabled,
    staleTime: Infinity,
  });
}

export function useInstruments() {
  const { client } = useAuth();
  return useQuery({
    queryKey: sterilisationKeys.instruments(),
    queryFn: () => api.listInstruments(client!),
    enabled: !!client,
    // A catalogue, not clinical state: it changes when someone edits it, which
    // is rare, so there is no value in refetching it every thirty seconds.
    staleTime: 30 * 60 * 1000,
  });
}

export function useAutoclaves() {
  const { client } = useAuth();
  return useQuery({
    queryKey: sterilisationKeys.autoclaves(),
    queryFn: () => api.listAutoclaves(client!),
    enabled: !!client,
    staleTime: 30 * 60 * 1000,
  });
}

export function useCycles() {
  const { client } = useAuth();
  return useQuery({
    queryKey: sterilisationKeys.cycles(),
    queryFn: () => api.listCycles(client!),
    enabled: !!client,
  });
}

/** Les empreintes apprises : ce contre quoi une photo est comparée. */
export function useEmpreintes() {
  const { client } = useAuth();
  return useQuery({
    queryKey: sterilisationKeys.empreintes(),
    queryFn: () => api.listEmpreintes(client!),
    enabled: !!client,
    // Plusieurs centaines de Ko : pas à chaque retour d'écran. Une minute, pas
    // davantage, pour qu'un instrument appris sur un poste soit vite reconnu
    // sur les autres.
    staleTime: 60 * 1000,
  });
}

export function useEnregistrerEmpreinte() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: (input: Empreinte) => api.enregistrerEmpreinte(client!, input),
    // L'empreinte vient d'être calculée sur ce poste : on l'ajoute à la liste
    // en mémoire plutôt que de tout retélécharger après chaque photo. Si la
    // liste n'est pas encore arrivée, elle est redemandée : elle pourrait avoir
    // été lue juste avant l'enregistrement.
    onSuccess: (_data, input) => {
      const key = sterilisationKeys.empreintes();
      if (qc.getQueryData(key)) {
        qc.setQueryData<Empreinte[]>(key, (old) => (old ? [...old, { ...input, origine: 'hopital' }] : old));
      } else {
        void qc.invalidateQueries({ queryKey: key });
      }
    },
  });
}

export function useOublierEmpreintes() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: (instrumentId: string) => api.oublierEmpreintes(client!, instrumentId),
    onSuccess: () => qc.invalidateQueries({ queryKey: sterilisationKeys.empreintes() }),
  });
}

export function useJournaliserReconnaissance() {
  const { client } = useAuth();
  return useMutation({
    mutationFn: (input: Parameters<typeof api.journaliserReconnaissance>[1]) =>
      api.journaliserReconnaissance(client!, input),
  });
}

export function useCreerBoite() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: (input: Parameters<typeof api.creerBoite>[1]) => api.creerBoite(client!, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: sterilisationKeys.boites() }),
  });
}

export function useVerifierBoite() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: (input: {
      boiteId: string;
      phase: 'avant_sterilisation' | 'avant_intervention' | 'apres_intervention';
      lignes: VerificationLine[];
      commentaire?: string;
    }) => api.verifierBoite(client!, input),
    // A completed pre-sterilisation check changes the tray's status, so both
    // the list and the tray itself are now stale.
    onSuccess: (_data, input) => {
      void qc.invalidateQueries({ queryKey: sterilisationKeys.boites() });
      void qc.invalidateQueries({ queryKey: sterilisationKeys.boite(input.boiteId) });
    },
  });
}

export function useDemarrerCycle() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    // Le type suit celui du service plutôt que d'être recopié : une signature
    // dupliquée dérive dès qu'un paramètre est ajouté, et c'est exactement ce
    // qui vient d'arriver avec le temps de cycle.
    mutationFn: (input: Parameters<typeof api.demarrerCycle>[1]) =>
      api.demarrerCycle(client!, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: sterilisationKeys.all });
    },
  });
}

export function useCloturerCycle() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: (input: Parameters<typeof api.cloturerCycle>[1]) =>
      api.cloturerCycle(client!, input),
    // Closing a cycle moves every tray in the load to sterile or contaminated,
    // so the tray list must be refetched, not just the cycle list.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: sterilisationKeys.all });
    },
  });
}
