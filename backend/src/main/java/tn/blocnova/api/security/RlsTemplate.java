package tn.blocnova.api.security;

import java.util.function.Function;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Exécute une requête <em>au nom de l'utilisateur connecté</em>.
 *
 * <p>C'est la pièce qui décide si ce projet garde sa sécurité ou la perd.
 *
 * <p>Un back-end classique se connecte à la base avec un seul compte technique,
 * souvent propriétaire du schéma. PostgreSQL lui accorde alors tout, et les
 * quarante-huit politiques RLS écrites dans la base ne s'appliquent plus à
 * personne : toute la sécurité retombe sur le code Java. Une méthode de service
 * où l'on oublie un contrôle devient une fuite de données.
 *
 * <p>Ici, chaque transaction commence par annoncer qui pose la question :
 *
 * <pre>
 *   SET LOCAL ROLE authenticated;
 *   SELECT set_config('request.jwt.claims', '{"sub":"…","user_role":"panseur"}', true);
 * </pre>
 *
 * <p>À partir de là, PostgreSQL applique ses propres politiques exactement comme
 * lorsque l'application appelle PostgREST directement. Un agent de stérilisation
 * ne lit aucun patient parce que la base refuse, pas parce que le service Java a
 * pensé à filtrer. Le contrôleur peut être buggé : la ligne ne sortira pas.
 *
 * <p>{@code SET LOCAL} et le troisième argument {@code true} de
 * {@code set_config} limitent la portée à la transaction courante. Le réglage
 * disparaît au commit, donc la connexion rendue au pool ne porte jamais
 * l'identité de la requête précédente — c'est la fuite classique de ce motif.
 */
@Component
public class RlsTemplate {

  private final JdbcTemplate jdbc;

  public RlsTemplate(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /**
   * Ouvre une transaction, y installe l'identité de l'appelant, puis exécute le
   * travail demandé.
   *
   * <p>{@code Propagation.REQUIRES_NEW} garantit qu'on ne réutilise pas une
   * transaction déjà ouverte pour un autre utilisateur.
   */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public <T> T asUser(CurrentUser user, Function<JdbcTemplate, T> work) {
    jdbc.execute("SET LOCAL ROLE authenticated");
    jdbc.queryForObject("SELECT set_config('request.jwt.claims', ?::text, true)",
        String.class, user.toClaimsJson());
    return work.apply(jdbc);
  }

  /**
   * Variante sans identité, pour les rares requêtes qui ne dépendent d'aucun
   * utilisateur (santé de l'application, catalogues publics).
   *
   * <p>Le rôle reste {@code anon} : une requête sans utilisateur ne doit pas
   * hériter des droits du compte technique.
   */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public <T> T asAnonymous(Function<JdbcTemplate, T> work) {
    jdbc.execute("SET LOCAL ROLE anon");
    return work.apply(jdbc);
  }
}
