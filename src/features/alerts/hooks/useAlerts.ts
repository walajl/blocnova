import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { api, usingSpring } from '@/lib/api';
import { subscribeToSpringAlerts } from '../springAlerts';
import { useAuth } from '@/features/auth/AuthProvider';

export interface Alerte {
  id: string;
  intervention_id: string | null;
  severite: 'info' | 'warning' | 'critique';
  message: string;
  created_at: string;
  acquittee_at: string | null;
  destinataire_role: string | null;
}

const alertKeys = { open: ['alertes', 'open'] as const };

/**
 * Open alerts addressed to the signed-in role.
 *
 * Row level security already restricts which alerts exist for this user, so
 * the role filter here is about relevance rather than access: a surgeon should
 * not be interrupted by an alert raised for someone else.
 */
export function useOpenAlerts() {
  const { client, role } = useAuth();
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: alertKeys.open,
    queryFn: async (): Promise<Alerte[]> => {
      const rows = usingSpring()
        ? await api.get<Alerte[]>('/api/alertes')
        : await (async () => {
            const { data, error } = await client!
              .from('alertes')
              .select('id, intervention_id, severite, message, created_at, acquittee_at, destinataire_role')
              .is('acquittee_at', null)
              .order('created_at', { ascending: false })
              .limit(20);
            if (error) throw new Error(error.message);
            return (data ?? []) as Alerte[];
          })();
      // Le filtrage par destinataire reste ici pour les deux chemins : une alerte
      // sans rôle visé concerne tout le bloc, sinon elle ne concerne que lui.
      return rows.filter((a) => !a.destinataire_role || a.destinataire_role === role);
    },
    enabled: !!client && !!role,
  });

  /**
   * Live subscription.
   *
   * An alert that arrived only on the next poll would be useless: the point is
   * that the surgeon learns within seconds, while the theatre can still act.
   * Realtime respects the same RLS policies, so subscribing cannot widen what
   * this user is allowed to see.
   */
  useEffect(() => {
    if (!role) return;

    // Chemin Spring : STOMP sur le WebSocket du service. Même principe que
    // ci-dessous — le message est un signal, la requête relit sous RLS.
    if (usingSpring()) {
      return subscribeToSpringAlerts(role, () => {
        void qc.invalidateQueries({ queryKey: alertKeys.open });
      });
    }

    if (!client) return;
    let channel: ReturnType<typeof client.channel> | null = null;
    let cancelled = false;

    void (async () => {
      // The socket is opened when the client is constructed, which happens
      // before anyone signs in, so it carries the anonymous key. A channel
      // subscribed on that socket is filtered by RLS as an anonymous caller
      // and silently receives nothing — the subscription succeeds, no error is
      // raised, and alerts simply never arrive. Handing it the current session
      // first is what makes the subscription see what this user can see.
      const { data } = await client.auth.getSession();
      const token = data.session?.access_token;
      if (token) {
        await client.realtime.setAuth(token);
      }
      if (cancelled) return;

      channel = client
        .channel('blocnova-alertes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'alertes' }, () => {
          void qc.invalidateQueries({ queryKey: alertKeys.open });
        })
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) void client.removeChannel(channel);
    };
  }, [client, role, qc]);

  return query;
}

export function useAcquitterAlerte() {
  const { client } = useAuth();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (alerteId: string) => {
      if (usingSpring()) {
        await api.post<unknown>(`/api/alertes/${alerteId}/acquittement`);
        return;
      }
      const { error } = await client!
        .from('alertes')
        .update({ acquittee_at: new Date().toISOString() })
        .eq('id', alerteId);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: alertKeys.open }),
  });
}
