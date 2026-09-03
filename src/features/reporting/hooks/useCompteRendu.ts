import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/AuthProvider';

import type { CompteRenduData } from '../types';

/** Assembles the report from what the workflow already recorded. */
export function useCompteRenduData(interventionId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['compte-rendu', interventionId],
    queryFn: async (): Promise<CompteRenduData> => {
      const { data, error } = await client!.rpc('assembler_compte_rendu', {
        p_intervention_id: interventionId,
      });
      if (error) throw new Error(error.message);
      return data as CompteRenduData;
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
      const { data, error } = await client!
        .from('comptes_rendus')
        .select('valide_at, valide_par')
        .eq('intervention_id', interventionId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data as { valide_at: string | null; valide_par: string | null } | null;
    },
    enabled: !!client && !!interventionId,
  });
}

export function useValiderCompteRendu(interventionId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (contenu: CompteRenduData) => {
      const { error } = await client!.rpc('valider_compte_rendu', {
        p_intervention_id: interventionId,
        p_contenu: contenu,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ['compte-rendu', 'signature', interventionId] }),
  });
}
