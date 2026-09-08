package tn.blocnova.api.service;

import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;

import tn.blocnova.api.security.CurrentUser;
import tn.blocnova.api.security.RlsTemplate;

/**
 * Le monde des plateaux : composition, vérification, cycles d'autoclave.
 *
 * <p>C'est le domaine qu'un agent de stérilisation voit entièrement et dont les
 * politiques l'empêchent de sortir : il lit toutes les boîtes et aucun patient.
 * La séparation n'est pas faite ici mais en base, et c'est ce qui la rend vraie
 * quel que soit le chemin d'appel.
 */
@Service
public class SterilisationService {

  private final RlsTemplate rls;

  public SterilisationService(RlsTemplate rls) {
    this.rls = rls;
  }

  public List<Map<String, Object>> boites(CurrentUser user, String statut) {
    return rls.asUser(user, j -> j.queryForList("""
        select b.id::text, b.code, b.libelle, b.type::text, b.qr_hash, b.numero_lot, b.statut::text, b.date_sterilisation, b.date_expiration, b.cycle_count
          from public.boites b
         where (?::text is null or b.statut = ?::public.box_status)
         order by b.code
        """, statut, statut));
  }

  public Map<String, Object> boite(CurrentUser user, String id) {
    return rls.asUser(user, j -> j.queryForMap("""
        select b.id::text, b.code, b.libelle, b.type::text, b.qr_hash, b.numero_lot, b.statut::text, b.date_sterilisation, b.date_expiration, b.cycle_count from public.boites b where b.id = ?::uuid
        """, id));
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> asObject(Map<String, Object> row) {
    return new com.fasterxml.jackson.databind.ObjectMapper()
        .convertValue(row.get("ligne"), Map.class);
  }

  public List<Map<String, Object>> composition(CurrentUser user, String id) {
    return rls.asUser(user, j -> j.queryForList("""
        select json_build_object(
                 'instrument_id', bi.instrument_id,
                 'quantite_attendue', bi.quantite_attendue,
                 'instrument', json_build_object(
                   'id', i.id, 'code', i.code, 'libelle', i.libelle,
                   'categorie', i.categorie)
               ) as ligne
          from public.boite_instruments bi
          join public.instruments i on i.id = bi.instrument_id
         where bi.boite_id = ?::uuid
         order by i.libelle
        """, id)).stream().map(SterilisationService::asObject).toList();
  }

  public List<Map<String, Object>> instruments(CurrentUser user) {
    return rls.asUser(user, j -> j.queryForList(
        "select id::text, code, libelle, categorie from public.instruments order by libelle"));
  }

  /** Compose une boîte et lui attribue un QR. Une seule fois, comme le veut le manuel. */
  public Map<String, Object> creer(CurrentUser user, String code, String libelle,
      String type, String instrumentsJson) {
    return rls.asUser(user, j -> j.queryForMap(
        "select * from public.creer_boite(?, ?, ?, ?::jsonb)",
        code, libelle, type, instrumentsJson));
  }

  /**
   * Enregistre une passe de vérification.
   *
   * <p>La complétude est décidée en base depuis la composition enregistrée, pas
   * depuis ce que le client envoie : un appelant qui omet un instrument ne peut
   * pas faire passer la boîte pour complète.
   */
  public Map<String, Object> verifier(CurrentUser user, String boiteId, String phase,
      String lignesJson, String commentaire) {
    return rls.asUser(user, j -> j.queryForMap(
        "select * from public.verifier_boite(?::uuid, ?::public.verif_phase, ?::jsonb, ?)",
        boiteId, phase, lignesJson, commentaire));
  }

  public List<Map<String, Object>> autoclaves(CurrentUser user) {
    return rls.asUser(user, j -> j.queryForList(
        "select id::text, code, modele, actif from public.autoclaves where actif order by code"));
  }

  public List<Map<String, Object>> cycles(CurrentUser user) {
    return rls.asUser(user, j -> j.queryForList("""
        select c.id::text, c.autoclave_id::text, c.debut, c.fin, c.statut::text,
               c.temperature_c, c.pression_bar,
               c.validation_physico_chimique, c.test_biologique,
               -- La duree etait ecrite au lancement et relue nulle part.
               c.duree_min
          from public.cycles_autoclave c
         order by c.debut desc
         limit 50
        """));
  }

  /**
   * Ouvre un cycle. La durée est saisie au lancement, comme le veut le manuel :
   * c'est l'instrumentiste qui met le temps de cycle.
   */
  public Map<String, Object> demarrerCycle(CurrentUser user, String autoclaveId,
      String[] boiteIds, Integer dureeMin) {
    return rls.asUser(user, j -> j.queryForMap(
        "select * from public.demarrer_cycle(?::uuid, ?::uuid[], ?::integer)",
        autoclaveId, "{" + String.join(",", boiteIds) + "}", dureeMin));
  }

  /** Clôt un cycle. Un indicateur biologique en échec condamne les plateaux. */
  public Map<String, Object> cloturerCycle(CurrentUser user, String cycleId,
      boolean physico, boolean biologique, Double temperature, Double pression,
      String commentaire) {
    return rls.asUser(user, j -> j.queryForMap(
        "select * from public.cloturer_cycle(?::uuid, ?, ?, ?::numeric, ?::numeric, ?)",
        cycleId, physico, biologique, temperature, pression, commentaire));
  }
}
