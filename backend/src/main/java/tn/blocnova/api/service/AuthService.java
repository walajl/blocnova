package tn.blocnova.api.service;

import java.util.Map;
import java.util.Optional;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

import tn.blocnova.api.security.CurrentUser;

/**
 * Vérifie un matricule et un code d'accès.
 *
 * <p>C'est la seule opération du service qui s'exécute avec le compte technique
 * plutôt que sous l'identité de l'appelant, et pour une raison structurelle :
 * l'authentification précède l'identité. On ne peut pas demander à PostgreSQL
 * d'appliquer les politiques d'un utilisateur qu'on n'a pas encore reconnu.
 *
 * <p>La requête est donc volontairement étroite : une seule lecture, sur un seul
 * matricule, ne retournant que ce qu'il faut pour vérifier le mot de passe. Tout
 * le reste de l'application passe par {@code RlsTemplate}.
 *
 * <p>Les empreintes sont celles déjà présentes dans {@code auth.users}, en
 * bcrypt. Spring Security les vérifie telles quelles : aucune migration de
 * comptes, et les deux chemins d'authentification restent utilisables en
 * parallèle pendant la bascule.
 */
@Service
public class AuthService {

  private final JdbcTemplate jdbc;
  private final BCryptPasswordEncoder bcrypt = new BCryptPasswordEncoder();

  public AuthService(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public record Authenticated(CurrentUser user, String matricule, String nom, String prenom, String serviceId) {}

  public Optional<Authenticated> authenticate(String matricule, String code) {
    if (matricule == null || code == null) return Optional.empty();

    Map<String, Object> row;
    try {
      row = jdbc.queryForMap("""
          select p.id::text as id,
                 p.role::text as role,
                 p.service_id::text as service_id,
                 p.matricule,
                 p.nom,
                 p.prenom,
                 p.actif,
                 u.encrypted_password
            from public.profiles p
            join auth.users u on u.id = p.id
           where upper(p.matricule) = upper(?)
          """, matricule.trim());
    } catch (EmptyResultDataAccessException notFound) {
      // Même réponse qu'un mot de passe faux : un matricule inconnu ne doit pas
      // se distinguer d'un code erroné, sinon l'API confirme qui travaille ici.
      return Optional.empty();
    } catch (org.springframework.dao.IncorrectResultSizeDataAccessException ambiguous) {
      // Le parent doit venir après l'enfant : EmptyResultDataAccessException
      // hérite de celle-ci, et l'inverse rend la première branche inatteignable.
      //
      // matricule est unique en respectant la casse, mais la recherche compare
      // en majuscules : deux variantes de casse rendraient deux lignes et une
      // 500, ce qui distinguerait ce compte des autres — précisément ce que
      // l'indiscernabilité cherche à éviter.
      return Optional.empty();
    }

    if (!Boolean.TRUE.equals(row.get("actif"))) return Optional.empty();

    String hash = (String) row.get("encrypted_password");
    if (hash == null || !bcrypt.matches(code, hash)) return Optional.empty();

    var user = new CurrentUser((String) row.get("id"), (String) row.get("role"));
    return Optional.of(new Authenticated(
        user,
        (String) row.get("matricule"),
        (String) row.get("nom"),
        (String) row.get("prenom"),
        (String) row.get("service_id")));
  }
}
