-- ============================================================================
-- BlocNova — recherche et recommandations (carnet, points 12, 8, 11)
-- La recherche est SECURITY INVOKER : elle ne doit rien révéler que RLS cache.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== recherche et recommandations ==='

create temporary table resultat(ligne text) on commit drop;

create function pg_temp.verdict(p_ok boolean, p_nom text) returns void
language sql as $$
  insert into resultat values ((case when p_ok then 'PASS  ' else 'FAIL  ' end) || p_nom);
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
  v_agent uuid; v_res uuid; v_chef uuid; v_case uuid; v_n integer; v_reco jsonb;
begin
  select id into v_agent from public.profiles where role = 'agent_sterilisation' limit 1;
  select id into v_res   from public.profiles where role = 'resident' limit 1;
  select id into v_chef  from public.profiles where role = 'chef_service' limit 1;

  perform pg_temp.verdict(public.sans_accents('Césarienne') = 'cesarienne', 'la comparaison ignore accents et casse');

  v_n := pg_temp.compter(v_res, $q$select 1 from public.rechercher('cesar') where genre = 'intervention'$q$);
  perform pg_temp.verdict(v_n > 0, 'CONTRÔLE POSITIF : « cesar » trouve les césariennes (résident)');

  v_n := pg_temp.compter(v_agent, $q$select 1 from public.rechercher('cesar') where genre in ('intervention', 'patient')$q$);
  perform pg_temp.verdict(v_n = 0, 'l''agent de stérilisation ne trouve aucun patient ni acte');
  v_n := pg_temp.compter(v_agent, $q$select 1 from public.rechercher('TRAY-11') where genre = 'boite'$q$);
  perform pg_temp.verdict(v_n > 0, 'CONTRÔLE POSITIF : l''agent trouve les boîtes');

  v_n := pg_temp.compter(v_chef, $q$select 1 from public.rechercher('kocher') where genre = 'instrument'$q$);
  -- >= 1 since the Holtex catalogue (15/10): « Pince de Rochester-Péan (Kocher sans griffes) » matches too.
  perform pg_temp.verdict(v_n >= 1, 'un instrument se trouve par son nom');
  v_n := pg_temp.compter(v_chef, $q$select 1 from public.rechercher('equipe a') where genre = 'equipe'$q$);
  perform pg_temp.verdict(v_n = 1, 'une équipe se trouve par son nom, sans accent');
  v_n := pg_temp.compter(v_chef, $q$select 1 from public.rechercher('bloc b') where genre = 'salle'$q$);
  perform pg_temp.verdict(v_n = 3, 'les trois salles du bloc B se trouvent par le bloc');
  v_n := pg_temp.compter(v_chef, $q$select 1 from public.rechercher('x')$q$);
  perform pg_temp.verdict(v_n = 0, 'une saisie d''un caractère ne rend rien');

  select id into v_case from public.interventions where id::text like 'cccccccc-%0005';
  perform set_config('request.jwt.claims', json_build_object('sub', v_res, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_reco := public.recommandations_intervention(v_case);
  execute 'reset role';
  perform pg_temp.verdict((v_reco ->> 'suffisant')::boolean and (v_reco ->> 'cas')::int >= 5,
    'la recommandation repose sur au moins cinq cas clos');
  perform pg_temp.verdict(jsonb_array_length(v_reco -> 'instruments') > 0 and jsonb_array_length(v_reco -> 'plateaux') > 0,
    'elle propose des plateaux et les instruments qu''ils contiennent');
  perform pg_temp.verdict((v_reco ->> 'duree_mediane_min') is not null, 'elle donne la durée habituelle');

  perform set_config('request.jwt.claims', json_build_object('sub', v_agent, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_reco := public.recommandations_intervention(v_case);
  execute 'reset role';
  perform pg_temp.verdict((v_reco ->> 'cas')::int = 0, 'l''agent de stérilisation n''en tire aucun historique patient');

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
  raise notice 'recherche et recommandations : toutes les assertions passent';
end;
$verdict$;

rollback;
