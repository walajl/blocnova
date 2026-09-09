package tn.blocnova.api.web;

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
            "profile", Map.of(
                "id", a.user().id(),
                "matricule", a.matricule(),
                "role", a.user().role(),
                "service_id", a.serviceId(),
                "actif", true,
                "nom", a.nom(),
                "prenom", a.prenom()))))
        // Un identifiant inconnu et un code erroné donnent la même réponse :
        // l'API ne doit pas confirmer qui travaille dans cet hôpital.
        .orElseGet(() -> ResponseEntity.status(401)
            .body(Map.of("message", "Identifiant ou code invalide.")));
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
