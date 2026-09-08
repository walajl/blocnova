package tn.blocnova.api.web;

import java.util.List;
import java.util.Map;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import tn.blocnova.api.security.CurrentUser;
import tn.blocnova.api.service.SterilisationService;

@RestController
@RequestMapping("/api/sterilisation")
public class SterilisationController {

  private final SterilisationService service;
  private final ObjectMapper json = new ObjectMapper();

  public SterilisationController(SterilisationService service) {
    this.service = service;
  }

  @GetMapping("/boites")
  public List<Map<String, Object>> boites(@AuthenticationPrincipal CurrentUser user,
      @RequestParam(required = false) String statut) {
    return service.boites(user, statut);
  }

  @GetMapping("/boites/{id}")
  public Map<String, Object> boite(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id) {
    return service.boite(user, id);
  }

  @GetMapping("/boites/{id}/composition")
  public List<Map<String, Object>> composition(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id) {
    return service.composition(user, id);
  }

  @GetMapping("/instruments")
  public List<Map<String, Object>> instruments(@AuthenticationPrincipal CurrentUser user) {
    return service.instruments(user);
  }

  public record InstrumentLigne(@NotBlank String instrument_id, @Min(1) int quantite_attendue) {}

  public record CreerBoiteRequest(
      @NotBlank String code, @NotBlank String libelle, @NotBlank String type,
      @NotEmpty List<InstrumentLigne> instruments) {}

  @PostMapping("/boites")
  public Map<String, Object> creer(@AuthenticationPrincipal CurrentUser user,
      @Valid @RequestBody CreerBoiteRequest body) throws Exception {
    return service.creer(user, body.code(), body.libelle(), body.type(),
        json.writeValueAsString(body.instruments()));
  }

  public record VerificationLigne(@NotBlank String instrument_id, @Min(0) int quantite_constatee) {}

  public record VerificationRequest(
      @NotBlank String phase, @NotEmpty List<VerificationLigne> lignes, String commentaire) {}

  @PostMapping("/boites/{id}/verification")
  public Map<String, Object> verifier(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id, @Valid @RequestBody VerificationRequest body) throws Exception {
    return service.verifier(user, id, body.phase(),
        json.writeValueAsString(body.lignes()), body.commentaire());
  }

  @GetMapping("/autoclaves")
  public List<Map<String, Object>> autoclaves(@AuthenticationPrincipal CurrentUser user) {
    return service.autoclaves(user);
  }

  @GetMapping("/cycles")
  public List<Map<String, Object>> cycles(@AuthenticationPrincipal CurrentUser user) {
    return service.cycles(user);
  }

  public record DemarrerCycleRequest(
      @NotBlank String autoclaveId, @NotEmpty List<String> boiteIds, Integer dureeMin) {}

  @PostMapping("/cycles")
  public Map<String, Object> demarrer(@AuthenticationPrincipal CurrentUser user,
      @Valid @RequestBody DemarrerCycleRequest body) {
    return service.demarrerCycle(user, body.autoclaveId(),
        body.boiteIds().toArray(String[]::new), body.dureeMin());
  }

  public record CloturerCycleRequest(
      boolean physico, boolean biologique,
      Double temperature, Double pression, String commentaire) {}

  @PostMapping("/cycles/{id}/cloture")
  public Map<String, Object> cloturerCycle(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id, @Valid @RequestBody CloturerCycleRequest body) {
    return service.cloturerCycle(user, id, body.physico(), body.biologique(),
        body.temperature(), body.pression(), body.commentaire());
  }
}
