-- ============================================================================
-- BlocNova — le résident, les équipes et les blocs, éprouvés sous RLS
--
-- Le résident consulte : chaque geste que la base réserve à un autre rôle lui
-- est tenté ici, et doit être refusé. Les remarques d'équipe doivent arriver à
-- l'équipe choisie et à elle seule. Contrôles positifs à chaque étape : une
-- garde qui refuserait tout passerait les refus aussi bien. Tout est annulé.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== résident, équipes, blocs ==='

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

-- Combien de lignes une requête rend sous l'identité donnée.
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
  v_res uuid; v_chir uuid; v_pans uuid; v_instru_b uuid; v_agent uuid; v_surv uuid;
  v_case uuid; v_cons uuid; v_boite uuid; v_autoclave uuid; v_salle uuid; v_acte uuid; v_pat uuid;
  v_equipe_a uuid; v_equipe_b uuid; v_msg text; v_n integer;
begin
  select id into v_res      from public.profiles where role = 'resident' limit 1;
  select id into v_chir     from public.profiles where matricule = 'BN-10003';
  select id into v_pans     from public.profiles where matricule = 'BN-10005';
  select id into v_instru_b from public.profiles where matricule = 'BN-10010';
  select id into v_agent    from public.profiles where role = 'agent_sterilisation' limit 1;
  select id into v_surv     from public.profiles where role = 'surveillant' limit 1;
  select id into v_equipe_a from public.equipes where nom = 'Équipe A';
  select id into v_equipe_b from public.equipes where nom = 'Équipe B';
  select id into v_cons     from public.consommables order by code limit 1;
  select id into v_boite    from public.boites where statut = 'sterile' order by code limit 1;
  select id into v_autoclave from public.autoclaves limit 1;
  select id into v_salle    from public.salles order by code limit 1;
  select id into v_acte     from public.actes limit 1;
  select id into v_pat      from public.patients limit 1;

  insert into public.interventions (patient_id, acte_id, salle_id, chirurgien_id, date_prevue, statut, is_synthetic)
  values (v_pat, v_acte, v_salle, v_chir, now() + interval '2 hours', 'patient_pret', true)
  returning id into v_case;

  -- ===== Le résident lit le bloc =========================================
  perform pg_temp.verdict(v_res is not null, 'un compte résident existe');
  v_n := pg_temp.compter(v_res, 'select 1 from public.interventions');
  perform pg_temp.verdict(v_n > 0, 'CONTRÔLE POSITIF : le résident lit le programme (' || v_n || ' actes)');
  v_n := pg_temp.compter(v_res, 'select 1 from public.patients');
  perform pg_temp.verdict(v_n > 0, 'CONTRÔLE POSITIF : le résident lit les dossiers patients');

  -- ===== … et n'y écrit rien ==============================================
  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'select public.planifier_intervention(%L, %L, %L, now() + interval ''3 days'')', v_pat, v_acte, v_salle)) is not null,
    'le résident ne compose pas le programme');
  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'select public.enregistrer_consommation(%L, %L, 1, gen_random_uuid())', v_case, v_cons)) is not null,
    'le résident ne compte pas les compresses');
  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'select public.close_intervention(%L)', v_case)) is not null,
    'le résident ne clôture pas');
  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'select public.valider_compte_rendu(%L)', v_case)) is not null,
    'le résident ne signe pas de compte rendu');
  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'select public.enregistrer_checklist_oms(%L, ''sign_in'', ''{}''::jsonb)', v_case)) is not null,
    'le résident ne remplit pas la checklist OMS');
  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'select public.prendre_poste(%L, ''instrumentiste'')', v_case)) is not null,
    'le résident ne prend pas un poste d''infirmier');
  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'select public.demarrer_cycle(%L, array[%L]::uuid[], 30)', v_autoclave, v_boite)) is not null,
    'le résident ne stérilise pas');
  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'select public.declarer_salle_propre(%L)', v_salle)) is not null,
    'le résident ne déclare pas une salle propre');
  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'insert into public.checklists_securite (intervention_id, phase, created_by, rien_a_signaler) values (%L, ''avant_intervention'', %L, true)',
    v_case, v_res)) is not null,
    'le résident n''écrit pas de checklist en direct');
  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'insert into public.alertes (emetteur_id, message) values (%L, ''test'')', v_res)) is not null,
    'le résident n''écrit pas d''alerte en direct');
  perform pg_temp.verdict(pg_temp.essayer(v_res, format(
    'insert into public.ai_suggestions (module, model_name, model_version, input_summary, output) values (''count_safety'', ''x'', ''1'', ''{}'', ''{}'')')) is not null,
    'le résident n''écrit pas dans le journal des suggestions');

  -- ===== Remarques d'équipe ==============================================
  v_msg := pg_temp.essayer(v_res, format(
    'select public.envoyer_remarque(%L, ''{}''::public.app_role[], ''Relève : patient allergique au latex en salle 1.'', ''info'', array[%L]::uuid[])',
    v_case, v_equipe_b));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : le résident laisse une remarque à l''équipe B');

  v_n := pg_temp.compter(v_instru_b,
    'select 1 from public.alertes_ouvertes(200) where message like ''Relève : patient allergique%''');
  perform pg_temp.verdict(v_n = 1, 'un membre de l''équipe B la reçoit');
  v_n := pg_temp.compter(v_pans,
    'select 1 from public.alertes_ouvertes(200) where message like ''Relève : patient allergique%''');
  perform pg_temp.verdict(v_n = 0, 'un membre de l''équipe A ne la reçoit pas');
  v_n := pg_temp.compter(v_surv,
    'select 1 from public.alertes_ouvertes(200) where message like ''Relève : patient allergique%''');
  perform pg_temp.verdict(v_n = 0, 'la surveillante, hors équipe B, ne la reçoit pas');

  -- Un agent de stérilisation (hors équipe soignante) placé dans l'équipe B la
  -- lit et l'acquitte : la politique suit l'équipe, pas seulement le rôle.
  update public.profiles set equipe_id = v_equipe_b where id = v_agent;
  v_n := pg_temp.compter(v_agent,
    'select 1 from public.alertes where message like ''Relève : patient allergique%''');
  perform pg_temp.verdict(v_n = 1, 'un agent de stérilisation de l''équipe B la lit');
  -- Écriture et relecture en deux instructions : une instruction ne voit pas
  -- ce qu'écrit une fonction qu'elle appelle.
  v_msg := pg_temp.essayer(v_agent,
    'update public.alertes set acquittee_at = now() where message like ''Relève : patient allergique%''');
  perform pg_temp.verdict(v_msg is null
    and exists (select 1 from public.alertes where message like 'Relève : patient allergique%' and acquittee_at is not null),
    'et il l''acquitte');

  perform pg_temp.verdict(pg_temp.essayer(v_chir, format(
    'select public.envoyer_remarque(%L, ''{}''::public.app_role[], ''sans destinataire'')', v_case)) like '%destinataire%',
    'une remarque sans rôle ni équipe est refusée');

  -- ===== L'équipe est attribuée par l'administration =====================
  perform pg_temp.verdict(pg_temp.essayer(v_pans, format(
    'update public.profiles set equipe_id = %L where id = %L', v_equipe_b, v_pans)) is not null,
    'un soignant ne change pas lui-même d''équipe');
  v_msg := pg_temp.essayer(v_surv, format(
    'update public.profiles set equipe_id = %L where id = %L', v_equipe_b, v_pans));
  perform pg_temp.verdict(v_msg is null
    and (select equipe_id from public.profiles where id = v_pans) = v_equipe_b,
    'CONTRÔLE POSITIF : la surveillante affecte un soignant à une équipe');
  perform pg_temp.verdict(pg_temp.essayer(v_pans, 'insert into public.equipes (nom) values (''Équipe pirate'')') is not null,
    'un soignant ne crée pas d''équipe');

  -- ===== Les blocs =======================================================
  perform pg_temp.verdict(not exists (select 1 from public.salles where bloc_id is null),
    'chaque salle appartient à un bloc');
  perform pg_temp.verdict(pg_temp.essayer(v_chir, 'insert into public.blocs (code) values (''Bloc Z'')') is not null,
    'un chirurgien ne crée pas de bloc');
  perform pg_temp.verdict(pg_temp.essayer(v_surv, 'insert into public.blocs (code) values (''Bloc Z'')') is null,
    'CONTRÔLE POSITIF : l''administration crée un bloc');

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
  raise notice 'résident, équipes, blocs : toutes les assertions passent';
end;
$verdict$;

rollback;
