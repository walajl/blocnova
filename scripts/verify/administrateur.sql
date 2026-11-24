-- ============================================================================
-- BlocNova — 2.3 : l'Administrateur gère comptes et réglages, ne lit aucune
-- donnée patient ; les rôles de direction ne s'attribuent pas par la
-- surveillante. Tout est annulé.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== administrateur (2.3) ==='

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

create function pg_temp.compter(p_sub uuid, p_sql text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute 'select count(*) from (' || p_sql || ') x' into n;
  execute 'reset role';
  return n;
end;
$$;

do $suite$
declare
  v_admin uuid; v_surv uuid; v_chef uuid; v_chir uuid; v_cible uuid; v_msg text; t text;
begin
  select id into v_surv  from public.profiles where role = 'surveillant' and actif order by matricule limit 1;
  select id into v_chef  from public.profiles where role = 'chef_service' and actif order by matricule limit 1;
  select id into v_chir  from public.profiles where role = 'chirurgien' and actif order by matricule limit 1;
  -- Un compte de la démonstration devient administrateur, le temps de la suite.
  select id into v_admin from public.profiles where role = 'resident' and actif order by matricule limit 1;
  update public.profiles set role = 'administrateur' where id = v_admin;
  select id into v_cible from public.profiles where role = 'instrumentiste' and actif order by matricule desc limit 1;

  -- 1. Aucune donnée patient ------------------------------------------------------
  foreach t in array array['patients', 'interventions', 'documents_patient', 'comptes_rendus', 'comptes_rendus_operatoires',
                           'anomalies', 'intervention_implants', 'intervention_prelevements', 'checklist_oms', 'messages'] loop
    perform pg_temp.verdict(pg_temp.compter(v_admin, 'select 1 from public.' || t) = 0,
      format('l''administrateur ne lit rien de %s', t));
  end loop;
  perform pg_temp.verdict(pg_temp.compter(v_admin, 'select * from public.rechercher(''a'')') = 0
      or not exists (select 1 from pg_proc where proname = 'rechercher'),
    'la recherche ne lui rend rien');
  perform pg_temp.verdict(
    pg_temp.compter(v_admin, 'select 1 from public.audit_logs where table_name in (''patients'', ''interventions'', ''documents_patient'')') = 0,
    'le journal d''audit ne lui montre aucune table patient');
  perform pg_temp.verdict(
    pg_temp.essayer(v_admin, 'insert into public.patients (mrn, nom, prenom, allergies) values (''X-ADM'', ''a'', ''b'', ''{}'')') is not null,
    'il ne crée pas de patient');

  -- 2. Comptes et réglages ----------------------------------------------------------
  perform pg_temp.verdict(pg_temp.compter(v_admin, 'select 1 from public.profiles') > 0,
    'CONTRÔLE POSITIF : il lit la liste du personnel');
  v_msg := pg_temp.essayer(v_admin, format('update public.profiles set role = ''panseur'' where id = %L', v_cible));
  perform pg_temp.verdict(v_msg is null and (select role from public.profiles where id = v_cible) = 'panseur',
    'CONTRÔLE POSITIF : il change un rôle' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(
    pg_temp.essayer(v_admin, format('update public.profiles set role = ''chef_service'' where id = %L', v_admin)) is not null,
    'personne ne change son propre rôle');
  v_msg := pg_temp.essayer(v_admin, 'insert into public.salles (code, nom) values (''ADM-T'', ''Salle test'')');
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : il ajoute une salle' || coalesce(' — ' || v_msg, ''));

  -- 3. Rôles de direction -------------------------------------------------------------
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('update public.profiles set role = ''chef_service'' where id = %L', v_cible)) like '%direction%',
    'la surveillante ne nomme pas de chef de service');
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('update public.profiles set role = ''administrateur'' where id = %L', v_cible)) like '%direction%',
    'la surveillante ne nomme pas d''administrateur');
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('update public.profiles set role = ''panseur'' where id = %L', v_chef)) like '%direction%',
    'la surveillante ne retire pas son rôle au chef de service');
  v_msg := pg_temp.essayer(v_surv, format('update public.profiles set role = ''instrumentiste'' where id = %L', v_cible));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : la surveillante change un rôle soignant' || coalesce(' — ' || v_msg, ''));
  -- La RLS filtre la ligne (0 ligne modifiée) plutôt que de lever : on regarde le résultat.
  perform pg_temp.essayer(v_chir, format('update public.profiles set role = ''panseur'' where id = %L', v_cible));
  perform pg_temp.verdict((select role from public.profiles where id = v_cible) = 'instrumentiste',
    'le chirurgien ne change pas les rôles');
end;
$suite$;

select ligne from resultat;
do $fin$
begin
  if exists (select 1 from resultat where ligne like 'FAIL%') then
    raise exception 'administrateur : au moins une assertion échoue';
  end if;
  raise notice 'administrateur : toutes les assertions passent';
end;
$fin$;
rollback;
