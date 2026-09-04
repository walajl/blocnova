package tn.blocnova.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import tn.blocnova.api.security.CurrentUser;
import tn.blocnova.api.security.RlsTemplate;

/**
 * La sécurité survit-elle au passage par Spring ?
 *
 * <p>C'est la seule question qui compte dans cette migration. Si le service se
 * connecte comme propriétaire du schéma, PostgreSQL lui accorde tout, les
 * quarante-huit politiques ne s'appliquent plus, et toute la sécurité du projet
 * retombe silencieusement sur le code Java — sans qu'aucun test ne le signale,
 * puisque les requêtes continuent de fonctionner.
 *
 * <p>Ces assertions échouent dans ce cas précis. Elles ne vérifient pas que le
 * code Java filtre correctement : elles vérifient que <em>la base</em> refuse,
 * ce qui est une garantie d'une autre nature.
 */
@SpringBootTest
class RlsPreservedTest {

  @Autowired RlsTemplate rls;
  @Autowired JdbcTemplate jdbc;

  /**
   * Une intervention à comptage déséquilibré, créée par le test lui-même.
   *
   * <p>Ces assertions visaient l'hystérectomie de démonstration. Elles passaient
   * ou échouaient selon ce qui avait tourné avant : la répétition générale
   * clôture ce cas, et un test de non-régression qui dépend de l'ordre
   * d'exécution ne prouve rien. Le fixture est donc local, et retiré ensuite.
   */
  private String createUnbalancedCase() {
    String id = jdbc.queryForObject("""
        insert into public.interventions
          (patient_id, acte_id, chirurgien_id, date_prevue, statut)
        select (select id from public.patients order by mrn limit 1),
               (select id from public.actes order by code limit 1),
               (select id from public.profiles where role = 'chirurgien' limit 1),
               now(), 'en_cours'
        returning id::text
        """, String.class);

    // 4 ouvertes, 0 restantes, rien de journalisé : quatre unités manquantes.
    jdbc.update("""
        insert into public.intervention_consommables
          (intervention_id, consommable_id, quantite_initiale, quantite_restante)
        select ?::uuid, (select id from public.consommables order by code limit 1), 4, 0
        """, id);
    return id;
  }

  private void dropCase(String id) {
    jdbc.update("delete from public.intervention_consommables where intervention_id = ?::uuid", id);
    jdbc.update("delete from public.interventions where id = ?::uuid", id);
  }


  private String profileId(String role) {
    return jdbc.queryForObject(
        "select id::text from public.profiles where role = ?::public.app_role limit 1",
        String.class, role);
  }

  @Test
  @DisplayName("Un agent de stérilisation ne lit aucun patient à travers Spring")
  void sterilisationAgentSeesNoPatients() {
    var agent = new CurrentUser(profileId("agent_sterilisation"), "agent_sterilisation");

    Integer patients = rls.asUser(agent,
        j -> j.queryForObject("select count(*) from public.patients", Integer.class));

    assertThat(patients)
        .as("la frontière patient tient derrière le service Java")
        .isZero();
  }

  @Test
  @DisplayName("CONTRÔLE POSITIF : le même agent lit bien les plateaux")
  void sterilisationAgentStillSeesTrays() {
    var agent = new CurrentUser(profileId("agent_sterilisation"), "agent_sterilisation");

    Integer trays = rls.asUser(agent,
        j -> j.queryForObject("select count(*) from public.boites", Integer.class));

    // Sans ce contrôle, l'assertion précédente passerait tout aussi bien si la
    // connexion était simplement cassée et ne lisait rien du tout.
    assertThat(trays)
        .as("l'agent garde l'accès complet au monde des plateaux")
        .isPositive();
  }

  @Test
  @DisplayName("Un chirurgien lit les patients : les politiques distinguent bien les rôles")
  void surgeonSeesPatients() {
    var surgeon = new CurrentUser(profileId("chirurgien"), "chirurgien");

    Integer patients = rls.asUser(surgeon,
        j -> j.queryForObject("select count(*) from public.patients", Integer.class));

    assertThat(patients).isPositive();
  }

  @Test
  @DisplayName("Le portillon de clôture tient aussi quand l'appel vient de Spring")
  void closureGateHoldsThroughSpring() {
    var surgeon = new CurrentUser(profileId("chirurgien"), "chirurgien");
    String id = createUnbalancedCase();

    try {
      assertThatThrownBy(() ->
          rls.asUser(surgeon, j -> j.queryForObject(
              "select public.close_intervention(?::uuid)::text", String.class, id)))
          .hasMessageContaining("comptage");
    } finally {
      dropCase(id);
    }
  }

  @Test
  @DisplayName("L'identité ne fuit pas d'une transaction à la suivante")
  void identityDoesNotLeakBetweenRequests() {
    var surgeon = new CurrentUser(profileId("chirurgien"), "chirurgien");
    var agent = new CurrentUser(profileId("agent_sterilisation"), "agent_sterilisation");

    Integer asSurgeon = rls.asUser(surgeon,
        j -> j.queryForObject("select count(*) from public.patients", Integer.class));
    Integer asAgent = rls.asUser(agent,
        j -> j.queryForObject("select count(*) from public.patients", Integer.class));
    Integer asSurgeonAgain = rls.asUser(surgeon,
        j -> j.queryForObject("select count(*) from public.patients", Integer.class));

    // C'est la fuite classique du motif : une connexion rendue au pool en
    // portant encore l'identité précédente. SET LOCAL s'arrête au commit.
    assertThat(asSurgeon).isPositive();
    assertThat(asAgent).isZero();
    assertThat(asSurgeonAgain).isEqualTo(asSurgeon);
  }

  @Test
  @DisplayName("Une requête sans utilisateur n'hérite pas des droits du compte technique")
  void anonymousInheritsNothing() {
    assertThatThrownBy(() ->
        rls.asAnonymous(j -> j.queryForObject("select count(*) from public.patients", Integer.class)))
        .as("anon n'a aucun privilège sur les tables cliniques")
        .isInstanceOf(Exception.class);
  }

  @Test
  @DisplayName("Le programme du jour se lit à travers Spring")
  void dayProgrammeReadable() {
    var panseur = new CurrentUser(profileId("panseur"), "panseur");

    List<Map<String, Object>> rows = rls.asUser(panseur, j -> j.queryForList("""
        select i.id::text, a.libelle, p.nom
          from public.interventions i
          join public.actes a on a.id = i.acte_id
          join public.patients p on p.id = i.patient_id
         where i.date_prevue::date = current_date
         order by i.date_prevue
        """));

    assertThat(rows).as("la liste du jour de démonstration").isNotEmpty();
  }
}
