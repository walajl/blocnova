-- ============================================================================
-- BlocNova — statistiques du pilote et trace des clôtures refusées
-- Tout est annulé à la fin.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== statistiques du pilote ==='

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
    return coalesce(sqlerrm, 'refus');
  end;
end;
$$;

create function pg_temp.stats(p_sub uuid) returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v := public.statistiques_pilote(current_date - 1, current_date + 1, false);
  execute 'reset role';
  return v;
end;
$$;

do $suite$
declare
  v_chef uuid; v_surv uuid; v_pans uuid; v_agent uuid; v_res uuid; v_chir uuid;
  v_case uuid; v_msg text; v_s jsonb;
begin
  select id into v_chef  from public.profiles where role = 'chef_service' limit 1;
  select id into v_surv  from public.profiles where role = 'surveillant' limit 1;
  select id into v_pans  from public.profiles where role = 'panseur' limit 1;
  select id into v_agent from public.profiles where role = 'agent_sterilisation' limit 1;
  select id into v_res   from public.profiles where role = 'resident' limit 1;
  select id into v_chir  from public.profiles where role = 'chirurgien' limit 1;

  -- Un acte réel (non synthétique), en cours, à l'heure d'aujourd'hui.
  insert into public.interventions (patient_id, acte_id, salle_id, chirurgien_id, date_prevue, statut, is_synthetic)
  select (select id from public.patients limit 1), (select id from public.actes limit 1),
         (select id from public.salles order by code limit 1), v_chir, now(), 'en_cours', false
  returning id into v_case;

  -- ===== Trace des clôtures refusées ======================================
  v_msg := pg_temp.essayer(v_pans, format('select public.signaler_refus_cloture(%L, ''comptage'')', v_case));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : le panseur signale une clôture refusée' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict((select count(*) from public.refus_cloture where intervention_id = v_case and motif = 'comptage' and created_by = v_pans) = 1,
    'le refus est gardé, avec son motif et son auteur');
  v_msg := pg_temp.essayer(v_agent, format('select public.signaler_refus_cloture(%L, ''comptage'')', v_case));
  perform pg_temp.verdict(v_msg like '%Rôle non autorisé%', 'l''agent de stérilisation ne signale rien');
  v_msg := pg_temp.essayer(v_res, format('select public.signaler_refus_cloture(%L, ''oms'')', v_case));
  perform pg_temp.verdict(v_msg like '%Rôle non autorisé%', 'le résident non plus');
  v_msg := pg_temp.essayer(v_pans, format('select public.signaler_refus_cloture(%L, ''pourquoi pas'')', v_case));
  perform pg_temp.verdict(v_msg like '%Motif inconnu%', 'un motif inconnu est refusé');
  v_msg := pg_temp.essayer(v_pans, format(
    'insert into public.refus_cloture (intervention_id, motif, created_by) values (%L, ''oms'', %L)', v_case, v_pans));
  perform pg_temp.verdict(v_msg is not null, 'pas d''écriture directe dans la table');

  -- ===== Les statistiques =================================================
  v_msg := pg_temp.essayer(v_pans, 'select public.statistiques_pilote(current_date, current_date)');
  perform pg_temp.verdict(v_msg like '%réservées au chef de service%', 'le panseur ne lit pas les statistiques');
  v_msg := pg_temp.essayer(v_chir, 'select public.statistiques_pilote(current_date, current_date)');
  perform pg_temp.verdict(v_msg like '%réservées au chef de service%', 'le chirurgien non plus');
  v_msg := pg_temp.essayer(v_chef, 'select public.statistiques_pilote(current_date, current_date - 3)');
  perform pg_temp.verdict(v_msg like '%Période invalide%', 'une période à l''envers est refusée');

  v_s := pg_temp.stats(v_chef);
  perform pg_temp.verdict((v_s -> 'activite' ->> 'interventions')::int >= 1, 'CONTRÔLE POSITIF : le chef de service compte l''acte réel');
  perform pg_temp.verdict((v_s -> 'securite' ->> 'clotures_refusees_comptage')::int = 1, 'la clôture refusée pour un compte faux est comptée');
  perform pg_temp.verdict(v_s::text !~ 'patient' and v_s::text !~* 'ipp', 'aucune donnée de patient dans les statistiques');
  v_s := pg_temp.stats(v_surv);
  perform pg_temp.verdict(v_s ? 'ia' and v_s ? 'sterilisation', 'CONTRÔLE POSITIF : la surveillante aussi');

  perform set_config('request.jwt.claims', '', true);
end;
$suite$;

select ligne from resultat order by ligne;

do $verdict$
declare v_echecs integer;
begin
  select count(*) into v_echecs from resultat where ligne like 'FAIL%';
  if v_echecs > 0 then
    raise exception '% assertion(s) en échec', v_echecs;
  end if;
  raise notice 'statistiques du pilote : toutes les assertions passent';
end;
$verdict$;

rollback;
