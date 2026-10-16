-- ============================================================================
-- BlocNova — dessins du catalogue : lus par le personnel, écrits par personne
-- depuis l'application. Tout est annulé.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== dessins du catalogue ==='

create temporary table resultat(ligne text) on commit drop;

create function pg_temp.verdict(p_ok boolean, p_nom text) returns void
language sql as $$
  insert into resultat values ((case when p_ok then 'PASS  ' else 'FAIL  ' end) || p_nom);
$$;

create function pg_temp.essayer(p_sub uuid, p_role text, p_sql text) returns text
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_sub, 'role', p_role)::text, true);
  begin
    execute format('set local role %I', p_role);
    execute p_sql;
    execute 'reset role';
    return null;
  exception when others then
    execute 'reset role';
    return coalesce(sqlerrm, 'refus');
  end;
end;
$$;

do $suite$
declare
  v_agent uuid; v_chir uuid; v_ins uuid; v_n integer; v_msg text;
begin
  select id into v_agent from public.profiles where role = 'agent_sterilisation' limit 1;
  select id into v_chir  from public.profiles where role = 'chirurgien' limit 1;
  select id into v_ins   from public.instruments order by code limit 1;
  delete from public.instrument_dessins where instrument_id = v_ins;
  insert into public.instrument_dessins (instrument_id, mime, contenu, source)
  values (v_ins, 'image/jpeg', 'AAAA', 'essai');

  perform set_config('request.jwt.claims', json_build_object('sub', v_chir, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_n from public.instrument_dessins where instrument_id = v_ins;
  reset role;
  perform pg_temp.verdict(v_n = 1, 'CONTRÔLE POSITIF : le personnel connecté voit le dessin');

  perform pg_temp.verdict(
    pg_temp.essayer(null, 'anon', 'select contenu from public.instrument_dessins limit 1') is not null,
    'sans connexion, aucun dessin');
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, 'authenticated', format(
      'insert into public.instrument_dessins (instrument_id, mime, contenu, source) select id, %L, %L, %L from public.instruments where id <> %L limit 1',
      'image/jpeg', 'AAAA', 'pirate', v_ins)) is not null,
    'l''application n''ajoute pas de dessin');
  v_msg := pg_temp.essayer(v_agent, 'authenticated', format(
    'update public.instrument_dessins set contenu = %L where instrument_id = %L', 'BBBB', v_ins));
  perform pg_temp.verdict(v_msg is not null or (select contenu from public.instrument_dessins where instrument_id = v_ins) = 'AAAA',
    'ni n''en remplace un');
  v_msg := pg_temp.essayer(v_agent, 'authenticated', format(
    'delete from public.instrument_dessins where instrument_id = %L', v_ins));
  perform pg_temp.verdict(v_msg is not null or exists (select 1 from public.instrument_dessins where instrument_id = v_ins),
    'ni n''en efface un');
end;
$suite$;

select ligne from resultat;
do $fin$
begin
  if exists (select 1 from resultat where ligne like 'FAIL%') then
    raise exception 'dessins : au moins une assertion échoue';
  end if;
  raise notice 'dessins : toutes les assertions passent';
end;
$fin$;
rollback;
