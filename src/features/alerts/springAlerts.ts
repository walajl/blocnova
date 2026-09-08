import { Client, type IMessage } from '@stomp/stompjs';

import { getSpringUrl } from '@/lib/backend';

/**
 * Abonnement temps réel aux alertes, côté back-end Spring.
 *
 * Le service diffuse sur deux destinations : `/topic/alertes/{role}` pour une
 * alerte adressée à un rôle précis, `/topic/alertes` pour celles qui concernent
 * tout le bloc. On s'abonne aux deux, comme le filtre côté base le fait
 * désormais pour la lecture.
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
 *
 * `onStatus` est la partie qui manquait. Les deux gestionnaires d'erreur
 * étaient vides : un courtier injoignable — mauvaise URL, service arrêté, proxy
 * hospitalier qui refuse le protocole — laissait l'application parfaitement
 * silencieuse. Aucune alerte n'arrivait jamais, et rien à l'écran ne l'indiquait.
 * En remontant l'état de la connexion, l'appelant peut retomber sur un sondage :
 * une alerte en retard vaut infiniment mieux qu'une alerte jamais reçue.
 */
export function subscribeToSpringAlerts(
  role: string | null,
  onAlert: () => void,
  onStatus?: (live: boolean) => void,
): () => void {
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
    onStatus?.(true);
    // La diffusion vient de reprendre : tout ce qui est arrivé pendant la
    // coupure n'a produit aucun signal, donc on relit une fois maintenant.
    onAlert();
  };

  // Les erreurs du courtier ne doivent pas remonter en exception : perdre la
  // diffusion dégrade l'application, la faire tomber la rend inutilisable. Mais
  // elle ne doit pas non plus être perdue en silence — d'où la trace et le
  // basculement en sondage.
  client.onStompError = (frame) => {
    console.warn('[alertes] courtier STOMP en erreur :', frame.headers?.message ?? 'inconnue');
    onStatus?.(false);
  };
  client.onWebSocketError = () => {
    console.warn('[alertes] WebSocket injoignable :', wsUrl);
    onStatus?.(false);
  };
  client.onWebSocketClose = () => onStatus?.(false);

  client.activate();

  return () => {
    onStatus?.(false);
    void client.deactivate();
  };
}
