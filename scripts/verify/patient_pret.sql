-- ============================================================================
-- BlocNova — « patient prêt » appelle l'équipe de l'acte, et elle seule.
-- Tout est annulé à la fin.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== patient prêt : appel nominatif de l''équipe ==='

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

-- Les appels ouverts que l'utilisateur voit dans sa boîte de réception pour ce cas.
create function pg_temp.appels(p_sub uuid, p_case uuid) returns integer
language plpgsql as $$
declare v_n integer;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.alertes_ouvertes(50)
   where intervention_id = p_case and personnelle;
  execute 'reset role';
  return v_n;
end;
$$;

do $suite$
declare
  v_chir uuid; v_chir2 uuid; v_instru uuid; v_pans uuid;
  v_case uuid; v_alerte uuid; v_msg text;
begin
  select id into v_chir   from public.profiles where role = 'chirurgien' order by matricule limit 1;
  select id into v_chir2  from public.profiles where role = 'chirurgien' order by matricule offset 1 limit 1;
  select id into v_instru from public.profiles where role = 'instrumentiste' order by matricule limit 1;
  select id into v_pans   from public.profiles where role = 'panseur' order by matricule limit 1;

  insert into public.interventions (patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id, panseur_id,
                                    date_prevue, statut, is_synthetic)
  values ((select id from public.patients order by mrn limit 1),
          (select id from public.actes order by code limit 1),
          (select id from public.salles order by code limit 1),
          v_chir, v_instru, v_pans, now() + interval '15 minutes', 'planifiee', true)
  returning id into v_case;

  -- Le panseur déclare le patient prêt.
  v_msg := pg_temp.essayer(v_pans, format(
    'update public.interventions set statut = ''patient_pret'' where id = %L', v_case));
  perform pg_temp.verdict(v_msg is null, 'le panseur déclare le patient prêt' || coalesce(' — ' || v_msg, ''));

  perform pg_temp.verdict(pg_temp.appels(v_chir, v_case) = 1, 'le chirurgien de l''acte est appelé');
  perform pg_temp.verdict(pg_temp.appels(v_instru, v_case) = 1, 'l''instrumentiste de l''acte est appelé');
  perform pg_temp.verdict(pg_temp.appels(v_pans, v_case) = 0, 'celui qui déclare ne s''appelle pas lui-même');
  perform pg_temp.verdict(pg_temp.appels(v_chir2, v_case) = 0, 'un autre chirurgien du bloc n''est pas appelé');
  perform pg_temp.verdict(
    (select message from public.alertes where intervention_id = v_case and destinataire_id = v_chir) ~ 'lavage chirurgical',
    'l''appel dit pourquoi : se présenter pour le lavage');

  select id into v_alerte from public.alertes where intervention_id = v_case and destinataire_id = v_chir;
  v_msg := pg_temp.essayer(v_chir2, format(
    'update public.alertes set acquittee_at = now() where id = %L', v_alerte));
  perform pg_temp.verdict(
    (select acquittee_at is null from public.alertes where id = v_alerte),
    'un autre ne peut pas acquitter l''appel du chirurgien');
  v_msg := pg_temp.essayer(v_chir, format(
    'update public.alertes set destinataire_id = %L, acquittee_at = now() where id = %L', v_chir2, v_alerte));
  perform pg_temp.verdict(v_msg is not null, 'acquitter ne réécrit pas le destinataire');
  v_msg := pg_temp.essayer(v_chir, format(
    'update public.alertes set acquittee_at = now() where id = %L', v_alerte));
  perform pg_temp.verdict(v_msg is null and pg_temp.appels(v_chir, v_case) = 0,
    'le chirurgien acquitte son appel' || coalesce(' — ' || v_msg, ''));

  -- Redire « prêt » sans changer de statut n'appelle pas une seconde fois.
  perform pg_temp.essayer(v_pans, format(
    'update public.interventions set statut = ''patient_pret'' where id = %L', v_case));
  perform pg_temp.verdict(
    (select count(*) from public.alertes where intervention_id = v_case and destinataire_id = v_instru) = 1,
    'un statut inchangé n''appelle pas deux fois');
end;
$suite$;

select ligne from resultat;
do $fin$
begin
  if exists (select 1 from resultat where ligne like 'FAIL%') then
    raise exception 'patient prêt : au moins une assertion échoue';
  end if;
  raise notice 'patient prêt : toutes les assertions passent';
end;
$fin$;
rollback;
