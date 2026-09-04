package tn.blocnova.api.config;

import java.util.List;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import tn.blocnova.api.security.JwtAuthenticationFilter;

/**
 * API sans session : chaque requête porte son jeton.
 *
 * <p>Pas de cookie, donc pas de CSRF à défendre — la désactivation est un choix
 * argumenté, pas un oubli. Le client est une application React Native servie
 * depuis une autre origine que l'API, ce qui impose CORS.
 */
@Configuration
@EnableMethodSecurity
public class SecurityConfig {

  private final JwtAuthenticationFilter jwtFilter;

  public SecurityConfig(JwtAuthenticationFilter jwtFilter) {
    this.jwtFilter = jwtFilter;
  }

  @Bean
  SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
    return http
        .csrf(csrf -> csrf.disable())
        .cors(cors -> cors.configurationSource(corsSource()))
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(auth -> auth
            .requestMatchers("/api/auth/login", "/api/health").permitAll()
            // /error doit rester ouvert. Quand un contrôleur lève, Tomcat
            // réachemine vers /error ; si ce chemin exige une authentification,
            // la réponse renvoyée est un 401 vide et l'erreur réelle disparaît.
            // Un bug de sérialisation ressemblait ainsi à un échec de connexion,
            // ce qui envoie chercher très loin de la cause.
            .requestMatchers("/error").permitAll()
            // La poignee de main WebSocket : le message diffuse ne porte qu'un
            // identifiant d'alerte, et tout detail se relit par l'API sous les
            // politiques du demandeur. S'abonner ne donne donc acces a rien.
            .requestMatchers("/ws/**").permitAll()
            .anyRequest().authenticated())
        // 401 plutôt qu'une redirection vers un formulaire : le client est une
        // application, pas un navigateur qui suit des redirections.
        .exceptionHandling(e -> e.authenticationEntryPoint(
            new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
        .addFilterBefore(jwtFilter, UsernamePasswordAuthenticationFilter.class)
        .build();
  }

  @Bean
  CorsConfigurationSource corsSource() {
    var config = new CorsConfiguration();
    config.setAllowedOriginPatterns(List.of("*"));
    config.setAllowedMethods(List.of("GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"));
    config.setAllowedHeaders(List.of("Authorization", "Content-Type"));
    var source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", config);
    return source;
  }
}
