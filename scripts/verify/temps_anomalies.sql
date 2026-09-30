-- ============================================================================
-- BlocNova — temps opératoire et anomalies (carnet, points 13 et 10), sous RLS
-- Tout est annulé à la fin.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== temps opératoire et anomalies ==='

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

do $suite$
declare
  v_chir uuid; v_chir2 uuid; v_instru uuid; v_pans uuid; v_surv uuid; v_res uuid;
  v_case uuid; v_ano uuid; v_msg text; v_row public.interventions; v_n integer;
begin
  select id into v_chir   from public.profiles where matricule = 'BN-10003';
  select id into v_chir2  from public.profiles where matricule = 'BN-10007';
  select id into v_instru from public.profiles where matricule = 'BN-10004';
  select id into v_pans   from public.profiles where matricule = 'BN-10005';
  select id into v_surv   from public.profiles where role = 'surveillant' limit 1;
  select id into v_res    from public.profiles where role = 'resident' limit 1;

  insert into public.interventions (patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id,
                                    date_prevue, statut, is_synthetic)
  select (select id from public.patients limit 1), (select id from public.actes limit 1),
         (select id from public.salles order by code limit 1), v_chir, v_instru,
         now(), 'patient_pret', true
  returning id into v_case;

  -- ===== Temps opératoire =================================================
  perform pg_temp.verdict(pg_temp.essayer(v_pans, format(
    'select public.enregistrer_temps_operatoire(%L, ''debut'')', v_case)) is not null,
    'le panseur ne renseigne pas le temps opératoire');
  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'select public.enregistrer_temps_operatoire(%L, ''debut'')', v_case)) is not null,
    'le résident non plus');
  perform pg_temp.verdict(pg_temp.essayer(v_chir2, format(
    'select public.enregistrer_temps_operatoire(%L, ''debut'')', v_case)) like '%son propre acte%',
    'un chirurgien ne renseigne pas le temps de l''acte d''un confrère');
  perform pg_temp.verdict(pg_temp.essayer(v_chir, format(
    'select public.enregistrer_temps_operatoire(%L, ''fin'')', v_case)) is not null,
    'la fin ne se note pas avant que l''acte ait commencé');
  perform pg_temp.verdict(pg_temp.essayer(v_chir, format(
    'select public.enregistrer_temps_operatoire(%L, ''debut'', now() + interval ''1 hour'')', v_case)) like '%futur%',
    'une heure dans le futur est refusée');

  v_msg := pg_temp.essayer(v_chir, format(
    'select public.enregistrer_temps_operatoire(%L, ''debut'', now() - interval ''50 minutes'')', v_case));
  select * into v_row from public.interventions where id = v_case;
  perform pg_temp.verdict(v_msg is null and v_row.statut = 'en_cours' and v_row.heure_debut < now() - interval '49 minutes',
    'CONTRÔLE POSITIF : le chirurgien de l''acte note le début, corrigé à 50 min, et l''acte passe en cours');

  perform pg_temp.verdict(pg_temp.essayer(v_instru, format(
    'select public.enregistrer_temps_operatoire(%L, ''fin'', now() - interval ''2 hours'')', v_case)) like '%suivre le début%',
    'une fin avant le début est refusée');
  v_msg := pg_temp.essayer(v_instru, format(
    'select public.enregistrer_temps_operatoire(%L, ''fin'')', v_case));
  perform pg_temp.verdict(v_msg is null and (select heure_fin from public.interventions where id = v_case) is not null,
    'CONTRÔLE POSITIF : l''instrumentiste note la fin');

  -- ===== Anomalies ========================================================
  perform pg_temp.verdict(pg_temp.essayer(v_chir, format(
    'select public.declarer_anomalie(%L, ''materiel'', ''pince défectueuse'')', v_case)) is not null,
    'le chirurgien ne déclare pas l''anomalie (panseur, instrumentiste)');
  perform pg_temp.verdict(pg_temp.essayer(v_pans, format(
    'select public.declarer_anomalie(%L, ''inconnue'', ''x'')', v_case)) like '%Catégorie%',
    'une catégorie inconnue est refusée');
  perform pg_temp.verdict(pg_temp.essayer(v_pans, format(
    'insert into public.anomalies (intervention_id, categorie, description, declaree_par) values (%L, ''autre'', ''direct'', %L)',
    v_case, v_pans)) is not null,
    'aucune écriture directe dans les anomalies');

  v_msg := pg_temp.essayer(v_pans, format(
    'select public.declarer_anomalie(%L, ''materiel'', ''Pince de Kocher défectueuse, remplacée.'')', v_case));
  select id into v_ano from public.anomalies where intervention_id = v_case;
  perform pg_temp.verdict(v_msg is null and v_ano is not null,
    'CONTRÔLE POSITIF : le panseur déclare une anomalie');
  perform pg_temp.verdict(
    (select count(*) from public.alertes where intervention_id = v_case and message like 'Anomalie (materiel)%'
        and destinataire_role in ('surveillant', 'chirurgien')) = 2,
    'la surveillante et le chirurgien sont prévenus');
  perform set_config('request.jwt.claims', json_build_object('sub', v_surv, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.vigilances() where genre = 'anomalie_ouverte' and intervention_id = v_case;
  execute 'reset role';
  perform pg_temp.verdict(v_n = 1, 'l''anomalie ouverte figure dans les vigilances de la surveillante');

  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'select public.resoudre_anomalie(%L, ''vu'')', v_ano)) is not null,
    'le résident ne résout pas une anomalie');
  v_msg := pg_temp.essayer(v_instru, format(
    'select public.resoudre_anomalie(%L, ''Pince remplacée par une pince stérile de la boîte de réserve.'')', v_ano));
  perform pg_temp.verdict(v_msg is null and (select resolue_at from public.anomalies where id = v_ano) is not null,
    'CONTRÔLE POSITIF : l''instrumentiste la résout, par écrit');
  perform pg_temp.verdict(pg_temp.essayer(v_surv, format(
    'select public.resoudre_anomalie(%L, ''encore'')', v_ano)) like '%déjà résolue%',
    'une anomalie résolue ne se résout pas deux fois');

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
  raise notice 'temps opératoire et anomalies : toutes les assertions passent';
end;
$verdict$;

rollback;
