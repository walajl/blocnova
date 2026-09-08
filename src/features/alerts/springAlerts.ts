import { Client, type IMessage } from '@stomp/stompjs';

import { getSpringUrl } from '@/lib/backend';

/**
 * Abonnement temps réel aux alertes, côté back-end Spring.
 *
 * Le service diffuse sur deux destinations : `/topic/alertes/{role}` pour une
 * alerte adressée à un rôle précis, `/topic/alertes` pour celles qui concernent
 * tout le bloc. On s'abonne aux deux, comme le filtre côté client le faisait
 * déjà pour le chemin Supabase.
 *
 * Le message ne transporte qu'un identifiant : il sert de signal, pas de
 * contenu. À sa réception on invalide la requête, qui relit les alertes par
 * l'API sous les politiques de l'utilisateur. C'est ce qui rend acceptable un
 * endpoint WebSocket ouvert — s'abonner n'apprend rien à personne.
 *
 * Sans cela le chemin Spring interrogeait périodiquement, et une alerte
 * critique arrivait avec le retard du prochain sondage. L'intérêt de l'alerte
 * est que le chirurgien apprenne en quelques secondes, pendant que la salle
 * peut encore agir.
 */
export function subscribeToSpringAlerts(role: string | null, onAlert: () => void): () => void {
  // http(s) → ws(s) : la même origine, l'autre protocole.
  const wsUrl = getSpringUrl().replace(/^http/, 'ws') + '/ws/alertes';

  const client = new Client({
    brokerURL: wsUrl,
    // Une salle d'opération perd son wifi ; une reconnexion silencieuse est le
    // comportement attendu, pas un abonnement qui meurt sans le dire.
    reconnectDelay: 5_000,
    heartbeatIncoming: 10_000,
    heartbeatOutgoing: 10_000,
  });

  client.onConnect = () => {
    client.subscribe('/topic/alertes', () => onAlert());
    if (role) {
      client.subscribe(`/topic/alertes/${role}`, (_message: IMessage) => onAlert());
    }
  };

  // Les erreurs du courtier ne doivent pas remonter en exception : perdre la
  // diffusion dégrade l'application, la faire tomber la rend inutilisable.
  client.onStompError = () => {};
  client.onWebSocketError = () => {};

  client.activate();

  return () => {
    void client.deactivate();
  };
}
