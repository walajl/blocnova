-- ============================================================================
-- BlocNova — priorité 1 (1.8) : comptage des instruments, retraitement,
-- blocage, indicateur biologique, non-conformités. Tout est annulé.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== priorité 1 ==='

create temporary table resultat(ligne text) on commit drop;

create function pg_temp.verdict(p_ok boolean, p_nom text) returns void
language sql as $$
  insert into resultat values ((case when p_ok then 'PASS  ' else 'FAIL  ' end) || p_nom);
$$;

create function pg_temp.essayer(p_sub uuid, p_sql text) returns text
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  begin
    execute 'set local role authenticated';
    execute p_sql;
    execute 'reset role';
    return null;
  exception when others then
    execute 'reset role';
    return coalesce(sqlerrm, 'refus');
  end;
end;
$$;

create function pg_temp.compter(p_sub uuid, p_sql text) returns integer
language plpgsql as $$
declare v_n integer;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute 'select count(*) from (' || p_sql || ') q' into v_n;
  execute 'reset role';
  return v_n;
end;
$$;

create function pg_temp.lignes(p_boite uuid, p_ecart boolean) returns text
language sql as $$
  select jsonb_agg(jsonb_build_object('instrument_id', instrument_id,
           'compte', quantite_attendue - case when p_ecart and rn = 1 then 1 else 0 end))::text
    from (select instrument_id, quantite_attendue, row_number() over (order by instrument_id) rn
            from public.boite_instruments where boite_id = p_boite) l;
$$;

do $suite$
declare
  v_instru uuid; v_agent uuid; v_surv uuid; v_chir uuid; v_resident uuid;
  v_boite uuid; v_hash text; v_cas uuid; v_msg text; v_n integer; v_cycle uuid; v_nc uuid;
  v_autoclave uuid;
