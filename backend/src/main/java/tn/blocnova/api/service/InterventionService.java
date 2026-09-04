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
        select i.id::text,
               i.date_prevue,
               i.heure_debut,
               i.heure_fin,
               i.statut::text,
               i.urgence,
               i.score_asa,
               i.position_patient,
               i.instruments_supplementaires,
               s.code            as salle,
               a.libelle         as acte,
               a.duree_estimee_min,
               p.id::text        as patient_id,
               p.mrn,
               p.nom,
               p.prenom,
               p.date_naissance,
               p.allergies
          from public.interventions i
          join public.actes a    on a.id = i.acte_id
          join public.patients p on p.id = i.patient_id
          left join public.salles s on s.id = i.salle_id
         where i.date_prevue::date = coalesce(?::date, current_date)
         order by i.date_prevue
        """, isoDate));
  }

  public Map<String, Object> byId(CurrentUser user, String id) {
    return rls.asUser(user, j -> j.queryForMap("""
        select i.id::text,
               i.date_prevue, i.heure_debut, i.heure_fin,
               i.statut::text, i.urgence, i.score_asa,
               i.position_patient, i.instruments_supplementaires,
               s.code as salle,
               a.libelle as acte, a.duree_estimee_min,
               p.id::text as patient_id, p.mrn, p.nom, p.prenom,
               p.date_naissance, p.allergies
          from public.interventions i
          join public.actes a    on a.id = i.acte_id
          join public.patients p on p.id = i.patient_id
          left join public.salles s on s.id = i.salle_id
         where i.id = ?::uuid
        """, id));
  }

  public List<Map<String, Object>> boites(CurrentUser user, String id) {
    return rls.asUser(user, j -> j.queryForList("""
        select ib.boite_id::text, ib.scanne_at, ib.sterilite_confirmee,
               b.code, b.libelle, b.date_expiration
          from public.intervention_boites ib
          join public.boites b on b.id = ib.boite_id
         where ib.intervention_id = ?::uuid
         order by ib.scanne_at
        """, id));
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
        select ic.id::text, ic.consommable_id::text,
               ic.quantite_initiale, ic.quantite_restante, ic.quantite_utilisee,
               c.code, c.libelle, c.type::text, c.unite
          from public.intervention_consommables ic
          join public.consommables c on c.id = ic.consommable_id
         where ic.intervention_id = ?::uuid
         order by c.libelle
        """, id));
  }

  public void declarer(CurrentUser user, String id, String lignesJson) {
    rls.asUser(user, j -> j.queryForObject(
        "select public.declarer_consommables(?::uuid, ?::jsonb)::text",
        String.class, id, lignesJson));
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

  public void comptageFinal(CurrentUser user, String id, String lignesJson) {
    rls.asUser(user, j -> j.queryForObject(
        "select public.enregistrer_comptage_final(?::uuid, ?::jsonb)::text",
        String.class, id, lignesJson));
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
    rls.asUser(user, j -> j.update("""
        update public.interventions
           set statut = ?::public.intervention_status,
               heure_debut = case when ?::text = 'en_cours' then coalesce(heure_debut, now())
                                  else heure_debut end
         where id = ?::uuid
        """, statut, statut, id));
  }

  public List<Map<String, Object>> catalogue(CurrentUser user) {
    return rls.asUser(user, j -> j.queryForList(
        "select id::text, code, libelle, type::text, unite from public.consommables order by libelle"));
  }

  private static Boolean bool(Object value) {
    return value instanceof Boolean b ? b : Boolean.FALSE;
  }
}
