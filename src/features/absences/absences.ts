import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/AuthProvider';

export type MotifAbsence = 'maladie' | 'conge' | 'formation' | 'autre';

export interface Absence {
  profile_id: string;
  jour: string;
  motif: MotifAbsence;
  commentaire: string | null;
}

/** Aujourd'hui à Tunis, au format de la base. */
export function aujourdhui(decalage = 0): string {
  const d = new Date(Date.now() + decalage * 86_400_000);
  return d.toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
}

/** Les absences d'un jour, par personne. RLS : chef et surveillante voient tout, chacun les siennes. */
export function useAbsences(jour: string | null) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['absences', jour],
    queryFn: async () => {
      const { data, error } = await client!
        .from('absences_personnel')
        .select('profile_id, jour, motif, commentaire')
        .eq('jour', jour!);
      if (error) throw new Error(error.message);
      return new Map((data as Absence[]).map((a) => [a.profile_id, a]));
    },
    enabled: !!client && !!jour,
  });
}

export function useMarquerAbsence(jour: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: async ({ profileId, motif }: { profileId: string; motif: MotifAbsence | null }) => {
      const { error } = motif
        ? await client!.rpc('marquer_absence', { p_profile_id: profileId, p_jour: jour, p_motif: motif })
        : await client!.rpc('annuler_absence', { p_profile_id: profileId, p_jour: jour });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['absences'] }),
  });
}