begin
  select id into v_instru   from public.profiles where role = 'instrumentiste' and actif order by matricule limit 1;
  select id into v_agent    from public.profiles where role = 'agent_sterilisation' and actif order by matricule limit 1;
  select id into v_surv     from public.profiles where role = 'surveillant' and actif order by matricule limit 1;
  select id into v_chir     from public.profiles where role = 'chirurgien' and actif order by matricule limit 1;
  select id into v_resident from public.profiles where role = 'resident' and actif order by matricule limit 1;
  select id into v_autoclave from public.autoclaves where actif order by code limit 1;

  -- Une boîte stérile à jour et une intervention en cours, pour la suite.
  select id, qr_hash into v_boite, v_hash from public.boites
   where statut = 'sterile' and date_expiration > now()
     and exists (select 1 from public.boite_instruments bi where bi.boite_id = boites.id)
   order by code limit 1;
  insert into public.interventions (patient_id, acte_id, chirurgien_id, instrumentiste_id, date_prevue, statut, is_synthetic)
  values ((select id from public.patients order by mrn limit 1), (select id from public.actes order by code limit 1),
          v_chir, v_instru, now(), 'en_cours', true)
  returning id into v_cas;

  v_msg := pg_temp.essayer(v_instru, format('select public.scanner_boite_intervention(%L, %L)', v_cas, v_hash));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : la boîte est associée' || coalesce(' — ' || v_msg, ''));

  -- 1. Comptage des instruments ---------------------------------------------
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.compter_boite(%L, %L, %L, %L)', v_cas, v_boite, 'final', '[]'))
      like '%incomplet%', 'un comptage qui omet des instruments est refusé');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.compter_boite(%L, %L, %L, %L)', v_cas, v_boite, 'initial', pg_temp.lignes(v_boite, false))) is not null,
    'le chirurgien ne compte pas');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.compter_boite(%L, %L, %L, %L)', v_cas, v_boite, 'final', pg_temp.lignes(v_boite, true))) is null,
    'CONTRÔLE POSITIF : un comptage final avec écart s''enregistre');
  perform pg_temp.verdict(
    exists (select 1 from public.anomalies where intervention_id = v_cas and categorie = 'comptage' and resolue_at is null and gravite = 'critique'),
    'l''écart ouvre une non-conformité critique « comptage »');

  insert into public.checklist_oms (intervention_id, moment, items, complete, valide_par, valide_at)
  values (v_cas, 'sign_out', '{}'::jsonb, true, v_instru, now());
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.verifier_cloture(%L)', v_cas)) like '%discordance%',
    'la clôture est refusée tant que l''écart est ouvert');
  perform pg_temp.essayer(v_instru, format('select public.compter_boite(%L, %L, %L, %L)', v_cas, v_boite, 'final', pg_temp.lignes(v_boite, false)));
  perform pg_temp.verdict(
    not exists (select 1 from public.anomalies where intervention_id = v_cas and categorie = 'comptage' and resolue_at is null),
    'un recompte final conforme referme l''écart');
  v_msg := pg_temp.essayer(v_instru, format('select public.verifier_cloture(%L)', v_cas));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : la clôture passe ensuite' || coalesce(' — ' || v_msg, ''));

  -- 2. Retour et retraitement ------------------------------------------------
  update public.boites set statut = 'contamine' where id = v_boite;
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'lavage')) like '%attendue%',
    'les étapes se font dans l''ordre');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'retour')) is not null,
    'le chirurgien ne trace pas le retour');
  v_msg := pg_temp.essayer(v_instru, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'retour'));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : l''instrumentiste enregistre le retour' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, format('select public.verifier_boite(%L, %L, %L)', v_boite, 'avant_sterilisation',
      (select jsonb_agg(jsonb_build_object('instrument_id', instrument_id, 'present', true, 'quantite_constatee', quantite_attendue))
         from public.boite_instruments where boite_id = v_boite)::text)) like '%retraitement incomplet%',
    'une boîte revenue ne repart pas en stérilisation sans retraitement');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'predesinfection')) is not null,
    'l''instrumentiste ne trace pas les étapes de la stérilisation');
  perform pg_temp.essayer(v_agent, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'predesinfection'));
  perform pg_temp.essayer(v_agent, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'lavage'));
  perform pg_temp.essayer(v_agent, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'controle'));
  v_msg := pg_temp.essayer(v_agent, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'conditionnement'));
  perform pg_temp.verdict(v_msg is null and (select statut from public.boites where id = v_boite) = 'a_steriliser',
    'CONTRÔLE POSITIF : après le conditionnement, la boîte est à stériliser' || coalesce(' — ' || v_msg, ''));

  -- 3. Blocage et remise en service -----------------------------------------
  perform pg_temp.verdict(
    pg_temp.essayer(v_resident, format('select public.bloquer_boite(%L, %L)', v_boite, 'test')) is not null,
    'le résident ne bloque pas une boîte');
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, format('select public.bloquer_boite(%L, %L)', v_boite, '   ')) is not null,
    'un blocage sans motif est refusé');
  v_msg := pg_temp.essayer(v_agent, format('select public.bloquer_boite(%L, %L)', v_boite, 'Pince de Kocher cassée'));
  perform pg_temp.verdict(v_msg is null and (select statut from public.boites where id = v_boite) = 'indisponible',
    'CONTRÔLE POSITIF : l''agent met la boîte hors service' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, format('select public.demarrer_cycle(%L, array[%L]::uuid[])', v_autoclave, v_boite)) is not null,
    'une boîte indisponible n''entre pas dans un cycle');
  perform pg_temp.verdict(
    pg_temp.compter(v_agent, format('select 1 from public.anomalies where boite_id = %L and intervention_id is null', v_boite)) >= 1,
    'l''agent lit les non-conformités de ses boîtes');
  perform pg_temp.verdict(
    pg_temp.compter(v_agent, format('select 1 from public.anomalies where intervention_id = %L', v_cas)) = 0,
    'mais pas celles d''une intervention');
  v_msg := pg_temp.essayer(v_agent, format('select public.remettre_en_service(%L, %L)', v_boite, 'Pince remplacée'));
  perform pg_temp.verdict(v_msg is null and (select statut from public.boites where id = v_boite) = 'contamine',
    'CONTRÔLE POSITIF : remise en service, la boîte repasse par tout le retraitement' || coalesce(' — ' || v_msg, ''));

  -- 4. Indicateur biologique en attente de lecture ---------------------------
  perform pg_temp.essayer(v_instru, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'retour'));
  perform pg_temp.essayer(v_agent, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'predesinfection'));
  perform pg_temp.essayer(v_agent, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'lavage'));
  perform pg_temp.essayer(v_agent, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'controle'));
  perform pg_temp.essayer(v_agent, format('select public.etape_retraitement(%L, %L, true)', v_boite, 'conditionnement'));
  v_msg := pg_temp.essayer(v_agent, format('select public.demarrer_cycle(%L, array[%L]::uuid[])', v_autoclave, v_boite));
  select cb.cycle_id into v_cycle from public.cycle_boites cb
    join public.cycles_autoclave c on c.id = cb.cycle_id
   where cb.boite_id = v_boite and c.statut = 'en_cours';
  perform pg_temp.verdict(v_cycle is not null, 'CONTRÔLE POSITIF : le cycle démarre' || coalesce(' — ' || v_msg, ''));
  v_msg := pg_temp.essayer(v_agent, format('select public.cloturer_cycle_attente_bi(%L, true)', v_cycle));
  perform pg_temp.verdict(v_msg is null and (select statut from public.boites where id = v_boite) = 'en_attente_liberation',
    'indicateur en attente : la boîte attend sa libération' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.scanner_boite_intervention(%L, %L)', v_cas, v_hash)) is not null,
    'une boîte en attente de libération ne s''associe pas à un patient');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.lire_indicateur_biologique(%L, true)', v_cycle)) is not null,
    'l''instrumentiste ne lit pas l''indicateur');
  v_msg := pg_temp.essayer(v_agent, format('select public.lire_indicateur_biologique(%L, true)', v_cycle));
  perform pg_temp.verdict(v_msg is null
      and (select statut from public.boites where id = v_boite) = 'sterile'
      and (select date_expiration from public.boites where id = v_boite) > now(),
    'CONTRÔLE POSITIF : indicateur conforme, la boîte est stérile et datée' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, format('select public.lire_indicateur_biologique(%L, false)', v_cycle)) is not null,
    'un indicateur ne se lit qu''une fois');

  -- 5. Non-conformités suivies -------------------------------------------------
  select id into v_nc from public.anomalies where boite_id = v_boite and intervention_id is null order by declaree_at limit 1;
  update public.anomalies set resolue_at = null, resolue_par = null, resolution = null, action_corrective = null where id = v_nc;
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, format('select public.assigner_anomalie(%L, %L)', v_nc, v_agent)) is not null,
    'l''agent n''assigne pas le suivi');
  v_msg := pg_temp.essayer(v_surv, format('select public.assigner_anomalie(%L, %L, current_date + 3)', v_nc, v_agent));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : la surveillante assigne le suivi' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.cloturer_anomalie(%L, %L)', v_nc, 'fait')) is not null,
    'un tiers ne clôture pas');
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, format('select public.cloturer_anomalie(%L, %L)', v_nc, '  ')) is not null,
    'pas de clôture sans action corrective');
  v_msg := pg_temp.essayer(v_agent, format('select public.cloturer_anomalie(%L, %L)', v_nc, 'Pince remplacée, boîte recontrôlée'));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : la personne chargée clôture avec son action' || coalesce(' — ' || v_msg, ''));

  -- 6. Préparation du jour ------------------------------------------------------
  perform pg_temp.verdict(
    pg_temp.compter(v_agent, format('select 1 from public.preparation_jour(%L)', current_date)) > 0,
    'l''agent lit la préparation du jour, sans patient');
end;
$suite$;

select ligne from resultat;
do $fin$
begin
  if exists (select 1 from resultat where ligne like 'FAIL%') then
    raise exception 'priorité 1 : au moins une assertion échoue';
  end if;
  raise notice 'priorité 1 : toutes les assertions passent';
end;
$fin$;
rollback;
