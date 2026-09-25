-- ============================================================================
-- BlocNova — le programme opératoire
--
-- La première étape du circuit manquait : rien ne permettait de programmer une
-- intervention. Ce qui est vérifié ici, ce n'est pas que le formulaire marche,
-- c'est que les règles tiennent quand on les attaque — un rôle qui ne devrait
-- pas programmer, une salle déjà prise, un agent de stérilisation désigné comme
-- chirurgien.
--
-- Les contrôles positifs comptent autant que les refus : une fonction qui
-- refuserait tout passerait les négatifs et rendrait l'écran inutilisable.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== programme opératoire ==='
create temporary table resultat(ligne text) on commit drop;

do $suite$
declare
  v_chef uuid; v_surv uuid; v_pans uuid; v_chir uuid; v_agent uuid; v_instru uuid;
  v_pat uuid; v_acte uuid; v_salle uuid;
  v_id uuid; v_msg text; v_n integer; v_debut timestamptz;
begin
  select id into v_chef   from public.profiles where role='chef_service' limit 1;
  select id into v_surv   from public.profiles where role='surveillant' limit 1;
  select id into v_pans   from public.profiles where role='panseur' limit 1;
  select id into v_chir   from public.profiles where role='chirurgien' limit 1;
  select id into v_instru from public.profiles where role='instrumentiste' limit 1;
  select id into v_agent  from public.profiles where role='agent_sterilisation' limit 1;
  select id into v_pat    from public.patients limit 1;
  select id into v_acte   from public.actes limit 1;
  select id into v_salle  from public.salles order by code limit 1;

  -- Un créneau franchement dans le futur, pour ne rien heurter d'existant.
  v_debut := date_trunc('day', now()) + interval '400 days' + interval '8 hours';

  -- ===== 1. Le chef de service programme ====================================
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_chef, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  v_msg := null;
  begin
    select id into v_id from public.planifier_intervention(
      v_pat, v_acte, v_salle, v_debut, v_chir, v_instru, v_pans);
  exception when others then v_msg := sqlerrm; end;
  execute 'reset role';
  insert into resultat values (
    case when v_msg is null and v_id is not null then 'PASS' else 'FAIL' end
    || '  CONTRÔLE POSITIF : le chef de service programme une intervention'
    || coalesce(' (' || left(v_msg,44) || ')', ''));

  -- Elle naît ouverte, jamais autrement.
  select count(*) into v_n from public.interventions
   where id = v_id and statut = 'planifiee' and not is_synthetic;
  insert into resultat values (
    case when v_n = 1 then 'PASS' else 'FAIL' end
    || '  l''intervention programmée naît « planifiee » et non synthétique');

  -- La durée vient du catalogue quand on ne la donne pas.
  select count(*) into v_n from public.interventions i
    join public.actes a on a.id = i.acte_id
   where i.id = v_id and i.duree_prevue_min = a.duree_estimee_min;
  insert into resultat values (
    case when v_n = 1 then 'PASS' else 'FAIL' end
    || '  la durée prévue est reprise du catalogue de l''acte');

  -- ===== 2. La même salle, le même créneau ==================================
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_chef, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  v_msg := null;
  begin
    perform public.planifier_intervention(
      v_pat, v_acte, v_salle, v_debut + interval '10 minutes', v_chir, v_instru, v_pans);
  exception when others then v_msg := sqlerrm; end;
  execute 'reset role';
  insert into resultat values (
    case when v_msg is not null then 'PASS' else 'FAIL' end
    || '  une salle déjà occupée sur le créneau est refusée');

  -- CONTRÔLE POSITIF : la même salle, plus tard, passe.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_chef, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  v_msg := null;
  begin
    perform public.planifier_intervention(
      v_pat, v_acte, v_salle, v_debut + interval '2 days', v_chir, v_instru, v_pans);
  exception when others then v_msg := sqlerrm; end;
  execute 'reset role';
  insert into resultat values (
    case when v_msg is null then 'PASS' else 'FAIL' end
    || '  CONTRÔLE POSITIF : la même salle à un autre moment reste libre'
    || coalesce(' (' || left(v_msg,40) || ')', ''));

  -- ===== 3. Qui n'a pas le droit ============================================
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_pans, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  v_msg := null;
  begin
    perform public.planifier_intervention(
      v_pat, v_acte, v_salle, v_debut + interval '10 days', v_chir, v_instru, v_pans);
  exception when others then v_msg := sqlerrm; end;
  execute 'reset role';
  insert into resultat values (
    case when v_msg is not null then 'PASS' else 'FAIL' end
    || '  un panseur ne programme pas');

  -- Le surveillant, lui, programme : c'est son métier.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_surv, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  v_msg := null;
  begin
    perform public.planifier_intervention(
      v_pat, v_acte, v_salle, v_debut + interval '12 days', v_chir, v_instru, v_pans);
  exception when others then v_msg := sqlerrm; end;
  execute 'reset role';
  insert into resultat values (
    case when v_msg is null then 'PASS' else 'FAIL' end
    || '  CONTRÔLE POSITIF : le surveillant programme aussi'
    || coalesce(' (' || left(v_msg,40) || ')', ''));

  -- ===== 4. Une équipe cohérente ============================================
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_chef, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  v_msg := null;
  begin
    perform public.planifier_intervention(
      v_pat, v_acte, v_salle, v_debut + interval '20 days', v_agent, v_instru, v_pans);
  exception when others then v_msg := sqlerrm; end;
  execute 'reset role';
  insert into resultat values (
    case when v_msg is not null then 'PASS' else 'FAIL' end
    || '  un agent de stérilisation ne peut pas être désigné chirurgien');

  -- ===== 5. La liste qui remplit le formulaire ==============================
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_chef, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.equipe_disponible();
  execute 'reset role';
  insert into resultat values (
    case when v_n > 0 then 'PASS' else 'FAIL' end
    || '  CONTRÔLE POSITIF : l''équipe assignable est lisible (' || v_n || ')');

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_chef, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.equipe_disponible()
   where role not in ('chirurgien','instrumentiste','panseur');
  execute 'reset role';
  insert into resultat values (
    case when v_n = 0 then 'PASS' else 'FAIL' end
    || '  elle ne propose que des rôles affectables à une intervention');

  -- ===== 6. Le vocabulaire ==================================================
  select count(*) into v_n from public.salles where code like 'Bloc%';
  insert into resultat values (
    case when v_n = 0 then 'PASS' else 'FAIL' end
    || '  aucune salle ne s''appelle « Bloc » : le bloc est le service');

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
  raise notice 'programme : toutes les assertions passent';
end;
$verdict$;

rollback;
