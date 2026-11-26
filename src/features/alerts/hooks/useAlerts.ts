import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';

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
  /** Adressée à l'utilisateur en personne : un appel en salle (« patient prêt »). */
  personnelle?: boolean;
}

const alertKeys = { open: ['alertes', 'open'] as const };

/**
 * Délai de repli quand la diffusion temps réel n'est pas établie.
 *
 * Vingt secondes : assez court pour qu'une alerte critique reste actionnable
 * pendant l'intervention, assez long pour ne pas transformer chaque poste en
 * source de trafic permanent. Dès que le socket se connecte, le sondage cesse.
 */
const POLL_MS = 20_000;

/**
 * Les alertes ouvertes qui concernent l'utilisateur connecté.
 *
 * Le filtrage par destinataire et l'ordre de priorité vivaient ici, et une
 * copie presque identique vivait dans le contrôleur Spring. Les deux lisaient
 * « les vingt alertes ouvertes les plus récentes » puis écartaient celles qui
 * visaient un autre rôle. Or RLS ne restreint pas `alertes` par destinataire —
 * un chirurgien voit bien une alerte adressée à l'instrumentiste — donc ces
 * alertes-là consommaient des places dans ses vingt. Assez de recommandations
 * `info`, que le manuel §6 produit maintenant automatiquement, suffisaient à
 * faire sortir de la fenêtre une alerte `critique` encore ouverte : la
 * superposition rouge du chirurgien s'effaçait sans que personne l'ait
 * acquittée.
 *
 * La règle est donc descendue dans la base, où les deux back-ends la partagent.
 * `alertes_ouvertes()` filtre par destinataire *avant* la limite et trie par
 * sévérité décroissante, si bien qu'aucune accumulation ne peut plus chasser
 * une critique.
 */
export function useOpenAlerts() {
  const { client, role } = useAuth();
  const qc = useQueryClient();

  // Le temps réel est-il réellement établi ? Tant qu'il ne l'est pas, on sonde.
  const [live, setLive] = useState(false);

  /**
   * Un nom de canal par montage du hook.
   *
   * Le nom était fixe, ce qui allait tant qu'un seul écran écoutait. Depuis que
   * la boîte de réception existe, deux composants appellent ce hook en même
   * temps — `AlertOverlay`, monté en permanence par la coquille, et l'écran
   * `/alertes`. Supabase renvoie le *même* canal pour un même sujet : le second
   * montage retombait sur un canal déjà souscrit et `.on()` levait
   * « cannot add postgres_changes callbacks after subscribe() ». L'erreur
   * remontait jusqu'à la page, et le second abonnement n'existait pas.
   */
  const canal = useId();

  const query = useQuery({
    queryKey: alertKeys.open,
    queryFn: async (): Promise<Alerte[]> => {
      if (usingSpring()) return api.get<Alerte[]>('/api/alertes');
      const { data, error } = await client!.rpc('alertes_ouvertes', { p_limit: 50 });
      if (error) throw new Error(error.message);
      return (data ?? []) as Alerte[];
    },
    enabled: !!client && !!role,
    // Le repli qui rend la panne de diffusion supportable plutôt que muette.
    refetchInterval: live ? false : POLL_MS,
  });

  /**
   * Abonnement temps réel.
   *
   * Une alerte qui n'arriverait qu'au sondage suivant serait sans intérêt : tout
   * le propos est que le chirurgien l'apprenne en quelques secondes, pendant que
   * la salle peut encore agir. Le temps réel respecte les mêmes politiques RLS,
   * donc s'abonner n'élargit rien de ce que cet utilisateur peut voir.
   */
  useEffect(() => {
    if (!role) return;

    // Chemin Spring : STOMP sur le WebSocket du service. Même principe que
    // ci-dessous — le message est un signal, la requête relit sous RLS.
    if (usingSpring()) {
      return subscribeToSpringAlerts(
        role,
        () => void qc.invalidateQueries({ queryKey: alertKeys.open }),
        setLive,
      );
    }

    if (!client) return;
    let channel: ReturnType<typeof client.channel> | null = null;
    let cancelled = false;

    void (async () => {
      // Le socket est ouvert à la construction du client, donc avant toute
      // connexion : il porte alors la clé anonyme. Un canal abonné sur ce
      // socket est filtré par RLS comme un appelant anonyme et ne reçoit
      // silencieusement rien — l'abonnement réussit, aucune erreur n'est levée,
      // et les alertes n'arrivent jamais. Lui passer la session courante est ce
      // qui fait voir à l'abonnement ce que cet utilisateur peut voir.
      const { data } = await client.auth.getSession();
      const token = data.session?.access_token;
      if (token) {
        await client.realtime.setAuth(token);
      }
      if (cancelled) return;

      channel = client
        .channel(`blocnova-alertes-${canal}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'alertes' }, () => {
          void qc.invalidateQueries({ queryKey: alertKeys.open });
        })
        // Le statut était ignoré : un canal qui n'arrivait jamais à `SUBSCRIBED`
        // laissait l'écran silencieux sans que rien ne l'indique.
        .subscribe((status) => {
          const connected = status === 'SUBSCRIBED';
          setLive(connected);
          if (connected) {
            // Rattraper ce qui est arrivé pendant que le canal était absent.
            void qc.invalidateQueries({ queryKey: alertKeys.open });
          }
        });
    })();

    return () => {
      cancelled = true;
      setLive(false);
      if (channel) void client.removeChannel(channel);
    };
  }, [client, role, qc, canal]);

  return { ...query, tempsReelActif: live };
}

/** Thrown when the acknowledgement matched no row: the alert is addressed to someone else. */
export const ACQUITTEMENT_REFUSE = 'acquittement-refuse';

export function useAcquitterAlerte() {
  const { client } = useAuth();
  const qc = useQueryClient();

  return useMutation({
    // Never replayed after a reconnection, and never a silent no-op: an update RLS
    // filters out matches no row and returns no error, so the count is checked.
    networkMode: 'always',
    retry: false,
    mutationFn: async (alerteId: string) => {
      if (usingSpring()) {
        await api.post<unknown>(`/api/alertes/${alerteId}/acquittement`);
        return;
      }
      const { data, error } = await client!
        .from('alertes')
        .update({ acquittee_at: new Date().toISOString() })
        .eq('id', alerteId)
        .select('id');
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error(ACQUITTEMENT_REFUSE);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: alertKeys.open }),
  });
}
