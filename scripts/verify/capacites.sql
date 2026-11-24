-- ============================================================================
-- BlocNova — l'écran propose-t-il ce que la base autorise ?
--
-- `src/features/navigation/capabilities.ts` recopie les rôles admis par chaque
-- fonction, pour ne pas PROPOSER un geste que la base refusera. Une copie qui
-- dérive est pire que pas de copie : l'écran offre un bouton, le soignant
-- appuie, et reçoit « Rôle non autorisé » au milieu d'une intervention.
--
-- Cette suite fige le contrat. Si une garde `has_role(...)` change dans une
-- migration sans que `capabilities.ts` suive, elle échoue en nommant la
-- fonction — et le message dit quoi corriger.
--
-- Elle existe parce que le défaut inverse était bien réel : l'écran
-- d'intervention ne connaissait aucun rôle et montrait au chirurgien le scan des
-- plateaux, la déclaration des consommables et le compteur per-opératoire, trois
-- gestes que la base lui refuse.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== capacités : écran et base disent-ils la même chose ? ==='
create temporary table resultat(ligne text) on commit drop;

do $suite$
declare
  v_attendu jsonb := jsonb_build_object(
    'planifier_intervention',      'chef_service,surveillant',
    'scanner_boite_intervention',  'instrumentiste,panseur,surveillant',
    'declarer_consommables',       'instrumentiste,panseur,surveillant',
    'enregistrer_consommation',    'instrumentiste,panseur,surveillant',
    'enregistrer_comptage_final',  'instrumentiste,panseur,surveillant',
    'enregistrer_checklist',       'instrumentiste,panseur,surveillant',
    'enregistrer_checklist_oms',   'instrumentiste,panseur',
    'close_intervention',          'instrumentiste,panseur,surveillant',
    'valider_compte_rendu',        'chirurgien',
    'demarrer_cycle',              'agent_sterilisation,instrumentiste,surveillant',
    'verifier_boite',              'agent_sterilisation,instrumentiste,surveillant',
    'creer_boite',                 'agent_sterilisation,surveillant',
    'cloturer_cycle',              'agent_sterilisation,surveillant',
    'prendre_poste',               'instrumentiste,panseur',
    'declarer_salle_propre',       'instrumentiste,panseur,surveillant',
    'enregistrer_temps_operatoire', 'chirurgien,instrumentiste',
    'declarer_anomalie',           'instrumentiste,panseur',
    'resoudre_anomalie',           'instrumentiste,panseur,surveillant',
    'enregistrer_empreinte',       'agent_sterilisation,surveillant',
    'oublier_empreintes',          'agent_sterilisation,surveillant',
    'journaliser_reconnaissance',  'agent_sterilisation,surveillant',
    'signaler_refus_cloture',      'instrumentiste,panseur,surveillant',
    'statistiques_pilote',         'chef_service,surveillant',
    'signer_compte_rendu_operatoire', 'chirurgien',
    'creer_patient',               'chef_service,surveillant',
    'ajouter_document_patient',    'chef_service,surveillant',
    'joindre_trace_cycle',         'agent_sterilisation,surveillant',
    'marquer_absence',             'surveillant',
    'annuler_absence',             'surveillant',
    'envoyer_message',             'agent_sterilisation,chef_service,chirurgien,instrumentiste,panseur,surveillant'
  ) || jsonb_build_object(  -- une fonction prend 100 arguments au plus
    'compter_boite',               'instrumentiste,panseur,surveillant',
    'bloquer_boite',               'agent_sterilisation,chef_service,instrumentiste,panseur,surveillant',
    'remettre_en_service',         'agent_sterilisation,chef_service,surveillant',
    'signaler_non_conformite',     'agent_sterilisation,chef_service,chirurgien,instrumentiste,panseur,surveillant',
    'assigner_anomalie',           'chef_service,surveillant',
    'cloturer_cycle_attente_bi',   'agent_sterilisation,surveillant',
    'lire_indicateur_biologique',  'agent_sterilisation,surveillant',
    'valider_nettoyage',           'instrumentiste,panseur,surveillant',
    'ranger_boite',                'agent_sterilisation,instrumentiste,panseur,surveillant',
    'entree_stock',                'chef_service,surveillant',
    'inventaire_stock',            'chef_service,surveillant',
    'seuil_stock',                 'chef_service,surveillant',
    'creer_materiel',              'chef_service,surveillant',
    'controler_materiel',          'agent_sterilisation,instrumentiste,panseur,surveillant',
    'remettre_materiel_en_service', 'agent_sterilisation,chef_service,surveillant',
    'enregistrer_implant',         'chirurgien,instrumentiste,panseur,surveillant',
    'enregistrer_prelevement',     'chirurgien,instrumentiste,panseur,surveillant',
    'planifier_garde',             'surveillant',
    'annuler_garde',               'surveillant',
    'reserver_boite',              'chef_service,instrumentiste,panseur,surveillant',
    'annuler_reservation',         'chef_service,instrumentiste,panseur,surveillant',
    'remplacer_boite',             'chef_service,instrumentiste,panseur,surveillant',
    'modifier_composition',        'agent_sterilisation,surveillant',
    'prendre_boite',               'agent_sterilisation,surveillant',
    'declarer_retard',             'chef_service,chirurgien,instrumentiste,panseur,surveillant',
    'joindre_photo_anomalie',      'agent_sterilisation,chef_service,chirurgien,instrumentiste,panseur,surveillant',
    'anonymiser_patients',         'chef_service'
  );
  v_nom     text;
  v_def     text;
  v_trouve  text;
begin
  for v_nom in select jsonb_object_keys(v_attendu) loop
    select pg_get_functiondef(oid) into v_def
      from pg_proc where proname = v_nom limit 1;

    if v_def is null then
      insert into resultat values ('FAIL  ' || v_nom || ' est introuvable');
      continue;
    end if;

    -- On extrait les rôles cités par le premier has_role() de la fonction, puis
    -- on les trie : l'ordre d'écriture n'a pas de sens, seul l'ensemble compte.
    select coalesce(
             (select string_agg(r, ',' order by r)
                from regexp_matches(
                       coalesce(substring(v_def from 'has_role\(([^)]*)\)'), ''),
                       '''([a-z_]+)''', 'g') as m(arr),
                     lateral unnest(arr) as r),
             '')
      into v_trouve;

    insert into resultat values (
      case when v_trouve = (v_attendu ->> v_nom) then 'PASS  ' else 'FAIL  ' end
      || v_nom || ' : base = [' || v_trouve || ']'
      || case when v_trouve = (v_attendu ->> v_nom) then ''
              else ' / capabilities.ts attend [' || (v_attendu ->> v_nom) || ']' end);
  end loop;
end;
$suite$;

select ligne from resultat order by ligne;

do $verdict$
declare v_echecs integer;
begin
  select count(*) into v_echecs from resultat where ligne like 'FAIL%';
  if v_echecs > 0 then
    raise exception
      '% garde(s) de rôle ont changé sans que src/features/navigation/capabilities.ts suive', v_echecs;
  end if;
  raise notice 'capacités : écran et base concordent';
end;
$verdict$;

rollback;
