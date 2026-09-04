package tn.blocnova.api;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Couche service devant PostgreSQL.
 *
 * <p>Le schéma, les politiques RLS et les fonctions de sécurité restent la
 * référence : ce service les expose, il ne les remplace pas.
 */
@SpringBootApplication
public class BlocNovaApplication {
  public static void main(String[] args) {
    SpringApplication.run(BlocNovaApplication.class, args);
  }
}
