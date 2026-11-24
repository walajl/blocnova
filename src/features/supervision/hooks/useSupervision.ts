import { useQuery } from '@tanstack/react-query';
import { useEffect, useId } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { api, usingSpring } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthProvider';

export type RoomStatus = 'libre' | 'occupee' | 'nettoyage' | 'maintenance';

export interface Salle {
  id: string;
  code: string;
  nom: string | null;
  statut: RoomStatus;
  bloc?: { code: string } | null;
}

/**
 * Operating rooms, kept live.
 *
 * The supervision grid is meant to be left open on a wall or a desk, so it
 * subscribes rather than polls: a room that changed state five minutes ago and
 * still reads "libre" is worse than no board at all.
 */
export function useSalles() {
  const { client } = useAuth();
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ['supervision', 'salles'],
    queryFn: async (): Promise<Salle[]> => {
      if (usingSpring()) return api.get<Salle[]>('/api/supervision/salles');
      const { data, error } = await client!
        .from('salles')
        .select('id, code, nom, statut, bloc:blocs(code)')
        .order('code');
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Salle[];
    },
    enabled: !!client,
    // BUG-08 : Repli sur sondage pour le chemin Spring. 
    // Le chemin Spring ne diffuse pas les changements de salle en temps réel.
    // Sans ce sondage, le tableau de supervision (qui reste affiché au mur toute 
    // la journée) n'aurait jamais été rafraîchi après son chargement initial.
    refetchInterval: usingSpring() ? 30_000 : false,
  });

  // Un canal par écran monté, comme pour les alertes : Supabase renvoie le même canal pour un
  // même nom, et le second écran (tableau de bord + agenda) levait « after subscribe() ».
  const canal = useId();
  useEffect(() => {
    if (!client) return;
    let channel: ReturnType<typeof client.channel> | null = null;
    let cancelled = false;

    void (async () => {
      // Same reason as the alert channel: the socket opens before sign-in and
      // carries the anonymous key until it is given the session.
      const { data } = await client.auth.getSession();
      if (data.session?.access_token) await client.realtime.setAuth(data.session.access_token);
      if (cancelled) return;

      channel = client
        .channel(`blocnova-supervision-${canal}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'salles' }, () => {
          void qc.invalidateQueries({ queryKey: ['supervision', 'salles'] });
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'interventions' }, () => {
          void qc.invalidateQueries({ queryKey: ['interventions'] });
        })
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) void client.removeChannel(channel);
    };
  }, [client, qc, canal]);

  return query;
}
