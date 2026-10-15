-- ============================================================================
-- BlocNova — absences du personnel, attaquées rôle par rôle. Tout est annulé.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== absences du personnel ==='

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

do $suite$
declare
  v_chef uuid; v_surv uuid; v_chir uuid; v_chir2 uuid; v_instru uuid; v_pans uuid;
  v_jour date := (now() at time zone 'Africa/Tunis')::date + 2;
  v_case uuid; v_msg text;
begin
  select id into v_chef   from public.profiles where role = 'chef_service' limit 1;
  select id into v_surv   from public.profiles where role = 'surveillant' limit 1;
  select id into v_chir   from public.profiles where role = 'chirurgien' order by matricule limit 1;
  select id into v_chir2  from public.profiles where role = 'chirurgien' order by matricule offset 1 limit 1;
  select id into v_instru from public.profiles where role = 'instrumentiste' order by matricule limit 1;
  select id into v_pans   from public.profiles where role = 'panseur' order by matricule limit 1;

  perform pg_temp.verdict(
    pg_temp.essayer(v_chef, format('select public.marquer_absence(%L, %L, %L)', v_chir, v_jour, 'maladie')) is not null,
    'le chef de service ne marque pas les absences');
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, format('select public.marquer_absence(%L, %L, %L)', v_pans, v_jour, 'conge')) is not null,
    'personne ne se marque absent lui-même');
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('select public.marquer_absence(%L, %L, %L)', v_chir, v_jour, 'vacances')) is not null,
    'un motif inconnu est refusé');
  v_msg := pg_temp.essayer(v_surv, format('select public.marquer_absence(%L, %L, %L, %L)', v_chir, v_jour, 'maladie', 'Certificat'));
  perform pg_temp.verdict(v_msg is null and
    (select created_by from public.absences_personnel where profile_id = v_chir and jour = v_jour) = v_surv,
    'CONTRÔLE POSITIF : la surveillante marque une absence, en son nom' || coalesce(' — ' || v_msg, ''));
  -- Deux temps : PostgreSQL n'évalue pas un AND dans un ordre garanti.
  v_msg := pg_temp.essayer(v_surv, format('select public.marquer_absence(%L, %L, %L)', v_chir, v_jour, 'formation'));
  perform pg_temp.verdict(v_msg is null
    and (select motif from public.absences_personnel where profile_id = v_chir and jour = v_jour) = 'formation'
    and (select count(*) from public.absences_personnel where profile_id = v_chir and jour = v_jour) = 1,
    'remarquer le même jour corrige le motif, sans doublon');
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('insert into public.absences_personnel (profile_id, jour, motif, created_by) values (%L, %L, %L, %L)',
      v_pans, v_jour, 'conge', v_chef)) is not null,
    'pas d''écriture directe, ni au nom d''un autre');
  perform pg_temp.verdict(
    pg_temp.compter(v_chef, format('select 1 from public.absences_personnel where jour = %L', v_jour)) = 1,
    'CONTRÔLE POSITIF : le chef de service voit les absences pour composer le programme');
  perform pg_temp.verdict(
    pg_temp.compter(v_chir, format('select 1 from public.absences_personnel where jour = %L', v_jour)) = 1
    and pg_temp.compter(v_chir2, format('select 1 from public.absences_personnel where jour = %L', v_jour)) = 0,
    'chacun voit ses absences, pas celles des autres');

  -- Un absent ne se programme pas ce jour-là.
  v_msg := pg_temp.essayer(v_chef, format(
    'insert into public.interventions (patient_id, acte_id, chirurgien_id, date_prevue, statut, is_synthetic) values (%L, %L, %L, %L, %L, true)',
    (select id from public.patients order by mrn limit 1), (select id from public.actes order by code limit 1),
    v_chir, (v_jour + time '09:00') at time zone 'Africa/Tunis', 'planifiee'));
  perform pg_temp.verdict(v_msg like '%absent%', 'un chirurgien absent ne peut pas être programmé ce jour-là' || coalesce(' — ' || v_msg, ''));

  insert into public.interventions (patient_id, acte_id, chirurgien_id, date_prevue, statut, is_synthetic)
  values ((select id from public.patients order by mrn limit 1), (select id from public.actes order by code limit 1),
          v_chir2, (v_jour + time '09:00') at time zone 'Africa/Tunis', 'planifiee', true)
  returning id into v_case;
  perform pg_temp.verdict(
    pg_temp.essayer(v_chef, format('update public.interventions set chirurgien_id = %L where id = %L', v_chir, v_case)) like '%absent%',
    'ni être mis à la place d''un autre');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chef, format('update public.interventions set chirurgien_id = %L where id = %L', v_chir2, v_case)) is null,
    'CONTRÔLE POSITIF : un présent se programme normalement');

  v_msg := pg_temp.essayer(v_surv, format('select public.annuler_absence(%L, %L)', v_chir, v_jour));
  v_msg := coalesce(v_msg, pg_temp.essayer(v_chef, format('update public.interventions set chirurgien_id = %L where id = %L', v_chir, v_case)));
  perform pg_temp.verdict(v_msg is null,
    'CONTRÔLE POSITIF : l''absence annulée, il se programme de nouveau' || coalesce(' — ' || v_msg, ''));
end;
$suite$;

select ligne from resultat;
do $fin$
begin
  if exists (select 1 from resultat where ligne like 'FAIL%') then
    raise exception 'absences : au moins une assertion échoue';
  end if;
  raise notice 'absences : toutes les assertions passent';
end;
$fin$;
rollback;
