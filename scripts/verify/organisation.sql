-- ============================================================================
-- BlocNova — 2.1 : réservation, remplacement, composition versionnée,
-- historique, tâches de la stérilisation, coûts. Tout est annulé.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== organisation (2.1) ==='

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
  v_instru uuid; v_agent uuid; v_surv uuid; v_chir uuid; v_resident uuid;
  v_a uuid; v_b uuid; v_boite public.boites; v_autre uuid; v_sale uuid; v_instr uuid; v_msg text;
begin
  select id into v_instru   from public.profiles where role = 'instrumentiste' and actif order by matricule limit 1;
  select id into v_agent    from public.profiles where role = 'agent_sterilisation' and actif order by matricule limit 1;
  select id into v_surv     from public.profiles where role = 'surveillant' and actif order by matricule limit 1;
  select id into v_chir     from public.profiles where role = 'chirurgien' and actif order by matricule limit 1;
  select id into v_resident from public.profiles where role = 'resident' and actif order by matricule limit 1;

  -- Deux boîtes stériles du même type, une boîte non stérile.
  select b.* into v_boite from public.boites b
   where b.statut = 'sterile' and (b.date_expiration is null or b.date_expiration > now())
     and exists (select 1 from public.boites o where o.type = b.type and o.id <> b.id and o.statut = 'sterile'
                   and (o.date_expiration is null or o.date_expiration > now()))
   order by b.code limit 1;
  select id into v_autre from public.boites where type = v_boite.type and id <> v_boite.id and statut = 'sterile'
     and (date_expiration is null or date_expiration > now()) order by code limit 1;
  update public.boites set statut = 'a_steriliser' where id = (
    select id from public.boites where id not in (v_boite.id, v_autre) order by code limit 1) returning id into v_sale;

  -- Two cases the same Tunis day at fixed hours: « now + 1 h / + 2 h » crossed midnight after 22:00.
  insert into public.interventions (patient_id, acte_id, chirurgien_id, date_prevue, statut, is_synthetic)
  values ((select id from public.patients order by mrn limit 1), (select id from public.actes order by code limit 1),
          v_chir, ((now() at time zone 'Africa/Tunis')::date + time '10:00') at time zone 'Africa/Tunis', 'planifiee', true) returning id into v_a;
  insert into public.interventions (patient_id, acte_id, chirurgien_id, date_prevue, statut, is_synthetic)
  values ((select id from public.patients order by mrn limit 1), (select id from public.actes order by code limit 1),
          v_chir, ((now() at time zone 'Africa/Tunis')::date + time '11:00') at time zone 'Africa/Tunis', 'planifiee', true) returning id into v_b;

  -- 1. Réservation --------------------------------------------------------------
  perform pg_temp.verdict(
    pg_temp.essayer(v_resident, format('select public.reserver_boite(%L, %L)', v_a, v_boite.id)) is not null,
    'le résident ne réserve pas');
  v_msg := pg_temp.essayer(v_instru, format('select public.reserver_boite(%L, %L)', v_a, v_boite.id));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : l''instrumentiste réserve une boîte' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('select public.reserver_boite(%L, %L)', v_b, v_boite.id)) like '%déjà réservée%',
    'une boîte réservée ne se réserve pas pour une autre intervention du jour');
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('select public.reserver_boite(%L, %L, true)', v_b, v_boite.id)) is null,
    'CONTRÔLE POSITIF : elle se réserve en secours');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.scanner_boite_intervention(%L, %L)', v_b, v_boite.qr_hash)) like '%réservé%',
    'le scan refuse la boîte réservée pour une autre intervention');

  -- 2. Remplacement ----------------------------------------------------------------
  perform pg_temp.verdict(
    pg_temp.compter(v_agent, format('select * from public.remplacements_possibles(%L) where boite_id = %L', v_boite.id, v_autre)) = 1,
    'une boîte stérile du même type est proposée en remplacement');
  perform pg_temp.verdict(
    pg_temp.compter(v_agent, format('select * from public.remplacements_possibles(%L) where boite_id = %L', v_boite.id, v_sale)) = 0,
    'une boîte non stérile n''est jamais proposée');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.remplacer_boite(%L, %L, %L, %L)', v_a, v_boite.id, v_autre, ' ')) like '%motif%',
    'un remplacement sans motif est refusé');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.remplacer_boite(%L, %L, %L, %L)', v_a, v_boite.id, v_sale, 'test')) is not null,
    'remplacer par une boîte non stérile est refusé');
  v_msg := pg_temp.essayer(v_instru, format('select public.remplacer_boite(%L, %L, %L, %L)', v_a, v_boite.id, v_autre, 'Emballage déchiré'));
  perform pg_temp.verdict(v_msg is null
      and exists (select 1 from public.reservations_boite where intervention_id = v_a and boite_id = v_autre)
      and not exists (select 1 from public.reservations_boite where intervention_id = v_a and boite_id = v_boite.id),
    'CONTRÔLE POSITIF : le remplacement validé déplace la réservation' || coalesce(' — ' || v_msg, ''));

  -- 3. Composition versionnée ---------------------------------------------------------
  select instrument_id into v_instr from public.boite_instruments where boite_id = v_boite.id limit 1;
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, format('select public.modifier_composition(%L, %L, 3, %L)', v_boite.id, v_instr, '')) like '%motif%',
    'une modification de composition sans motif est refusée');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.modifier_composition(%L, %L, 3, %L)', v_boite.id, v_instr, 'x')) is not null,
    'l''instrumentiste ne modifie pas une composition');
  v_msg := pg_temp.essayer(v_agent, format('select public.modifier_composition(%L, %L, 3, %L)', v_boite.id, v_instr, 'Ajout demandé par le Dr'));
  perform pg_temp.verdict(v_msg is null and exists (select 1 from public.composition_historique
      where boite_id = v_boite.id and instrument_id = v_instr and nouvelle = 3 and motif = 'Ajout demandé par le Dr' and fait_par = v_agent),
    'CONTRÔLE POSITIF : la modification est versionnée avec motif et auteur' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.essayer(v_agent, format('update public.boite_instruments set quantite_attendue = 4 where boite_id = %L and instrument_id = %L', v_boite.id, v_instr));
  perform pg_temp.verdict(exists (select 1 from public.composition_historique
      where boite_id = v_boite.id and instrument_id = v_instr and ancienne = 3 and nouvelle = 4),
    'une écriture directe est versionnée elle aussi');

  -- 4. Historique ------------------------------------------------------------------------
  perform pg_temp.verdict(
    pg_temp.compter(v_chir, format('select * from public.historique_boite(%L) where quoi in (%L, %L)', v_boite.id, 'composition', 'remplacement')) >= 2,
    'l''historique montre la composition et le remplacement');

  -- 5. Tâches de la stérilisation ----------------------------------------------------------
  perform pg_temp.verdict(pg_temp.compter(v_chir, 'select * from public.taches_sterilisation()') = 0,
    'le chirurgien ne lit pas la liste des tâches de la stérilisation');
  perform pg_temp.verdict(pg_temp.compter(v_agent, format('select * from public.taches_sterilisation() where boite_id = %L', v_sale)) = 1,
    'CONTRÔLE POSITIF : l''agent voit la boîte à stériliser');
  perform pg_temp.essayer(v_agent, format('select public.prendre_boite(%L)', v_sale));
  perform pg_temp.verdict((select pris_par from public.boites where id = v_sale) = v_agent, '« Je m''en occupe » marque la boîte');
  perform pg_temp.essayer(v_agent, format('select public.prendre_boite(%L)', v_sale));
  perform pg_temp.verdict((select pris_par from public.boites where id = v_sale) is null, 'un second appui la rend');

  -- 6. Coûts ----------------------------------------------------------------------------------
  perform pg_temp.verdict(pg_temp.compter(v_chir, 'select * from public.couts_periode(current_date - 30, current_date + 1)') = 0,
    'le chirurgien ne lit pas les coûts');
  perform pg_temp.verdict(pg_temp.compter(v_surv, 'select * from public.couts_periode(current_date - 30, current_date + 1)') > 0,
    'CONTRÔLE POSITIF : la surveillante lit les coûts par intervention');
end;
$suite$;

select ligne from resultat;
do $fin$
begin
  if exists (select 1 from resultat where ligne like 'FAIL%') then
    raise exception 'organisation : au moins une assertion échoue';
  end if;
  raise notice 'organisation : toutes les assertions passent';
end;
$fin$;
rollback;
