package tn.blocnova.api.web;

import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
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
import tn.blocnova.api.security.CurrentUser;
import tn.blocnova.api.service.InterventionService;

/**
 * Le circuit opératoire, de la liste du jour à la clôture.
 *
 * <p>Aucune règle métier ici : les contrôleurs valident la forme de la requête
 * et délèguent. Ce qui décide reste en base, où cela s'applique quel que soit
 * l'appelant.
 */
@RestController
@RequestMapping("/api")
public class InterventionController {

  private final InterventionService service;
  private final ObjectMapper json = new ObjectMapper();

  public InterventionController(InterventionService service) {
    this.service = service;
  }

  @GetMapping("/interventions")
  public List<Map<String, Object>> duJour(@AuthenticationPrincipal CurrentUser user,
      @RequestParam(required = false) String date) {
    return service.duJour(user, date);
  }

  @GetMapping("/interventions/{id}")
  public Map<String, Object> byId(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id) {
    return service.byId(user, id);
  }

  @GetMapping("/interventions/{id}/boites")
  public List<Map<String, Object>> boites(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id) {
    return service.boites(user, id);
  }

  public record ScanRequest(@NotBlank String qrHash) {}

  @PostMapping("/interventions/{id}/scan")
  public Map<String, Object> scan(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id, @Valid @RequestBody ScanRequest body) {
    return service.scanner(user, id, body.qrHash());
  }

  public record ChecklistRequest(
      @NotBlank String phase,
      boolean salle_prete, boolean instrumentiste_prete, boolean probleme,
      boolean alerte_chirurgien, boolean acte_annule, boolean rien_a_signaler,
      String commentaire) {}

  @PostMapping("/interventions/{id}/checklist")
  public ResponseEntity<Void> checklist(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id, @Valid @RequestBody ChecklistRequest body) {
    service.checklist(user, id, Map.of(
        "phase", body.phase(),
        "salle_prete", body.salle_prete(),
        "instrumentiste_prete", body.instrumentiste_prete(),
        "probleme", body.probleme(),
        "alerte_chirurgien", body.alerte_chirurgien(),
        "acte_annule", body.acte_annule(),
        "rien_a_signaler", body.rien_a_signaler()), body.commentaire());
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/interventions/{id}/consommables")
  public List<Map<String, Object>> consommables(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id) {
    return service.consommables(user, id);
  }

  public record LigneDeclaree(@NotBlank String consommable_id, @Min(0) int quantite_initiale) {}

  @PostMapping("/interventions/{id}/consommables")
  public ResponseEntity<Void> declarer(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id, @Valid @RequestBody List<LigneDeclaree> lignes) throws Exception {
    service.declarer(user, id, json.writeValueAsString(lignes));
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/interventions/{id}/consommations")
  public List<Map<String, Object>> consommations(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id) {
    return service.consommations(user, id);
  }

  public record ConsommationRequest(
      @NotBlank String consommableId,
      @Min(1) int quantite,
      @NotBlank String clientEventId) {}

  @PostMapping("/interventions/{id}/consommations")
  public Map<String, Object> consommer(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id, @Valid @RequestBody ConsommationRequest body) {
    int total = service.consommer(user, id, body.consommableId(), body.quantite(), body.clientEventId());
    return Map.of("total", total);
  }

  public record LigneComptee(@NotBlank String consommable_id, @Min(0) int quantite_restante) {}

  @PostMapping("/interventions/{id}/comptage")
  public ResponseEntity<Void> comptage(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id, @Valid @RequestBody List<LigneComptee> lignes) throws Exception {
    service.comptageFinal(user, id, json.writeValueAsString(lignes));
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/interventions/{id}/evaluation")
  public List<Map<String, Object>> evaluation(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id) {
    return service.evaluation(user, id);
  }

  /**
   * Clôture. Un écart de comptage remonte en 400 avec le message de la base,
   * qui nomme le consommable et les deux nombres — c'est ce que le panseur lit.
   */
  @PostMapping("/interventions/{id}/cloture")
  public Map<String, Object> cloturer(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id) {
    return service.cloturer(user, id);
  }

  public record StatutRequest(@NotBlank String statut) {}

  @PatchMapping("/interventions/{id}/statut")
  public ResponseEntity<Void> statut(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id, @Valid @RequestBody StatutRequest body) {
    service.statut(user, id, body.statut());
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/consommables")
  public List<Map<String, Object>> catalogue(@AuthenticationPrincipal CurrentUser user) {
    return service.catalogue(user);
  }
}
