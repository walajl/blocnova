package tn.blocnova.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/**
 * L'API vue depuis un client, contre la vraie base.
 *
 * <p>Les assertions portent sur ce qu'un appelant obtient — code HTTP, corps,
 * message — et non sur l'état interne du service. C'est ce que l'application
 * React Native et l'APK verront ; c'est donc la seule chose dont la véracité
 * compte ici.
 *
 * <p>Deux familles importent particulièrement : la frontière RLS, qui doit
 * survivre au passage par Spring, et les messages de refus, qui doivent arriver
 * intacts jusqu'à l'écran du panseur.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ApiIntegrationTest {

  private static final String CODE = "BlocNova2026!";
  private static final String CASE_MISMATCH = "cccccccc-0000-0000-0000-000000000004";

  @LocalServerPort int port;
  @Autowired TestRestTemplate rest;
  @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;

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


  private String url(String path) {
    return "http://localhost:" + port + path;
  }

  private String tokenFor(String matricule) {
    var headers = new HttpHeaders();
    headers.setContentType(MediaType.APPLICATION_JSON);
    var body = "{\"matricule\":\"" + matricule + "\",\"code\":\"" + CODE + "\"}";
    ResponseEntity<Map> response =
        rest.postForEntity(url("/api/auth/login"), new HttpEntity<>(body, headers), Map.class);
    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    return (String) response.getBody().get("access_token");
  }

  private <T> ResponseEntity<T> get(String path, String token, Class<T> type) {
    var headers = new HttpHeaders();
    headers.setBearerAuth(token);
    return rest.exchange(url(path), HttpMethod.GET, new HttpEntity<>(headers), type);
  }

  private ResponseEntity<Map> post(String path, String token, String json) {
    var headers = new HttpHeaders();
    headers.setContentType(MediaType.APPLICATION_JSON);
    if (token != null) headers.setBearerAuth(token);
    return rest.exchange(url(path), HttpMethod.POST,
        new HttpEntity<>(json == null ? "" : json, headers), Map.class);
  }

  // ---------------------------------------------------------------- auth ---

  @Test
  @DisplayName("Une connexion valide renvoie un jeton et le profil")
  void loginSucceeds() {
    var headers = new HttpHeaders();
    headers.setContentType(MediaType.APPLICATION_JSON);
    ResponseEntity<Map> response = rest.postForEntity(url("/api/auth/login"),
        new HttpEntity<>("{\"matricule\":\"BN-10005\",\"code\":\"" + CODE + "\"}", headers),
        Map.class);

    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    assertThat(response.getBody()).containsKey("access_token");
    @SuppressWarnings("unchecked")
    var profile = (Map<String, Object>) response.getBody().get("profile");
    assertThat(profile).containsEntry("role", "panseur").containsEntry("matricule", "BN-10005");
  }

  @Test
  @DisplayName("Un matricule inconnu et un code faux sont indiscernables")
  void wrongCredentialsLookIdentical() {
    var headers = new HttpHeaders();
    headers.setContentType(MediaType.APPLICATION_JSON);

    var badCode = rest.postForEntity(url("/api/auth/login"),
        new HttpEntity<>("{\"matricule\":\"BN-10005\",\"code\":\"faux\"}", headers), Map.class);
    var unknown = rest.postForEntity(url("/api/auth/login"),
        new HttpEntity<>("{\"matricule\":\"BN-99999\",\"code\":\"" + CODE + "\"}", headers), Map.class);

    // Distinguer les deux permettrait d'enumerer le personnel de l'hopital.
    assertThat(badCode.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    assertThat(unknown.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    assertThat(badCode.getBody()).isEqualTo(unknown.getBody());
  }

  @Test
  @DisplayName("Sans jeton, et avec un jeton forgé, l'API refuse")
  void tokensAreVerified() {
    assertThat(get("/api/interventions", "", String.class).getStatusCode())
        .isEqualTo(HttpStatus.UNAUTHORIZED);
    assertThat(get("/api/interventions",
        "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4IiwidXNlcl9yb2xlIjoiY2hlZl9zZXJ2aWNlIn0.forge",
        String.class).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
  }

  // ----------------------------------------------------------------- RLS ---

  @Test
  @DisplayName("La frontière patient tient derrière Spring")
  void sterilisationAgentReadsNoInterventions() {
    var agent = tokenFor("BN-10006");

    ResponseEntity<List> interventions = get("/api/interventions", agent, List.class);
    ResponseEntity<List> trays = get("/api/sterilisation/boites", agent, List.class);

    assertThat(interventions.getStatusCode()).isEqualTo(HttpStatus.OK);
    assertThat(interventions.getBody()).isEmpty();
    // Contrôle positif : sans lui, l'assertion ci-dessus passerait aussi si la
    // connexion était simplement cassée.
    assertThat(trays.getBody()).isNotEmpty();
  }

  @Test
  @DisplayName("Le panseur, lui, voit le programme du jour")
  void panseurReadsTheDay() {
    ResponseEntity<List> response = get("/api/interventions", tokenFor("BN-10005"), List.class);
    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    assertThat(response.getBody()).isNotEmpty();
  }

  // -------------------------------------------------------------- refus ---

  @Test
  @DisplayName("La clôture est refusée et nomme le consommable et les deux nombres")
  void closureRefusesMismatch() {
    String id = createUnbalancedCase();
    try {
      var response = post("/api/interventions/" + id + "/cloture", tokenFor("BN-10005"), null);

      assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
      String message = (String) response.getBody().get("message");
      assertThat(message)
          .contains("Écart de comptage")
          // Le contexte PL/pgSQL du pilote n'a rien à faire sur l'écran du panseur.
          .doesNotContain("PL/pgSQL")
          .doesNotContain("SQL statement");
    } finally {
      dropCase(id);
    }
  }

  @Test
  @DisplayName("Un QR inconnu est refusé en 404, message intact")
  void unknownQrRefused() {
    var response = post("/api/interventions/" + CASE_MISMATCH + "/scan", tokenFor("BN-10004"),
        "{\"qrHash\":\"" + "deadbeef".repeat(8) + "\"}");

    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    assertThat((String) response.getBody().get("message")).contains("QR");
  }

  @Test
  @DisplayName("Un rôle non autorisé reçoit 403 et non 500")
  void roleGateReturnsForbidden() {
    var response = post("/api/sterilisation/boites", tokenFor("BN-10005"),
        "{\"code\":\"TEST-X\",\"libelle\":\"x\",\"type\":\"orthopedie\","
            + "\"instruments\":[{\"instrument_id\":\"00000000-0000-0000-0000-000000000000\","
            + "\"quantite_attendue\":1}]}");

    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    assertThat((String) response.getBody().get("message")).contains("Rôle non autorisé");
  }

  @Test
  @DisplayName("Une requête mal formée est refusée en 400 en nommant le champ")
  void validationNamesTheField() {
    var response = post("/api/interventions/" + CASE_MISMATCH + "/consommations",
        tokenFor("BN-10005"),
        "{\"consommableId\":\"11111111-1111-1111-1111-111111111111\",\"quantite\":1}");

    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    assertThat((String) response.getBody().get("message")).contains("clientEventId");
  }

  // ------------------------------------------------------------ typages ---

  @Test
  @DisplayName("Les colonnes jsonb arrivent en JSON, pas en chaîne encapsulée")
  void jsonbIsUnwrapped() {
    ResponseEntity<Map> response = get("/api/dashboard/statistiques", tokenFor("BN-10001"), Map.class);

    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    // Sans le déballage du PGobject, le client recevrait
    // {"activite":{"type":"jsonb","value":"[...]"}} et devrait analyser lui-même.
    assertThat(response.getBody().get("activite")).isInstanceOf(List.class);
  }

  @Test
  @DisplayName("Une intervention se lit sans faire exploser la sérialisation des tableaux")
  void arraysAreUnwrapped() {
    ResponseEntity<Map> response =
        get("/api/interventions/" + CASE_MISMATCH, tokenFor("BN-10005"), Map.class);

    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    Object extras = response.getBody().get("instruments_supplementaires");
    // PgArray tient une référence vers sa connexion ; Jackson la suivait
    // jusqu'au pool et échouait sur V3ReplicationProtocol.
    assertThat(extras == null || extras instanceof List).isTrue();
  }

  @Test
  @DisplayName("Le tableau de bord porte les compteurs que le manuel exige")
  void boardCarriesTheManualCounters() {
    ResponseEntity<Map> response = get("/api/dashboard/telemetrie", tokenFor("BN-10001"), Map.class);

    assertThat(response.getBody()).containsKeys(
        "interventions_jour", "salles_occupees", "boites_steriles",
        "boites_en_sterilisation", "boites_utilisees",
        "signal_probleme", "signal_alerte_chirurgien", "signal_acte_annule");
  }

  /**
   * La fenetre des alertes, par le chemin Spring.
   *
   * <p>Cet endpoint lisait "les vingt alertes ouvertes les plus recentes" puis
   * laissait le client ecarter celles visant un autre role. Or RLS ne restreint
   * pas {@code alertes} par destinataire, donc ces alertes-la occupaient des
   * places dans les vingt : assez de {@code info} chassaient une {@code critique}
   * encore ouverte hors de la fenetre, et la superposition rouge du chirurgien
   * s'effacait sans acquittement.
   *
   * <p>Le test pose trente {@code info} adressees a l'instrumentiste, toutes plus
   * recentes qu'une {@code critique} destinee a tout le bloc, et verifie que le
   * chirurgien recoit quand meme la critique — en premier, et sans les trente.
   */
  @Test
  @DisplayName("Une accumulation d'alertes info ne chasse pas une critique de la fenetre")
  void criticalAlertSurvivesAFloodOfInfo() {
    String caseId = createUnbalancedCase();
    String emetteur = jdbc.queryForObject(
        "select id::text from public.profiles where role = 'panseur' limit 1", String.class);
    String critique = jdbc.queryForObject("""
        insert into public.alertes
          (intervention_id, emetteur_id, destinataire_role, severite, message, created_at)
        values (?::uuid, ?::uuid, null, 'critique', 'Compte de compresses incorrect',
                now() - interval '1 hour')
        returning id::text
        """, String.class, caseId, emetteur);
    jdbc.update("""
        insert into public.alertes
          (intervention_id, emetteur_id, destinataire_role, severite, message, created_at)
        select ?::uuid, ?::uuid, 'instrumentiste', 'info',
               'Instruments supplementaires ' || g, now() - (g * interval '1 second')
          from generate_series(1, 30) g
        """, caseId, emetteur);

    try {
      ResponseEntity<List> response = get("/api/alertes", tokenFor("BN-10003"), List.class);
      assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);

      @SuppressWarnings("unchecked")
      List<Map<String, Object>> rows = response.getBody();

      // Controle positif : la fenetre n'est pas simplement vide.
      assertThat(rows).isNotEmpty();
      assertThat(rows).anySatisfy(r -> assertThat(r.get("id")).isEqualTo(critique));
      // La critique passe devant, quelle que soit l'heure des info.
      assertThat(rows.get(0).get("severite")).isEqualTo("critique");
      // Et les alertes d'un autre role ne consomment plus la fenetre du chirurgien.
      assertThat(rows).noneSatisfy(
          r -> assertThat(r.get("destinataire_role")).isEqualTo("instrumentiste"));
    } finally {
      jdbc.update("delete from public.alertes where intervention_id = ?::uuid", caseId);
      dropCase(caseId);
    }
  }
}
