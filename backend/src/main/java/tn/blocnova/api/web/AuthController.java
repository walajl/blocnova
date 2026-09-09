package tn.blocnova.api.web;

import java.util.HashMap;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import tn.blocnova.api.security.CurrentUser;
import tn.blocnova.api.security.JwtService;
import tn.blocnova.api.service.AuthService;

@RestController
@RequestMapping("/api")
public class AuthController {

  private final AuthService auth;
  private final JwtService jwt;

  public AuthController(AuthService auth, JwtService jwt) {
    this.auth = auth;
    this.jwt = jwt;
  }

  public record LoginRequest(@NotBlank String matricule, @NotBlank String code) {}

  @PostMapping("/auth/login")
  public ResponseEntity<Map<String, Object>> login(@Valid @RequestBody LoginRequest body) {
    return auth.authenticate(body.matricule(), body.code())
        .map(a -> ResponseEntity.ok(Map.<String, Object>of(
            "access_token", jwt.issue(a.user(), a.matricule()),
            "token_type", "Bearer",
            "expires_in", jwt.ttlSeconds(),
            "profile", profilePayload(a))))
        // Un identifiant inconnu et un code erroné donnent la même réponse :
        // l'API ne doit pas confirmer qui travaille dans cet hôpital.
        .orElseGet(() -> ResponseEntity.status(401)
            .body(Map.of("message", "Identifiant ou code invalide.")));
  }

  /**
   * Le profil renvoye a la connexion.
   *
   * <p>Construit dans une HashMap et non avec {@code Map.of} : {@code service_id}
   * est nullable au schema, et {@code Map.of} leve une NullPointerException des
   * qu'une valeur est nulle. Un membre du personnel sans service affecte — cas
   * legitime, la colonne l'autorise — aurait donc recu un 500 a la connexion
   * plutot que son profil.
   *
   * <p>{@code actif} vaut true sans etre relu, et c'est exact : {@code
   * AuthService.authenticate()} rend un Optional vide pour un profil desactive,
   * donc une reponse de connexion ne peut decrire qu'un profil actif.
   */
  private static Map<String, Object> profilePayload(AuthService.Authenticated a) {
    Map<String, Object> profile = new HashMap<>();
    profile.put("id", a.user().id());
    profile.put("matricule", a.matricule());
    profile.put("role", a.user().role());
    profile.put("service_id", a.serviceId());
    profile.put("actif", true);
    profile.put("nom", a.nom());
    profile.put("prenom", a.prenom());
    return profile;
  }

  @GetMapping("/health")
  public Map<String, String> health() {
    return Map.of("status", "ok");
  }

  @GetMapping("/auth/me")
  public Map<String, String> me(Authentication authentication) {
    var user = (CurrentUser) authentication.getPrincipal();
    return Map.of("id", user.id(), "role", user.role());
  }
}
