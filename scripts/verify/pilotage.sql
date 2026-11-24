-- ============================================================================
-- BlocNova — 2.2 : retards, alerte de 18 h, charge du personnel, photo d'une
-- non-conformité, anonymisation. Tout est annulé.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== pilotage (2.2) ==='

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
  v_instru uuid; v_agent uuid; v_surv uuid; v_chef uuid; v_chir uuid; v_resident uuid;
  v_cas uuid; v_demain uuid; v_acte uuid; v_nc uuid; v_pat uuid; v_n integer; v_msg text;
begin
  select id into v_instru   from public.profiles where role = 'instrumentiste' and actif order by matricule limit 1;
  select id into v_agent    from public.profiles where role = 'agent_sterilisation' and actif order by matricule limit 1;
  select id into v_surv     from public.profiles where role = 'surveillant' and actif order by matricule limit 1;
  select id into v_chef     from public.profiles where role = 'chef_service' and actif order by matricule limit 1;
  select id into v_chir     from public.profiles where role = 'chirurgien' and actif order by matricule limit 1;
  select id into v_resident from public.profiles where role = 'resident' and actif order by matricule limit 1;
  select id into v_acte from public.actes order by code limit 1;

  insert into public.interventions (patient_id, acte_id, chirurgien_id, date_prevue, heure_debut, statut, is_synthetic)
  values ((select id from public.patients order by mrn limit 1), v_acte, v_chir, now() - interval '2 hours',
          now() - interval '80 minutes', 'en_cours', true) returning id into v_cas;

  -- 1. Retards ------------------------------------------------------------------
  perform pg_temp.verdict(
    pg_temp.essayer(v_resident, format('select public.declarer_retard(%L, %L)', v_cas, 'urgence')) is not null,
    'le résident ne déclare pas de retard');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.declarer_retard(%L, %L)', v_cas, 'autre')) like '%Précisez%',
    '« autre » sans précision est refusé');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.declarer_retard(%L, %L)', v_cas, 'n_importe_quoi')) is not null,
    'une cause hors liste est refusée');
  v_msg := pg_temp.essayer(v_instru, format('select public.declarer_retard(%L, %L)', v_cas, 'materiel_indisponible'));
  perform pg_temp.verdict(v_msg is null and (select motif_retard from public.interventions where id = v_cas) = 'materiel_indisponible',
    'CONTRÔLE POSITIF : l''instrumentiste déclare la cause du retard' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(pg_temp.compter(v_chir, 'select * from public.statistiques_retards(current_date - 1, current_date)') = 0,
    'le chirurgien ne lit pas les statistiques de retard');
  perform pg_temp.verdict(
    pg_temp.compter(v_surv, format('select * from public.statistiques_retards(current_date - 1, current_date) where dimension = %L and valeur = %L', 'cause', 'materiel_indisponible')) = 1,
    'CONTRÔLE POSITIF : la surveillante voit le retard par cause');
  perform pg_temp.verdict(
    pg_temp.compter(v_surv, 'select * from public.statistiques_retards(current_date - 30, current_date) where dimension not in (''salle'', ''acte'', ''cause'')') = 0,
    'les retards ne se lisent jamais par personne');

  -- 2. Alerte de 18 h -----------------------------------------------------------------
  insert into public.interventions (patient_id, acte_id, chirurgien_id, instrumentiste_id, date_prevue, statut, is_synthetic)
  values ((select id from public.patients order by mrn limit 1), v_acte, v_chir, v_instru,
          ((now() at time zone 'Africa/Tunis')::date + 1 + time '08:30') at time zone 'Africa/Tunis', 'planifiee', true)
  returning id into v_demain;
  insert into public.acte_besoins (acte_id, type_boite, quantite) values (v_acte, 'TEST-INTROUVABLE', 2)
  on conflict do nothing;
  execute 'set local role anon';
  v_n := public.alerter_preparation_demain();
  execute 'reset role';
  perform pg_temp.verdict(v_n >= 1
      and exists (select 1 from public.alertes where intervention_id = v_demain and destinataire_role = 'surveillant' and message like '%TEST-INTROUVABLE%')
      and exists (select 1 from public.alertes where intervention_id = v_demain and destinataire_id = v_instru and message like '%TEST-INTROUVABLE%'),
    'CONTRÔLE POSITIF : le cron alerte la surveillante et l''instrumentiste d''une préparation incomplète');
  perform pg_temp.verdict(
    not exists (select 1 from public.alertes a join public.patients p on a.message like '%' || p.nom || '%'
                 where a.intervention_id = v_demain),
    'l''alerte ne porte aucun nom de patient');
  execute 'set local role anon';
  v_n := public.alerter_preparation_demain();
  execute 'reset role';
  perform pg_temp.verdict(
    (select count(*) from public.alertes where intervention_id = v_demain and message like '%TEST-INTROUVABLE%') = 2,
    'un second appel n''ajoute rien');

  -- 3. Charge du personnel --------------------------------------------------------------
  insert into public.absences_personnel (profile_id, jour, motif, created_by) values (v_instru, current_date + 3, 'conge', v_surv);
  perform pg_temp.verdict(pg_temp.compter(v_chir, 'select * from public.charge_personnel(current_date)') = 0,
    'le chirurgien ne lit pas la charge du personnel');
  perform pg_temp.verdict(
    pg_temp.compter(v_surv, format('select * from public.charge_personnel(current_date + 3) where profile_id = %L and absent', v_instru)) = 1,
    'CONTRÔLE POSITIF : la surveillante voit qui est absent');

  -- 4. Photo d'une non-conformité ----------------------------------------------------------
  insert into public.anomalies (intervention_id, categorie, description, declaree_par, gravite)
  values (v_cas, 'materiel', 'Test photo', v_instru, 'warning') returning id into v_nc;
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, format('select public.joindre_photo_anomalie(%L, %L)', v_nc, 'AAAA')) is not null,
    'l''agent n''ajoute rien à une non-conformité d''intervention');
  v_msg := pg_temp.essayer(v_instru, format('select public.joindre_photo_anomalie(%L, %L)', v_nc, 'AAAA'));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : l''instrumentiste joint une photo' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.essayer(v_instru, format('select public.joindre_photo_anomalie(%L, %L)', v_nc, 'BBBB'));
  perform pg_temp.essayer(v_instru, format('select public.joindre_photo_anomalie(%L, %L)', v_nc, 'CCCC'));
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.joindre_photo_anomalie(%L, %L)', v_nc, 'DDDD')) like '%Trois%',
    'trois photos au plus');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('insert into public.anomalie_photos (anomalie_id, mime, contenu, ajoute_par) values (%L, %L, %L, %L)', v_nc, 'image/jpeg', 'x', v_instru)) is not null,
    'pas d''écriture directe dans les photos');

  -- 5. Anonymisation ---------------------------------------------------------------------------
  insert into public.patients (mrn, nom, prenom, allergies, created_at)
  values ('TEST-ANON-1', 'Testnom', 'Testprenom', '{}', now() - interval '6 years') returning id into v_pat;
  update public.patients set prenom = 'Testprenom2' where id = v_pat;  -- une trace d'audit avec l'identité
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('select public.anonymiser_patients(%L)', current_date - 3000)) is not null,
    'seul le chef de service anonymise');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chef, format('select public.anonymiser_patients(%L)', current_date - 30)) like '%un an%',
    'une date de moins d''un an est refusée');
  v_msg := pg_temp.essayer(v_chef, format('select public.anonymiser_patients(%L)', current_date - 365 * 5));
  perform pg_temp.verdict(v_msg is null and (select nom from public.patients where id = v_pat) = 'ANONYMISÉ',
    'CONTRÔLE POSITIF : un dossier ancien sans intervention récente est anonymisé' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(
    not exists (select 1 from public.audit_logs where table_name = 'patients' and record_id = v_pat::text
                 and (old_data::text like '%Testnom%' or new_data::text like '%Testnom%')),
    'l''identité sort aussi du journal d''audit');
end;
$suite$;

select ligne from resultat;
do $fin$
begin
  if exists (select 1 from resultat where ligne like 'FAIL%') then
    raise exception 'pilotage : au moins une assertion échoue';
  end if;
  raise notice 'pilotage : toutes les assertions passent';
end;
$fin$;
rollback;
