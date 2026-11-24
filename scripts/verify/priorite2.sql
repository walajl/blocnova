-- ============================================================================
-- BlocNova — 2.0 : stocks, matériel suivi, implants, prélèvements, gardes.
-- Tout est annulé.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== priorité 2 ==='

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

do $suite$
declare
  v_instru uuid; v_agent uuid; v_surv uuid; v_chir uuid; v_pans uuid; v_resident uuid;
  v_cons uuid; v_stock integer; v_cas uuid; v_mat uuid; v_msg text;
begin
  select id into v_instru   from public.profiles where role = 'instrumentiste' and actif order by matricule limit 1;
  select id into v_agent    from public.profiles where role = 'agent_sterilisation' and actif order by matricule limit 1;
  select id into v_surv     from public.profiles where role = 'surveillant' and actif order by matricule limit 1;
  select id into v_chir     from public.profiles where role = 'chirurgien' and actif order by matricule limit 1;
  select id into v_pans     from public.profiles where role = 'panseur' and actif order by matricule limit 1;
  select id into v_resident from public.profiles where role = 'resident' and actif order by matricule limit 1;

  -- 1. Stocks ------------------------------------------------------------------
  select id into v_cons from public.consommables where code = 'LAM-15';
  update public.consommables set stock = 12, seuil_alerte = 10 where id = v_cons;
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.entree_stock(%L, 10)', v_cons)) is not null,
    'l''instrumentiste ne fait pas les entrées de stock');
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('select public.entree_stock(%L, 10, %L, %L)', v_cons, 'L1', current_date - 1)) like '%périmé%',
    'un lot périmé n''entre pas en stock');
  v_msg := pg_temp.essayer(v_surv, format('select public.entree_stock(%L, 10, %L, %L)', v_cons, 'L2', current_date + 300));
  perform pg_temp.verdict(v_msg is null and (select stock from public.consommables where id = v_cons) = 22,
    'CONTRÔLE POSITIF : la surveillante enregistre une livraison' || coalesce(' — ' || v_msg, ''));

  insert into public.interventions (patient_id, acte_id, chirurgien_id, date_prevue, statut, is_synthetic)
  values ((select id from public.patients order by mrn limit 1), (select id from public.actes order by code limit 1),
          v_chir, now(), 'en_cours', true)
  returning id into v_cas;
  insert into public.intervention_consommables (intervention_id, consommable_id, quantite_initiale) values (v_cas, v_cons, 15);
  perform pg_temp.verdict((select stock from public.consommables where id = v_cons) = 7,
    'les lames ouvertes sortent du stock');
  perform pg_temp.verdict(
    exists (select 1 from public.alertes where message like 'Stock bas : Lame de bistouri n° 15%' and acquittee_at is null),
    'le passage sous le seuil alerte la surveillante');
  v_msg := pg_temp.essayer(v_surv, format('select public.inventaire_stock(%L, 30)', v_cons));
  perform pg_temp.verdict(v_msg is null and (select stock from public.consommables where id = v_cons) = 30,
    'CONTRÔLE POSITIF : l''inventaire remplace le stock calculé' || coalesce(' — ' || v_msg, ''));

  -- 2. Matériel suivi ------------------------------------------------------------
  insert into public.materiels (code, libelle, categorie) values ('TEST-END', 'Endoscope de test', 'endoscope') returning id into v_mat;
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, format('select public.controler_materiel(%L, %L, %L)', v_mat, 'retraitement', '{"aspect": true}')) like '%étanchéité%',
    'un endoscope en retraitement exige son test d''étanchéité');
  perform pg_temp.verdict(
    pg_temp.essayer(v_resident, format('select public.controler_materiel(%L, %L, %L, true)', v_mat, 'retraitement', '{"aspect": true}')) is not null,
    'le résident ne contrôle pas le matériel');
  v_msg := pg_temp.essayer(v_agent, format('select public.controler_materiel(%L, %L, %L, false, %L)', v_mat, 'retraitement', '{"aspect": true}', 'Fuite au test'));
  perform pg_temp.verdict(v_msg is null and (select statut from public.materiels where id = v_mat) = 'hors_service',
    'un test d''étanchéité raté met l''endoscope hors service' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(
    exists (select 1 from public.anomalies where materiel_id = v_mat and gravite = 'critique' and resolue_at is null),
    'et ouvre une non-conformité critique');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.controler_materiel(%L, %L, %L)', v_mat, 'avant_utilisation', '{"aspect": true}')) like '%hors service%',
    'un matériel hors service ne se déclare pas disponible par un simple contrôle');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.remettre_materiel_en_service(%L, %L)', v_mat, 'réparé')) is not null,
    'l''instrumentiste ne le remet pas en service');
  v_msg := pg_temp.essayer(v_surv, format('select public.remettre_materiel_en_service(%L, %L)', v_mat, 'Réparé, test refait conforme'));
  perform pg_temp.verdict(v_msg is null and (select statut from public.materiels where id = v_mat) = 'disponible'
      and not exists (select 1 from public.anomalies where materiel_id = v_mat and resolue_at is null),
    'CONTRÔLE POSITIF : remise en service validée, non-conformité close' || coalesce(' — ' || v_msg, ''));

  -- 3. Implants -----------------------------------------------------------------------
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.enregistrer_implant(%L, %L, %L, %L)', v_cas, 'Prothèse', 'REF-1', '  ')) is not null,
    'un implant sans lot est refusé');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.enregistrer_implant(%L, %L, %L, %L, %L)', v_cas, 'Prothèse', 'REF-1', 'LOT-9', current_date - 1)) like '%périmé%',
    'un implant périmé est refusé');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.enregistrer_implant(%L, %L, %L, %L, %L, %L)', v_cas, 'Prothèse de genou', 'PTG-4', 'LOT-9', current_date + 400, 'T4')) is null,
    'CONTRÔLE POSITIF : l''implant posé est tracé (référence, lot, taille)');

  -- 4. Prélèvements -------------------------------------------------------------------
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, format('select public.enregistrer_prelevement(%L, %L, %L, %L, null, false, %L)', v_cas, 'Biopsie', 'Côlon', 'Pot formolé', 'Anapath')) like '%concorde%',
    'une demande non concordante bloque l''envoi');
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, format('select public.enregistrer_prelevement(%L, %L, %L, %L, null, true, %L)', v_cas, 'Biopsie', 'Côlon', 'Pot formolé', 'Anapath')) is null,
    'CONTRÔLE POSITIF : le prélèvement complet est tracé et transmis');

  -- 5. Gardes --------------------------------------------------------------------------
  insert into public.absences_personnel (profile_id, jour, motif, created_by) values (v_instru, current_date + 5, 'conge', v_surv);
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('select public.planifier_garde(%L, %L, %L)', v_instru, current_date + 5, 'nuit')) like '%absente%',
    'une personne absente n''est pas mise de garde');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.planifier_garde(%L, %L, %L)', v_pans, current_date + 5, 'nuit')) is not null,
    'seule la surveillante planifie les gardes');
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('select public.planifier_garde(%L, %L, %L)', v_pans, current_date + 5, 'nuit')) is null,
    'CONTRÔLE POSITIF : la surveillante met un présent de garde');
end;
$suite$;

select ligne from resultat;
do $fin$
begin
  if exists (select 1 from resultat where ligne like 'FAIL%') then
    raise exception 'priorité 2 : au moins une assertion échoue';
  end if;
  raise notice 'priorité 2 : toutes les assertions passent';
end;
$fin$;
rollback;
