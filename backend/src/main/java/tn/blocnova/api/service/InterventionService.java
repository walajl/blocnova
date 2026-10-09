package tn.blocnova.api.service;

import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;

import tn.blocnova.api.security.CurrentUser;
import tn.blocnova.api.security.RlsTemplate;

/**
 * Le circuit opératoire : liste du jour, scan des plateaux, comptage, clôture.
 *
 * <p>Les méthodes sont volontairement minces. Les règles — une boîte non stérile
 * refusée, un comptage qui ne réconcilie pas, une checklist manquante — sont
 * dans les fonctions PL/pgSQL appelées ici, et non réécrites en Java. Les
 * dupliquer donnerait deux vérités à maintenir, dont une seule s'applique quand
 * la base est sollicitée par un autre chemin.
 *
 * <p>Chaque appel passe par {@link RlsTemplate}, donc PostgreSQL applique en
 * plus ses politiques pour l'utilisateur courant. Un panseur ne voit pas les
 * interventions d'un service auquel il n'appartient pas, même si ce service
 * oubliait de filtrer.
 */
@Service
public class InterventionService {

  private final RlsTemplate rls;

  public InterventionService(RlsTemplate rls) {
    this.rls = rls;
  }

  /** Le programme du jour, tel que l'affiche l'écran d'accueil du bloc. */
  public List<Map<String, Object>> duJour(CurrentUser user, String isoDate) {
    return rls.asUser(user, j -> j.queryForList("""
    select json_build_object(
             'id', i.id,
             'date_prevue', i.date_prevue,
             'heure_debut', i.heure_debut,
             'heure_fin', i.heure_fin,
             'statut', i.statut,
             'urgence', i.urgence,
             'score_asa', i.score_asa,
             'position_patient', i.position_patient,
             'instruments_supplementaires', i.instruments_supplementaires,
             'chirurgien_id', i.chirurgien_id,
             'patient', json_build_object(
               'id', p.id, 'mrn', p.mrn, 'nom', p.nom, 'prenom', p.prenom,
               'date_naissance', p.date_naissance, 'allergies', p.allergies),
             'acte', json_build_object(
               'id', a.id, 'code', a.code, 'libelle', a.libelle,
               'duree_estimee_min', a.duree_estimee_min),
             'salle', case when s.id is null then null
                      else json_build_object('id', s.id, 'code', s.code) end
           ) as intervention
      from public.interventions i
      join public.actes a    on a.id = i.acte_id
      join public.patients p on p.id = i.patient_id
      left join public.salles s on s.id = i.salle_id
     where i.date_prevue::date = coalesce(?::date, current_date)
     order by i.date_prevue
    """, isoDate)).stream().map(row -> asObject(row.get("intervention"))).toList();
  }

  public Map<String, Object> byId(CurrentUser user, String id) {
    var row = rls.asUser(user, j -> j.queryForMap("""
    select json_build_object(
             'id', i.id,
             'date_prevue', i.date_prevue,
             'heure_debut', i.heure_debut,
             'heure_fin', i.heure_fin,
             'statut', i.statut,
             'urgence', i.urgence,
             'score_asa', i.score_asa,
             'position_patient', i.position_patient,
             'instruments_supplementaires', i.instruments_supplementaires,
             'chirurgien_id', i.chirurgien_id,
             'patient', json_build_object(
               'id', p.id, 'mrn', p.mrn, 'nom', p.nom, 'prenom', p.prenom,
               'date_naissance', p.date_naissance, 'allergies', p.allergies),
             'acte', json_build_object(
               'id', a.id, 'code', a.code, 'libelle', a.libelle,
               'duree_estimee_min', a.duree_estimee_min),
             'salle', case when s.id is null then null
                      else json_build_object('id', s.id, 'code', s.code) end
           ) as intervention
      from public.interventions i
      join public.actes a    on a.id = i.acte_id
      join public.patients p on p.id = i.patient_id
      left join public.salles s on s.id = i.salle_id
     where i.id = ?::uuid
    """, id));
    return asObject(row.get("intervention"));
  }

  /**
   * Le JSON construit par PostgreSQL arrive déjà déplié en arbre Jackson par le
   * row mapper ; il ne reste qu'à le présenter comme une Map.
   */
  @SuppressWarnings("unchecked")
  private static Map<String, Object> asObject(Object node) {
    return new com.fasterxml.jackson.databind.ObjectMapper().convertValue(node, Map.class);
  }

  public List<Map<String, Object>> boites(CurrentUser user, String id) {
    return rls.asUser(user, j -> j.queryForList("""
        select json_build_object(
                 'boite_id', ib.boite_id,
                 'scanne_at', ib.scanne_at,
                 'sterilite_confirmee', ib.sterilite_confirmee,
                 'boite', json_build_object(
                   'code', b.code, 'libelle', b.libelle,
                   'date_expiration', b.date_expiration)
               ) as ligne
          from public.intervention_boites ib
          join public.boites b on b.id = ib.boite_id
         where ib.intervention_id = ?::uuid
         order by ib.scanne_at
        """, id)).stream().map(row -> asObject(row.get("ligne"))).toList();
  }

  /**
   * Scanne un plateau dans l'intervention.
   *
   * <p>Prend la charge brute du QR, jamais un code de boîte. Le serveur refuse
   * tout ce qui n'est pas prouvablement stérile, donc un refus ici est une
   * constatation clinique et son message doit remonter tel quel.
   */
  public Map<String, Object> scanner(CurrentUser user, String id, String qrHash) {
    return rls.asUser(user, j -> j.queryForMap(
        "select * from public.scanner_boite_intervention(?::uuid, ?)", id, qrHash));
  }

