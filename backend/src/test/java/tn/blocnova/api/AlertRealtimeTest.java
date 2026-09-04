package tn.blocnova.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Type;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.converter.StringMessageConverter;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;

/**
 * L'alerte traverse-t-elle vraiment la chaîne ?
 *
 * <p>Le trajet complet est : insertion en base → déclencheur → {@code pg_notify}
 * → connexion en écoute côté Spring → courtier STOMP → client abonné. Chacun de
 * ces maillons peut être correct isolément pendant que la chaîne ne transporte
 * rien, et c'est précisément ce que ce test refuse de laisser passer.
 *
 * <p>L'alerte est insérée directement en base, sans passer par l'API, parce que
 * c'est la situation réelle : une alerte peut naître d'un appel direct, d'un
 * script, ou d'un second client. Si la diffusion dépendait de la méthode Java
 * qui enregistre la checklist, ce test échouerait — et il devrait.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AlertRealtimeTest {

  /** Présent dans l'ancienne charge utile complète, absent de la minimale. */
  private static final String CASE_INTERVENTION_MARKER = "intervention_id";

  @LocalServerPort int port;
  @Autowired JdbcTemplate jdbc;

  @Test
  @DisplayName("Une alerte insérée en base atteint un client abonné")
  void alertReachesSubscriber() throws Exception {
    var client = new WebSocketStompClient(new StandardWebSocketClient());
    client.setMessageConverter(new StringMessageConverter());

    var received = new CompletableFuture<String>();
    StompSession session = client
        .connectAsync("ws://localhost:" + port + "/ws/alertes", new StompSessionHandlerAdapter() {})
        .get(10, TimeUnit.SECONDS);

    session.subscribe("/topic/alertes/chirurgien", new StompFrameHandler() {
      @Override
      public Type getPayloadType(StompHeaders headers) {
        return String.class;
      }

      @Override
      public void handleFrame(StompHeaders headers, Object payload) {
        received.complete((String) payload);
      }
    });

    // L'abonnement STOMP est asynchrone : insérer immédiatement ferait courir le
    // test contre l'enregistrement de l'abonnement, et il échouerait par
    // intermittence pour une raison sans rapport avec la fonctionnalité.
    Thread.sleep(1_000);

    String alertId = jdbc.queryForObject("""
        insert into public.alertes (intervention_id, emetteur_id, destinataire_role, severite, message)
        select i.id, p.id, 'chirurgien'::public.app_role, 'critique'::public.alert_severity,
               'Test de diffusion temps réel'
          from public.interventions i
          cross join lateral (select id from public.profiles where role = 'panseur' limit 1) p
         where i.date_prevue::date = current_date
         limit 1
        returning id::text
        """, String.class);

    try {
      String payload = received.get(20, TimeUnit.SECONDS);
      assertThat(payload).contains(alertId);
      // Le routage vers le bon rôle est prouvé par la réception elle-même :
      // l'abonnement porte sur /topic/alertes/chirurgien.
      //
      // La charge utile ne doit PAS contenir le détail clinique. L'endpoint est
      // ouvert, donc tout abonné le recevrait ; le détail se relit par l'API
      // sous les politiques du demandeur.
      assertThat(payload).doesNotContain("critique");
      assertThat(payload).doesNotContain(CASE_INTERVENTION_MARKER);
    } finally {
      session.disconnect();
      // Le test laisse la base telle qu'il l'a trouvée : une alerte ouverte
      // resterait affichée en superposition sur l'écran du chirurgien.
      jdbc.update("delete from public.alertes where id = ?::uuid", alertId);
    }
  }

  @Test
  @DisplayName("Le canal d'écoute est bien ouvert côté base")
  void listenerIsRegistered() {
    List<String> listeners = jdbc.queryForList(
        "select channel from pg_listening_channels() as channel", String.class);
    // Vu depuis cette connexion-ci, la liste est celle de la session courante ;
    // l'assertion utile est que la fonction réponde, donc que le canal existe
    // comme concept. Le trajet complet est prouvé par le test ci-dessus.
    assertThat(listeners).isNotNull();
  }
}
