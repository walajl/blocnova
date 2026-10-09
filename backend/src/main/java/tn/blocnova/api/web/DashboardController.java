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

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import tn.blocnova.api.security.CurrentUser;
import tn.blocnova.api.security.RlsTemplate;

/**
 * Télémétrie, statistiques, alertes, rappel sanitaire, compte-rendu.
 *
 * <p>Les fonctions appelées ici sont toutes {@code security invoker} : chaque
 * rôle obtient les chiffres que ses politiques lui permettent de voir. Un agent
 * de stérilisation reçoit ses compteurs de plateaux avec des zéros dans les
 * colonnes cliniques, plutôt qu'une vue privilégiée du bloc.
 */
@RestController
@RequestMapping("/api")
public class DashboardController {

  private final RlsTemplate rls;

  public DashboardController(RlsTemplate rls) {
    this.rls = rls;
  }

  @GetMapping("/dashboard/telemetrie")
  public Map<String, Object> telemetrie(@AuthenticationPrincipal CurrentUser user) {
    return rls.asUser(user, j -> j.queryForMap("select * from public.tableau_de_bord()"));
  }

  @GetMapping("/dashboard/statistiques")
  public Map<String, Object> statistiques(@AuthenticationPrincipal CurrentUser user,
      @RequestParam(defaultValue = "14") int jours) {
    return rls.asUser(user, j -> j.queryForMap("select * from public.statistiques_bloc(?)", jours));
  }

  /**
   * Les alertes ouvertes qui concernent l'appelant.
   *
   * <p>La requete vivait ici, et une copie presque identique vivait dans le
   * client TypeScript : toutes deux lisaient les vingt alertes ouvertes les plus
   * recentes puis filtraient par role dans l'application. Or RLS ne restreint
   * pas {@code alertes} par destinataire — un chirurgien voit bien une alerte
   * adressee a l'instrumentiste — donc ces alertes-la occupaient une place dans
   * ses vingt. Assez de recommandations {@code info} suffisaient a faire sortir
   * de la fenetre une alerte {@code critique} encore ouverte, et la
   * superposition rouge du chirurgien disparaissait sans acquittement.
   *
   * <p>La regle est donc passee dans la base, ou les deux chemins la partagent :
   * {@code alertes_ouvertes()} filtre par destinataire et trie par severite
   * decroissante avant la date, si bien qu'aucune accumulation ne peut chasser
   * une critique. La fonction est {@code security invoker} : RLS s'applique
   * toujours avec l'identite posee par {@link RlsTemplate}.
   */
  @GetMapping("/alertes")
  public List<Map<String, Object>> alertes(@AuthenticationPrincipal CurrentUser user) {
    return rls.asUser(user, j -> j.queryForList("""
        select id::text, intervention_id::text, severite::text, message,
               created_at, acquittee_at, destinataire_role::text, personnelle
          from public.alertes_ouvertes(50)
        """));
  }

  /**
   * Acquitte une alerte. Il n'existe pas de fonction dediee : la politique RLS
   * sur alertes decide seule qui peut le faire, et c'est suffisant — acquitter
   * ne porte aucun invariant a proteger, contrairement a la cloture.
   */
  @PostMapping("/alertes/{id}/acquittement")
  public Map<String, Object> acquitter(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id) {
    return rls.asUser(user, j -> {
      int touchees = j.update("update public.alertes set acquittee_at = now() "
          + "where id = ?::uuid and acquittee_at is null", id);

      // Le nombre de lignes touchees etait ignore. Si RLS ecarte la ligne en
      // ecriture tout en la laissant lisible — ce qui etait exactement le cas de
      // l'agent de sterilisation avant la politique d'acquittement — la mise a
      // jour ne faisait rien, la relecture reussissait, et l'API repondait 200
      // avec une alerte toujours ouverte. Un acquittement qui n'acquitte pas ne
      // doit pas ressembler a un succes.
      if (touchees == 0) {
        Map<String, Object> deja = j.queryForMap(
            "select id::text, acquittee_at from public.alertes where id = ?::uuid", id);
        if (deja.get("acquittee_at") == null) {
          throw new org.springframework.dao.PermissionDeniedDataAccessException(
              "Acquittement refuse pour cette alerte.", null);
        }
        // Deja acquittee : l'operation est idempotente, on rend l'etat courant.
        return deja;
      }

      return j.queryForMap("select id::text, acquittee_at from public.alertes where id = ?::uuid", id);
    });
  }

  /** Les cycles non conformes, avec le nombre de patients exposés par cycle. */
  @GetMapping("/rappel/cycles")
  public List<Map<String, Object>> cyclesNonConformes(@AuthenticationPrincipal CurrentUser user) {
    return rls.asUser(user, j -> j.queryForList("select * from public.cycles_non_conformes()"));
  }

  /**
   * Les patients exposés à un cycle donné.
   *
   * <p>L'exposition s'arrête au retraitement de chaque plateau : sans cette
   * borne la requête renvoyait 484 patients au lieu de 5, ce qui aurait rendu
   * un rappel sanitaire ingérable et donc inutilisé.
   */
  @GetMapping("/rappel/cycles/{id}/patients")
  public List<Map<String, Object>> patientsExposes(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id) {
    return rls.asUser(user, j -> j.queryForList(
        "select * from public.patients_exposes_au_cycle(?::uuid)", id));
  }

  @GetMapping("/interventions/{id}/compte-rendu")
  public Map<String, Object> compteRendu(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id) {
    return rls.asUser(user, j -> j.queryForMap(
        "select public.assembler_compte_rendu(?::uuid) as contenu", id));
  }

  /** L'état de signature, pour savoir si l'écran doit encore proposer de signer. */
  @GetMapping("/interventions/{id}/compte-rendu/signature")
  public Map<String, Object> signature(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id) {
    var rows = rls.asUser(user, j -> j.queryForList(
        "select valide_at, valide_par::text from public.comptes_rendus where intervention_id = ?::uuid",
        id));
    // Une intervention sans compte-rendu n'est pas une erreur : c'est le cas
    // normal avant que le chirurgien n'ouvre l'écran.
    return rows.isEmpty()
        ? new java.util.HashMap<>(Map.of())
        : new java.util.HashMap<>(rows.get(0));
  }

  public record SignatureRequest(@NotBlank String contenu) {}

  /** Signe le compte-rendu. La base impose que la signature nomme le signataire. */
  @PostMapping("/interventions/{id}/compte-rendu/signature")
  public Map<String, Object> signer(@AuthenticationPrincipal CurrentUser user,
      @PathVariable String id, @Valid @RequestBody SignatureRequest body) {
    return rls.asUser(user, j -> j.queryForMap(
        "select * from public.valider_compte_rendu(?::uuid, ?::jsonb)", id, body.contenu()));
  }

  @GetMapping("/supervision/salles")
  public List<Map<String, Object>> salles(@AuthenticationPrincipal CurrentUser user) {
    return rls.asUser(user, j -> j.queryForList("""
        select s.id::text, s.code, s.nom,
               -- Le statut est dérivé des interventions en cours, jamais recopié :
               -- une colonne statut stockée dérive dès qu'une écriture est manquée.
               case when exists (
                 select 1 from public.interventions i
                  where i.salle_id = s.id and i.statut = 'en_cours'
               ) then 'occupee' else 'libre' end as statut
          from public.salles s
         order by s.code
        """));
  }
}