  public void checklist(CurrentUser user, String id, Map<String, Object> flags, String commentaire) {
    rls.asUser(user, j -> j.queryForObject("""
        select public.enregistrer_checklist(
          ?::uuid, ?::public.verif_phase, ?, ?, ?, ?, ?, ?, ?)::text
        """, String.class,
        id,
        flags.get("phase"),
        bool(flags.get("salle_prete")),
        bool(flags.get("instrumentiste_prete")),
        bool(flags.get("probleme")),
        bool(flags.get("alerte_chirurgien")),
        bool(flags.get("acte_annule")),
        bool(flags.get("rien_a_signaler")),
        commentaire));
  }

  public List<Map<String, Object>> consommables(CurrentUser user, String id) {
    return rls.asUser(user, j -> j.queryForList("""
        select json_build_object(
                 'id', ic.id,
                 'consommable_id', ic.consommable_id,
                 'quantite_initiale', ic.quantite_initiale,
                 'quantite_restante', ic.quantite_restante,
                'quantite_sur_table', ic.quantite_sur_table,
                 'quantite_utilisee', ic.quantite_utilisee,
                 'consommable', json_build_object(
                   'id', c.id, 'code', c.code, 'libelle', c.libelle,
                   'type', c.type, 'unite', c.unite)
               ) as ligne
          from public.intervention_consommables ic
          join public.consommables c on c.id = ic.consommable_id
         where ic.intervention_id = ?::uuid
         order by c.libelle
        """, id)).stream().map(row -> asObject(row.get("ligne"))).toList();
  }

  /**
   * Déclare les consommables ouverts.
   *
   * <p>{@code declarer_consommables} renvoie SETOF : une ligne par consommable.
   * Lue avec queryForObject, elle levait dès le deuxième — et une intervention
   * réelle en compte trois. Le cas de démonstration n'en a qu'un, ce qui a
   * masqué la panne dans tous les tests.
   */
  public void declarer(CurrentUser user, String id, String lignesJson) {
    rls.asUser(user, j -> j.queryForList(
        "select * from public.declarer_consommables(?::uuid, ?::jsonb)", id, lignesJson));
  }

  public List<Map<String, Object>> consommations(CurrentUser user, String id) {
    return rls.asUser(user, j -> j.queryForList("""
        select id::text, consommable_id::text, quantite, enregistre_at
          from public.intervention_consommations
         where intervention_id = ?::uuid
         order by enregistre_at desc
        """, id));
  }

  /**
   * Journalise une unité consommée et renvoie le total courant.
   *
   * <p>{@code clientEventId} vient du téléphone : c'est la clé d'idempotence qui
   * rend une reprise après coupure sûre. Deux envois du même identifiant
   * comptent une fois.
   */
  public Integer consommer(CurrentUser user, String id, String consommableId,
      int quantite, String clientEventId) {
    return rls.asUser(user, j -> j.queryForObject(
        "select public.enregistrer_consommation(?::uuid, ?::uuid, ?, ?::uuid)",
        Integer.class, id, consommableId, quantite, clientEventId));
  }

  /**
   * Enregistre le comptage final. SETOF également, et sur le chemin le plus
   * lourd de conséquences : la clôture était ensuite refusée pour des comptages
   * que le panseur avait bel et bien saisis.
   */
  public void comptageFinal(CurrentUser user, String id, String lignesJson) {
    rls.asUser(user, j -> j.queryForList(
        "select * from public.enregistrer_comptage_final(?::uuid, ?::jsonb)", id, lignesJson));
  }

  /** L'avis du filet de sécurité. Consultatif : il ne bloque jamais la clôture. */
  public List<Map<String, Object>> evaluation(CurrentUser user, String id) {
    return rls.asUser(user, j -> j.queryForList(
        "select * from public.evaluer_comptage(?::uuid)", id));
  }

  /** Clôture. Lève si les deux comptages divergent — c'est le but. */
  public Map<String, Object> cloturer(CurrentUser user, String id) {
    return rls.asUser(user, j -> j.queryForMap(
        "select * from public.close_intervention(?::uuid)", id));
  }

  public void statut(CurrentUser user, String id, String statut) {
    // Une politique RLS filtre plutôt qu'elle ne lève : un UPDATE qui ne touche
    // aucune ligne rendait 204, donc « c'est fait », pour une intervention que
    // l'appelant n'a pas le droit de modifier ou qui n'existe pas.
    Integer touched = rls.asUser(user, j -> j.update("""
        update public.interventions
           set statut = ?::public.intervention_status,
               heure_debut = case when ?::text = 'en_cours' then coalesce(heure_debut, now())
                                  else heure_debut end
         where id = ?::uuid
        """, statut, statut, id));

    if (touched == null || touched == 0) {
      throw new org.springframework.dao.EmptyResultDataAccessException(
          "Intervention introuvable ou non modifiable.", 1);
    }
  }

  public List<Map<String, Object>> catalogue(CurrentUser user) {
    return rls.asUser(user, j -> j.queryForList(
        "select id::text, code, libelle, type::text, unite from public.consommables order by libelle"));
  }

  private static Boolean bool(Object value) {
    return value instanceof Boolean b ? b : Boolean.FALSE;
  }
}
