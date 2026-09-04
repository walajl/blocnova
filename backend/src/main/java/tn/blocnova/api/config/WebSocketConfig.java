package tn.blocnova.api.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

/**
 * Diffusion temps reel des alertes.
 *
 * <p>Un courtier en memoire suffit : le service est un monolithe deploye sur une
 * seule machine dans l'hopital. Un courtier externe (RabbitMQ, ActiveMQ)
 * n'apporterait ici qu'un composant de plus a installer et a surveiller, pour
 * une garantie dont personne n'a besoin tant qu'il n'y a qu'une instance.
 *
 * <p>Les destinations sont /topic/alertes et /topic/alertes/{role} : le message
 * ne porte qu'un identifiant, donc s'abonner ne donne acces a rien — le detail
 * se lit ensuite par l'API, sous les politiques RLS du demandeur.
 */
@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

  @Override
  public void configureMessageBroker(MessageBrokerRegistry registry) {
    registry.enableSimpleBroker("/topic");
    registry.setApplicationDestinationPrefixes("/app");
  }

  @Override
  public void registerStompEndpoints(StompEndpointRegistry registry) {
    registry.addEndpoint("/ws/alertes").setAllowedOriginPatterns("*");
  }
}
