import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/AuthProvider';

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
  instruments: () => [...sterilisationKeys.all, 'instruments'] as const,
  autoclaves: () => [...sterilisationKeys.all, 'autoclaves'] as const,
  cycles: () => [...sterilisationKeys.all, 'cycles'] as const,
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

export function useComposition(boiteId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: sterilisationKeys.composition(boiteId ?? ''),
    queryFn: () => api.getComposition(client!, boiteId!),
    enabled: !!client && !!boiteId,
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

export function useCreerBoite() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<typeof api.creerBoite>[1]) => api.creerBoite(client!, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: sterilisationKeys.boites() }),
  });
}

export function useVerifierBoite() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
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
    // Le type suit celui du service plutôt que d'être recopié : une signature
    // dupliquée dérive dès qu'un paramètre est ajouté, et c'est exactement ce
    // qui vient d'arriver avec le temps de cycle.
    mutationFn: (input: Parameters<typeof api.demarrerCycle>[1]) =>
      api.demarrerCycle(client!, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: sterilisationKeys.boites() });
      void qc.invalidateQueries({ queryKey: sterilisationKeys.cycles() });
    },
  });
}

export function useCloturerCycle() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<typeof api.cloturerCycle>[1]) =>
      api.cloturerCycle(client!, input),
    // Closing a cycle moves every tray in the load to sterile or contaminated,
    // so the tray list must be refetched, not just the cycle list.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: sterilisationKeys.boites() });
      void qc.invalidateQueries({ queryKey: sterilisationKeys.cycles() });
    },
  });
}
