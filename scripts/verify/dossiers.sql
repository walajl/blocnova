-- ============================================================================
-- BlocNova — carnet du 09/10 : compte rendu opératoire, dossier patient,
-- tracé d'autoclave, attaqués rôle par rôle. Tout est annulé à la fin.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== compte rendu opératoire, dossier patient, tracé d''autoclave ==='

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
  v_chef uuid; v_surv uuid; v_chir uuid; v_chir2 uuid; v_instru uuid; v_pans uuid; v_agent uuid; v_res uuid;
  v_case uuid; v_plan uuid; v_pat uuid; v_cycle uuid; v_encours uuid; v_msg text;
  v_recit text := 'Voie d''abord médiane, exploration sans particularité, hémostase soigneuse, fermeture plan par plan.';
begin
  select id into v_chef   from public.profiles where role = 'chef_service' limit 1;
  select id into v_surv   from public.profiles where role = 'surveillant' limit 1;
  select id into v_chir   from public.profiles where role = 'chirurgien' order by matricule limit 1;
  select id into v_chir2  from public.profiles where role = 'chirurgien' order by matricule offset 1 limit 1;
  select id into v_instru from public.profiles where role = 'instrumentiste' limit 1;
  select id into v_pans   from public.profiles where role = 'panseur' limit 1;
  select id into v_agent  from public.profiles where role = 'agent_sterilisation' limit 1;
  select id into v_res    from public.profiles where role = 'resident' limit 1;

  insert into public.interventions (patient_id, acte_id, chirurgien_id, date_prevue, statut, is_synthetic)
  values ((select id from public.patients order by mrn limit 1), (select id from public.actes order by code limit 1),
          v_chir, now(), 'en_cours', true)
  returning id into v_case;
  insert into public.interventions (patient_id, acte_id, chirurgien_id, date_prevue, statut, is_synthetic)
  values ((select id from public.patients order by mrn limit 1), (select id from public.actes order by code limit 1),
          v_chir, now() + interval '1 day', 'planifiee', true)
  returning id into v_plan;

  -- ===== 1. Le compte rendu opératoire ======================================
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir2, format('select public.signer_compte_rendu_operatoire(%L, %L)', v_case, v_recit)) is not null,
    'un autre chirurgien ne signe pas le compte rendu de cet acte');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.signer_compte_rendu_operatoire(%L, %L)', v_case, v_recit)) is not null,
    'l''instrumentiste ne rédige pas le compte rendu opératoire');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.signer_compte_rendu_operatoire(%L, %L)', v_plan, v_recit)) is not null,
    'pas de compte rendu pour un acte qui n''a pas commencé');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.signer_compte_rendu_operatoire(%L, %L)', v_case, 'RAS')) like '%trop court%',
    'un compte rendu vide de sens est refusé');
  v_msg := pg_temp.essayer(v_chir, format('select public.signer_compte_rendu_operatoire(%L, %L)', v_case, v_recit));
  perform pg_temp.verdict(v_msg is null and
    (select chirurgien_id from public.comptes_rendus_operatoires where intervention_id = v_case) = v_chir,
    'CONTRÔLE POSITIF : le chirurgien de l''acte signe, en son nom' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.signer_compte_rendu_operatoire(%L, %L)', v_case, v_recit || ' Corrigé.')) like '%déjà signé%',
    'un compte rendu signé ne se réécrit pas');
  perform pg_temp.essayer(v_chir, format(
    'update public.comptes_rendus_operatoires set texte = %L where intervention_id = %L',
    'Réécrit après coup, tout autre chose.', v_case));
  perform pg_temp.verdict(
    (select texte from public.comptes_rendus_operatoires where intervention_id = v_case) = v_recit,
    'ni par une écriture directe');
  perform pg_temp.verdict(
    pg_temp.compter(v_instru, format('select 1 from public.comptes_rendus_operatoires where intervention_id = %L', v_case)) = 1,
    'CONTRÔLE POSITIF : l''équipe lit le compte rendu signé');
  perform pg_temp.verdict(
    pg_temp.compter(v_agent, 'select 1 from public.comptes_rendus_operatoires') = 0,
    'l''agent de stérilisation ne le lit pas');

  -- ===== 2. Patient et dossier ==============================================
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, $q$select public.creer_patient('BN-TEST-1', 'Ben Salah', 'Amel', '1980-05-02', 'F', '{}')$q$) is not null,
    'le panseur n''ajoute pas de patient');
  v_msg := pg_temp.essayer(v_chef, $q$select public.creer_patient('BN-TEST-1', 'Ben Salah', 'Amel', '1980-05-02', 'F', array['Pénicilline', ' '])$q$);
  select id into v_pat from public.patients where mrn = 'BN-TEST-1';
  perform pg_temp.verdict(v_msg is null and v_pat is not null
    and (select allergies from public.patients where id = v_pat) = array['Pénicilline'],
    'CONTRÔLE POSITIF : le chef de service ajoute un patient, allergies nettoyées' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, $q$select public.creer_patient('BN-TEST-1', 'Autre', 'Nom', null, null, '{}')$q$) like '%déjà%',
    'un numéro de dossier ne sert pas deux fois');
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('select public.creer_patient(%L, %L, %L, %L, null, %L)',
      'BN-TEST-2', 'X', 'Y', current_date + 3, '{}')) is not null,
    'une naissance dans le futur est refusée');

  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.ajouter_document_patient(%L, %L, %L, %L, %L)',
      v_pat, 'analyse', 'NFS', 'image/jpeg', 'AAAA')) is not null,
    'le chirurgien ne verse pas de pièce au dossier (programme : chef et surveillante)');
  v_msg := pg_temp.essayer(v_surv, format('select public.ajouter_document_patient(%L, %L, %L, %L, %L)',
      v_pat, 'imagerie', 'Radio du bassin', 'image/jpeg', 'AAAA'));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : la surveillante photographie une imagerie' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('select public.ajouter_document_patient(%L, %L, null, %L, %L)',
      v_pat, 'radio', 'image/jpeg', 'AAAA')) is not null,
    'un type de pièce inconnu est refusé');
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format(
      'insert into public.documents_patient (patient_id, type, mime, contenu, taille, created_by) values (%L, %L, %L, %L, 3, %L)',
      v_pat, 'autre', 'image/jpeg', 'AAAA', v_chef)) is not null,
    'pas d''écriture directe, ni au nom d''un autre');
  perform pg_temp.verdict(
    pg_temp.compter(v_res, format('select 1 from public.documents_patient where patient_id = %L', v_pat)) = 1,
    'CONTRÔLE POSITIF : le résident consulte le dossier');
  perform pg_temp.verdict(
    pg_temp.compter(v_agent, format('select 1 from public.documents_patient where patient_id = %L', v_pat)) = 0,
    'l''agent de stérilisation ne voit pas le dossier médical');

  -- ===== 3. Tracé d'autoclave ===============================================
  select id into v_cycle from public.cycles_autoclave where statut <> 'en_cours' order by debut desc limit 1;
  insert into public.cycles_autoclave (autoclave_id, operateur_id, statut)
  values ((select id from public.autoclaves limit 1), v_agent, 'en_cours') returning id into v_encours;

  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, format('select public.joindre_trace_cycle(%L, %L, %L)', v_cycle, 'image/jpeg', 'AAAA')) is not null,
    'le panseur ne joint pas de tracé');
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, format('select public.joindre_trace_cycle(%L, %L, %L)', v_encours, 'image/jpeg', 'AAAA')) like '%tourne encore%',
    'pas de tracé pour un cycle qui tourne encore');
  v_msg := pg_temp.essayer(v_agent, format('select public.joindre_trace_cycle(%L, %L, %L)', v_cycle, 'image/jpeg', 'AAAA'));
  perform pg_temp.verdict(v_msg is null and
    (select created_by from public.traces_cycle where cycle_id = v_cycle order by created_at desc limit 1) = v_agent,
    'CONTRÔLE POSITIF : l''agent joint le tracé du cycle clos, en son nom' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.essayer(v_agent, format('delete from public.traces_cycle where cycle_id = %L', v_cycle));
  perform pg_temp.verdict(exists (select 1 from public.traces_cycle where cycle_id = v_cycle),
    'un tracé versé ne s''efface pas');
end;
$suite$;

select ligne from resultat;
do $fin$
begin
  if exists (select 1 from resultat where ligne like 'FAIL%') then
    raise exception 'dossiers : au moins une assertion échoue';
  end if;
  raise notice 'dossiers : toutes les assertions passent';
end;
$fin$;
rollback;
