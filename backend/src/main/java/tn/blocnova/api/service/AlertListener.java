package tn.blocnova.api.service;

import java.sql.Connection;
import java.sql.Statement;

import javax.sql.DataSource;

import org.postgresql.PGConnection;
import org.postgresql.PGNotification;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.annotation.PreDestroy;

/**
 * Relaie les alertes de PostgreSQL vers les clients connectés.
 *
 * <p>Tient une connexion dédiée en {@code LISTEN blocnova_alertes}, hors du pool
 * Hikari : une connexion en écoute est occupée en permanence, et la prendre au
 * pool reviendrait à en retirer une du service pour toute la durée de vie de
 * l'application.
 *
 * <p>Le message poussé ne contient que l'identifiant de l'alerte et son rôle
 * destinataire. Le client rappelle ensuite l'API pour lire le détail, sous ses
 * propres politiques RLS. Pousser le contenu clinique directement contournerait
 * ces politiques : le WebSocket ne sait pas qui écoute vraiment.
 */
@Service
public class AlertListener {

  private static final Logger log = LoggerFactory.getLogger(AlertListener.class);
  private static final String CHANNEL = "blocnova_alertes";

  private final DataSource dataSource;
  private final SimpMessagingTemplate broker;
  private final ObjectMapper json = new ObjectMapper();

  private volatile boolean running = true;
  private Thread worker;

  public AlertListener(DataSource dataSource, SimpMessagingTemplate broker) {
    this.dataSource = dataSource;
    this.broker = broker;
  }

  @EventListener(ApplicationReadyEvent.class)
  public void start() {
    worker = Thread.ofVirtual().name("alert-listener").start(this::listen);
  }

  private void listen() {
    while (running) {
      // La connexion est ouverte hors pool et reprise après toute coupure : un
      // service d'alertes qui s'arrête définitivement au premier incident réseau
      // est pire qu'absent, parce que personne ne s'en aperçoit.
      try (Connection connection = dataSource.getConnection()) {
        try (Statement statement = connection.createStatement()) {
          statement.execute("LISTEN " + CHANNEL);
        }
        PGConnection pg = connection.unwrap(PGConnection.class);
        log.info("À l'écoute des alertes sur le canal {}", CHANNEL);

        while (running && !connection.isClosed()) {
          PGNotification[] notifications = pg.getNotifications(10_000);
          if (notifications == null) continue;
          for (PGNotification notification : notifications) {
            relay(notification.getParameter());
          }
        }
      } catch (Exception e) {
        if (!running) return;
        log.warn("Écoute des alertes interrompue, reprise dans 5 s : {}", e.getMessage());
        try {
          Thread.sleep(5_000);
        } catch (InterruptedException interrupted) {
          Thread.currentThread().interrupt();
          return;
        }
      }
    }
  }

  private void relay(String payload) {
    try {
      var node = json.readTree(payload);
      String role = node.path("destinataire_role").asText(null);

      // Diffusé au rôle visé quand il y en a un, à tout le bloc sinon — la même
      // règle que celle qu'appliquait le filtre côté client auparavant.
      String destination = (role == null || role.isBlank())
          ? "/topic/alertes"
          : "/topic/alertes/" + role;

      broker.convertAndSend(destination, payload);
      log.debug("Alerte relayée vers {}", destination);
    } catch (Exception e) {
      log.warn("Charge utile d'alerte illisible, ignorée : {}", e.getMessage());
    }
  }

  @PreDestroy
  public void stop() {
    running = false;
    if (worker != null) worker.interrupt();
  }
}
