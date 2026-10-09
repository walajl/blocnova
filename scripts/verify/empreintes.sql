-- ============================================================================
-- BlocNova — empreintes d'instruments (carnet, point 5), sous RLS
-- Qui peut apprendre un instrument à l'IA, et ce que la base refuse d'avaler.
-- Tout est annulé à la fin.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== empreintes d''instruments ==='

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
  v_agent uuid; v_surv uuid; v_chef uuid; v_chir uuid; v_pans uuid; v_instru uuid; v_res uuid;
  v_ins uuid; v_autre uuid; v_n integer; v_msg text; v_role text;
  -- Une empreinte plausible : 1 024 nombres finis.
  v_bon constant text := 'array_fill(0.03::real, array[1024])';
  v_appel text;
begin
  select id into v_agent  from public.profiles where role = 'agent_sterilisation' limit 1;
  select id into v_surv   from public.profiles where role = 'surveillant' limit 1;
  select id into v_chef   from public.profiles where role = 'chef_service' limit 1;
  select id into v_chir   from public.profiles where role = 'chirurgien' limit 1;
  select id into v_pans   from public.profiles where role = 'panseur' limit 1;
  select id into v_instru from public.profiles where role = 'instrumentiste' limit 1;
  select id into v_res    from public.profiles where role = 'resident' limit 1;
  select id into v_ins    from public.instruments where code = 'INS-PIN-KOC';
  select id into v_autre  from public.instruments where code = 'INS-CIS-MAY';

  -- Ce que la démonstration aurait déjà appris ne doit pas fausser les comptes.
  delete from public.instrument_empreintes;

  v_appel := format('select public.enregistrer_empreinte(%L, %s, ''modele_test'')', v_ins, v_bon);

  -- ===== Qui apprend ======================================================
  v_msg := pg_temp.essayer(v_agent, v_appel);
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : l''agent de stérilisation apprend un instrument' || coalesce(' — ' || v_msg, ''));
  select count(*) into v_n from public.instrument_empreintes where instrument_id = v_ins and created_by = v_agent;
  perform pg_temp.verdict(v_n = 1, 'l''empreinte est enregistrée à son nom');

  v_msg := pg_temp.essayer(v_surv, v_appel);
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : la surveillante aussi');

  foreach v_role in array array['chef_service', 'chirurgien', 'panseur', 'instrumentiste', 'resident'] loop
    v_msg := pg_temp.essayer(
      (select id from public.profiles where role = v_role::public.app_role limit 1), v_appel);
    perform pg_temp.verdict(v_msg like '%revient à la stérilisation%', v_role || ' n''apprend rien à l''IA');
  end loop;
  select count(*) into v_n from public.instrument_empreintes;
  perform pg_temp.verdict(v_n = 2, 'aucun de ces refus n''a laissé de ligne');

  -- ===== Ce que la base refuse d'avaler ===================================
  v_msg := pg_temp.essayer(v_agent, format(
    'select public.enregistrer_empreinte(%L, array[0.1, 0.2, 0.3]::real[], ''modele_test'')', v_ins));
  perform pg_temp.verdict(v_msg like '%Empreinte invalide%', 'une empreinte de trois nombres est refusée');
  v_msg := pg_temp.essayer(v_agent, format(
    'select public.enregistrer_empreinte(%L, array_fill(''NaN''::real, array[1024]), ''modele_test'')', v_ins));
  perform pg_temp.verdict(v_msg like '%Empreinte invalide%', 'une empreinte de NaN est refusée');
  v_msg := pg_temp.essayer(v_agent, format(
    'select public.enregistrer_empreinte(%L, array_fill(null::real, array[1024]), ''modele_test'')', v_ins));
  perform pg_temp.verdict(v_msg like '%Empreinte invalide%', 'une empreinte de valeurs nulles est refusée');
  v_msg := pg_temp.essayer(v_agent, format(
    'select public.enregistrer_empreinte(%L, array_fill(0.03::real, array[32, 32]), ''modele_test'')', v_ins));
  perform pg_temp.verdict(v_msg like '%Empreinte invalide%', 'une empreinte à deux dimensions est refusée');
  v_msg := pg_temp.essayer(v_agent, format(
    'select public.enregistrer_empreinte(%L, %s, ''  '')', v_ins, v_bon));
  perform pg_temp.verdict(v_msg like '%Modèle non précisé%', 'une empreinte sans modèle est refusée');
  v_msg := pg_temp.essayer(v_agent, format(
    'select public.enregistrer_empreinte(%L, %s, ''modele_test'')', gen_random_uuid(), v_bon));
  perform pg_temp.verdict(v_msg like '%Instrument introuvable%', 'un instrument inconnu est refusé');

  -- ===== Pas d'écriture à côté des fonctions ==============================
  v_msg := pg_temp.essayer(v_agent, format(
    'insert into public.instrument_empreintes (instrument_id, vecteur, modele, created_by) values (%L, %s, ''modele_test'', %L)',
    v_ins, v_bon, v_agent));
  perform pg_temp.verdict(v_msg is not null, 'l''agent n''insère pas une empreinte par INSERT direct');
  v_msg := pg_temp.essayer(v_agent, 'update public.instrument_empreintes set instrument_id = ' || quote_literal(v_autre));
  select count(*) into v_n from public.instrument_empreintes where instrument_id = v_autre;
  perform pg_temp.verdict(v_n = 0, 'ni ne rattache une empreinte à un autre instrument par UPDATE direct');
  v_msg := pg_temp.essayer(v_agent, 'delete from public.instrument_empreintes');
  select count(*) into v_n from public.instrument_empreintes;
  perform pg_temp.verdict(v_n = 2, 'ni n''efface les empreintes par DELETE direct');

  -- ===== Lecture ==========================================================
  v_n := pg_temp.compter(v_res, 'select 1 from public.instrument_empreintes');
  perform pg_temp.verdict(v_n = 2, 'CONTRÔLE POSITIF : le personnel connecté lit les empreintes');

  -- ===== La borne =========================================================
  insert into public.instrument_empreintes (instrument_id, vecteur, modele, created_by)
  select v_autre, array_fill(0.03::real, array[1024]), 'modele_test', v_agent from generate_series(1, 30);
  v_msg := pg_temp.essayer(v_agent, format(
    'select public.enregistrer_empreinte(%L, %s, ''modele_test'')', v_autre, v_bon));
  perform pg_temp.verdict(v_msg like '%Trente photos au plus%', 'la trente et unième photo d''un instrument est refusée');

  -- ===== Le journal =======================================================
  v_msg := pg_temp.essayer(v_agent, format(
    'select public.journaliser_reconnaissance(''modele_test'', %L::jsonb, %L, 120)',
    json_build_array(json_build_object('instrument_id', v_ins, 'score', 0.81)), v_ins));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : une proposition confirmée est journalisée' || coalesce(' — ' || v_msg, ''));
  select count(*) into v_n from public.ai_suggestions
   where module = 'instrument_recognition' and accepted and accepted_by = v_agent
     and (output ->> 'retenu')::uuid = v_ins and (input_summary ->> 'photos_apprises')::int = 32;
  perform pg_temp.verdict(v_n = 1, 'avec l''instrument retenu, son auteur et ce que l''IA avait appris');

  -- Compté avant et après : sur une base en service, l'agent a déjà un journal.
  select count(*) into v_n from public.ai_suggestions
   where module = 'instrument_recognition' and accepted = false and accepted_by = v_agent;
  v_msg := pg_temp.essayer(v_agent, 'select public.journaliser_reconnaissance(''modele_test'', ''[]''::jsonb)');
  perform pg_temp.verdict(
    v_msg is null and (select count(*) from public.ai_suggestions
                        where module = 'instrument_recognition' and accepted = false and accepted_by = v_agent) = v_n + 1,
    'une proposition écartée est journalisée comme refusée');

  v_msg := pg_temp.essayer(v_agent, 'select public.journaliser_reconnaissance(''modele_test'', ''{"a":1}''::jsonb)');
  perform pg_temp.verdict(v_msg like '%Propositions invalides%', 'le journal refuse autre chose qu''une liste');
  v_msg := pg_temp.essayer(v_pans, 'select public.journaliser_reconnaissance(''modele_test'', ''[]''::jsonb)');
  perform pg_temp.verdict(v_msg like '%Rôle non autorisé%', 'le panseur n''écrit pas dans ce journal');

  -- ===== Oublier ==========================================================
  v_msg := pg_temp.essayer(v_chir, format('select public.oublier_empreintes(%L)', v_ins));
  select count(*) into v_n from public.instrument_empreintes where instrument_id = v_ins;
  perform pg_temp.verdict(v_msg like '%revient à la stérilisation%' and v_n = 2, 'le chirurgien ne fait rien oublier à l''IA');
  v_msg := pg_temp.essayer(v_agent, format('select public.oublier_empreintes(%L)', v_ins));
  select count(*) into v_n from public.instrument_empreintes where instrument_id = v_ins;
  perform pg_temp.verdict(v_msg is null and v_n = 0, 'CONTRÔLE POSITIF : l''agent fait oublier les photos d''un instrument');
  select count(*) into v_n from public.instrument_empreintes where instrument_id = v_autre;
  perform pg_temp.verdict(v_n = 30, 'et seulement celles de cet instrument');

  -- ===== Références publiques, chargées d'avance =========================
  insert into public.instrument_empreintes (instrument_id, vecteur, modele, origine, source)
  select v_ins, array_fill(0.03::real, array[1024]), 'modele_test', 'reference', 'jeu public de test'
    from generate_series(1, 40);
  v_msg := pg_temp.essayer(v_agent, v_appel);
  perform pg_temp.verdict(v_msg is null, 'les références ne comptent pas dans la borne de trente photos');
  v_msg := pg_temp.essayer(v_agent, format('select public.oublier_empreintes(%L)', v_ins));
  select count(*) into v_n from public.instrument_empreintes where instrument_id = v_ins and origine = 'reference';
  perform pg_temp.verdict(v_msg is null and v_n = 40, 'oublier retire les photos de l''hôpital, pas les références');
  select count(*) into v_n from public.instrument_empreintes where instrument_id = v_ins and origine = 'hopital';
  perform pg_temp.verdict(v_n = 0, 'les photos de l''hôpital, elles, sont bien oubliées');
  begin
    insert into public.instrument_empreintes (instrument_id, vecteur, modele, origine)
    values (v_ins, array_fill(0.03::real, array[1024]), 'modele_test', 'hopital');
    perform pg_temp.verdict(false, 'une photo de l''hôpital sans auteur est refusée');
  exception when check_violation then
    perform pg_temp.verdict(true, 'une photo de l''hôpital sans auteur est refusée');
  end;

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
  raise notice 'empreintes : toutes les assertions passent';
end;
$verdict$;

rollback;
