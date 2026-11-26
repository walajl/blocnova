import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, usingSpring } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthProvider';
import type { Json } from '@/types/database';

import type { CompteRenduData } from '../types';

/** Assembles the report from what the workflow already recorded. */
export function useCompteRenduData(interventionId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['compte-rendu', interventionId],
    queryFn: async (): Promise<CompteRenduData> => {
      if (usingSpring()) {
        const row = await api.get<{ contenu: CompteRenduData }>(
          `/api/interventions/${interventionId}/compte-rendu`);
        return row.contenu;
      }
      const { data, error } = await client!.rpc('assembler_compte_rendu', {
        p_intervention_id: interventionId!, // the query only runs with an id
      });
      if (error) throw new Error(error.message);
      return data as unknown as CompteRenduData;
    },
    enabled: !!client && !!interventionId,
  });
}

/** Existing signature, if the report has already been validated. */
export function useCompteRenduSignature(interventionId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['compte-rendu', 'signature', interventionId],
    queryFn: async () => {
      if (usingSpring()) {
        const row = await api.get<{ valide_at?: string | null; valide_par?: string | null }>(
          `/api/interventions/${interventionId}/compte-rendu/signature`);
        // Un objet vide signifie « pas encore de compte-rendu », le cas normal
        // avant que le chirurgien n'ouvre l'écran.
        return row && row.valide_at !== undefined
          ? { valide_at: row.valide_at ?? null, valide_par: row.valide_par ?? null }
          : null;
      }
      const { data, error } = await client!
        .from('comptes_rendus')
        .select('valide_at, valide_par, signataire:valide_par(prenom, nom)')
        .eq('intervention_id', interventionId!)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data as unknown as { valide_at: string | null; valide_par: string | null; signataire?: { prenom: string; nom: string } | null } | null;
    },
    enabled: !!client && !!interventionId,
  });
}

export function useValiderCompteRendu(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: async (contenu: CompteRenduData) => {
      if (usingSpring()) {
        await api.post<unknown>(
          `/api/interventions/${interventionId}/compte-rendu/signature`,
          { contenu: JSON.stringify(contenu) });
        return;
      }
      const { error } = await client!.rpc('valider_compte_rendu', {
        p_intervention_id: interventionId,
        p_contenu: contenu as unknown as Json,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ['compte-rendu', 'signature', interventionId] }),
  });
}

/** Le compte rendu opératoire du chirurgien : son récit, signé, puis intangible. */
export interface CompteRenduOperatoire {
  texte: string;
  signe_at: string;
  chirurgien: { nom: string; prenom: string } | null;
}

export function useCompteRenduOperatoire(interventionId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['compte-rendu-operatoire', interventionId],
    queryFn: async (): Promise<CompteRenduOperatoire | null> => {
      const { data, error } = await client!
        .from('comptes_rendus_operatoires')
        .select('texte, signe_at, chirurgien:profiles!comptes_rendus_operatoires_chirurgien_id_fkey(nom, prenom)')
        .eq('intervention_id', interventionId!)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
    enabled: !!client && !!interventionId,
  });
}

export function useSignerCompteRenduOperatoire(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: async (texte: string) => {
      const { error } = await client!.rpc('signer_compte_rendu_operatoire', {
        p_intervention_id: interventionId,
        p_texte: texte,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['compte-rendu-operatoire', interventionId] }),
  });
}
