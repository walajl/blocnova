-- ============================================================================
-- BlocNova — les corrections du carnet du 19/09/2026, éprouvées rôle par rôle
--
-- Chaque correction est un changement de règle ; chaque règle est attaquée ici
-- sous l'identité d'un vrai rôle, RLS active. Et chaque refus a son contrôle
-- positif : une garde qui refuserait tout le monde passerait les refus aussi
-- bien, en rendant l'application inutilisable.
--
-- Tout est annulé à la fin.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== carnet du 19/09 : rôles, remarques, postes, boîtes, checklist OMS ==='

create temporary table resultat(ligne text) on commit drop;

-- Exécute une requête sous l'identité d'un utilisateur, RLS active. Rend NULL
-- si elle passe, le message d'erreur si elle est refusée.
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

create function pg_temp.verdict(p_ok boolean, p_nom text) returns void
language sql as $$
  insert into resultat values ((case when p_ok then 'PASS  ' else 'FAIL  ' end) || p_nom);
$$;

do $suite$
declare
  v_chef uuid; v_surv uuid; v_chir uuid; v_chir2 uuid; v_instru uuid; v_pans uuid; v_agent uuid;
  v_pat uuid; v_acte uuid; v_salle uuid; v_cons uuid; v_boite uuid; v_autoclave uuid;
  v_case uuid; v_libre uuid; v_n integer; v_statut text;
  v_lignes text;
  v_msg text;
  v_oms_ok text := '{"intervention_enregistree":true,"comptage_correct":true,"prelevements_etiquetes":true,"problemes_materiel":true,"consignes_postop":true}';
begin
  select id into v_chef   from public.profiles where role = 'chef_service' limit 1;
  select id into v_surv   from public.profiles where role = 'surveillant' limit 1;
  select id into v_chir   from public.profiles where role = 'chirurgien' order by matricule limit 1;
  select id into v_chir2  from public.profiles where role = 'chirurgien' order by matricule offset 1 limit 1;
  select id into v_instru from public.profiles where role = 'instrumentiste' order by matricule limit 1;
  select id into v_pans   from public.profiles where role = 'panseur' order by matricule limit 1;
  select id into v_agent  from public.profiles where role = 'agent_sterilisation' limit 1;
  select id into v_pat    from public.patients limit 1;
  select id into v_acte   from public.actes limit 1;
  select id into v_salle  from public.salles order by code limit 1;
  select id into v_cons   from public.consommables order by code limit 1;
  select id into v_boite  from public.boites order by code limit 1;
  select id into v_autoclave from public.autoclaves limit 1;

  v_lignes := json_build_array(json_build_object('consommable_id', v_cons, 'quantite_initiale', 10))::text;

  -- Un cas en cours, compte juste : 10 ouverts, 4 sur la table, 6 dans le paquet.
  insert into public.interventions (patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id,
                                    panseur_id, date_prevue, statut, is_synthetic)
  values (v_pat, v_acte, v_salle, v_chir, v_instru, v_pans, now(), 'en_cours', true)
  returning id into v_case;
  insert into public.intervention_consommables
    (intervention_id, consommable_id, quantite_initiale, quantite_restante, quantite_sur_table)
  values (v_case, v_cons, 10, 6, 4);
  -- Un plateau utilisé pour cet acte.
  update public.boites set statut = 'en_utilisation' where id = v_boite;
  insert into public.intervention_boites (intervention_id, boite_id, scanne_at, scanne_par, sterilite_confirmee)
  values (v_case, v_boite, now(), v_instru, true);

  -- ===== 1. Salle 01 ========================================================
  perform pg_temp.verdict(
    not exists (select 1 from public.salles where code !~ '^Salle \d{2}$'),
    'les salles s''écrivent « Salle 01 », sur deux chiffres');

  -- ===== 2. Le chef de service ne compte pas et ne stérilise pas ============
  perform pg_temp.verdict(
    pg_temp.essayer(v_chef, format('select * from public.declarer_consommables(%L, %L::jsonb)', v_case, v_lignes)) is not null,
    'le chef de service ne déclare pas de consommables');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chef, format('select public.enregistrer_consommation(%L, %L, 1, gen_random_uuid())', v_case, v_cons)) is not null,
    'le chef de service ne compte pas les compresses');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chef, format('select public.close_intervention(%L)', v_case)) is not null,
    'le chef de service ne clôture pas');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chef, format('select public.demarrer_cycle(%L, array[%L]::uuid[], 30)', v_autoclave, v_boite)) is not null,
    'le chef de service ne lance pas de cycle de stérilisation');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chef, $q$select public.creer_boite('TRAY-CHEF-X', 'Essai', null, '[]'::jsonb)$q$) is not null,
    'le chef de service ne compose pas de boîte');

  -- Mais il voit l'état des boîtes : c'est ce que le carnet lui laisse.
  perform set_config('request.jwt.claims', json_build_object('sub', v_chef, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.boites;
  execute 'reset role';
  perform pg_temp.verdict(v_n > 0, 'CONTRÔLE POSITIF : le chef de service lit l''état des boîtes (' || v_n || ')');

  -- Le surveillant garde la supervision.
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('select public.enregistrer_consommation(%L, %L, 1, gen_random_uuid())', v_case, v_cons)) is null,
    'CONTRÔLE POSITIF : le surveillant garde la main sur le comptage');
  -- On annule l'ouverture de contrôle, comme le bouton « Annuler » : le total
  -- ouvert redescend à 10 et le compte reste juste.
  perform pg_temp.essayer(v_surv, format('select public.enregistrer_consommation(%L, %L, -1, gen_random_uuid())', v_case, v_cons));

  -- ===== 3. Clôture : panseur et instrumentiste, plus le chirurgien ========
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.close_intervention(%L)', v_case)) is not null,
    'le chirurgien ne clôture plus : il ne compte pas');

  -- ===== 4. Checklist OMS ===================================================
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, format('select public.close_intervention(%L)', v_case)) like '%Sign Out%',
    'la clôture exige le Sign Out OMS complet');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.enregistrer_checklist_oms(%L, ''sign_in'', ''{}''::jsonb)', v_case)) is not null,
    'le chirurgien ne remplit pas la checklist OMS');
  v_msg := pg_temp.essayer(v_pans, format('select public.enregistrer_checklist_oms(%L, ''sign_out'', %L::jsonb)', v_case,
      '{"comptage_correct":true}'));
  perform pg_temp.verdict(
    v_msg is null
    and not (select complete from public.checklist_oms where intervention_id = v_case and moment = 'sign_out'),
    'un Sign Out partiel s''enregistre mais n''est pas complet');

  -- Un compte faux ne peut pas être attesté juste.
  update public.intervention_consommables set quantite_restante = 0 where intervention_id = v_case;
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, format('select public.enregistrer_checklist_oms(%L, ''sign_out'', %L::jsonb)', v_case, v_oms_ok))
      like '%Compte incorrect%',
    '« compte correct » est refusé quand le compte est faux');
  update public.intervention_consommables set quantite_restante = 6 where intervention_id = v_case;

  v_msg := pg_temp.essayer(v_instru, format('select public.enregistrer_checklist_oms(%L, ''sign_out'', %L::jsonb)', v_case, v_oms_ok));
  perform pg_temp.verdict(
    v_msg is null
    and (select complete from public.checklist_oms where intervention_id = v_case and moment = 'sign_out'),
    'CONTRÔLE POSITIF : un Sign Out complet et un compte juste sont enregistrés');

  -- Depuis 1.8, la boîte associée est comptée à la fin, instrument par instrument.
  v_msg := pg_temp.essayer(v_instru, format('select public.compter_boite(%L, %L, %L, %L)', v_case, v_boite, 'final',
    (select jsonb_agg(jsonb_build_object('instrument_id', instrument_id, 'compte', quantite_attendue))
       from public.boite_instruments where boite_id = v_boite)::text));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : comptage final des instruments, sans écart' || coalesce(' — ' || v_msg, ''));

  -- L'instrumentiste clôture — il en a désormais le droit.
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.close_intervention(%L)', v_case)) is null,
    'CONTRÔLE POSITIF : l''instrumentiste clôture quand le compte est bon');
  select statut into v_statut from public.interventions where id = v_case;
  perform pg_temp.verdict(v_statut = 'terminee', 'l''intervention est bien terminée (' || v_statut || ')');

  -- ===== 5. Acte terminé = boîte non stérile ================================
  perform pg_temp.verdict(
    (select statut from public.boites where id = v_boite) = 'contamine',
    'l''acte terminé rend automatiquement sa boîte non stérile');

  -- ===== 6. Le chirurgien signe son acte, pas celui d'un autre ==============
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir2, format('select public.valider_compte_rendu(%L, ''{}''::jsonb)', v_case)) is not null,
    'un autre chirurgien ne signe pas ce compte-rendu');
  perform pg_temp.verdict(
    pg_temp.essayer(v_surv, format('select public.valider_compte_rendu(%L, ''{}''::jsonb)', v_case)) is not null,
    'le surveillant ne signe pas à la place du chirurgien');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.valider_compte_rendu(%L, ''{}''::jsonb)', v_case)) is null,
    'CONTRÔLE POSITIF : le chirurgien de l''acte signe son compte-rendu');

  -- ===== 7. Remarques et passation ==========================================
  select count(*) into v_n from public.alertes;
  v_msg := pg_temp.essayer(v_chir, format(
      'select * from public.envoyer_remarque(%L, array[''surveillant'',''instrumentiste'']::public.app_role[], ''Position ventrale, prévoir un billot'')', v_case));
  perform pg_temp.verdict(
    v_msg is null
    and (select count(*) from public.alertes) = v_n + 2,
    'CONTRÔLE POSITIF : la remarque du chirurgien atteint le surveillant et l''instrumentiste');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format(
      'select * from public.envoyer_remarque(%L, array[''surveillant'']::public.app_role[], ''x'', ''critique'')', v_case)) is not null,
    'une remarque ne peut pas être critique');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format(
      'select * from public.envoyer_remarque(%L, array[''surveillant'']::public.app_role[], ''   '')', v_case)) is not null,
    'une remarque vide est refusée');
  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, format(
      'select * from public.envoyer_remarque(%L, array[''surveillant'']::public.app_role[], ''test'')', v_case)) is not null,
    'l''agent de stérilisation, hors équipe soignante, n''envoie pas de remarque clinique');
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, $q$select * from public.envoyer_remarque(null, array['panseur']::public.app_role[], 'Passation : salle 03 à réapprovisionner')$q$) is null,
    'CONTRÔLE POSITIF : une équipe laisse une remarque de passation à une autre');

  -- ===== 8. Choisir son poste avant l'acte ==================================
  insert into public.interventions (patient_id, acte_id, salle_id, chirurgien_id, date_prevue, statut, is_synthetic)
  values (v_pat, v_acte, v_salle, v_chir, now() + interval '3 hours', 'planifiee', true)
  returning id into v_libre;

  v_msg := pg_temp.essayer(v_instru, format('select public.prendre_poste(%L, ''panseur'')', v_libre));
  perform pg_temp.verdict(
    v_msg is null
    and (select panseur_id from public.interventions where id = v_libre) = v_instru,
    'CONTRÔLE POSITIF : une instrumentiste prend le poste de panseur pour cet acte');
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, format('select public.prendre_poste(%L, ''panseur'')', v_libre)) like '%déjà tenu%',
    'un poste tenu n''est pas repris en silence par un collègue');
  v_msg := pg_temp.essayer(v_instru, format('select public.prendre_poste(%L, ''instrumentiste'')', v_libre));
  perform pg_temp.verdict(
    v_msg is null
    and (select instrumentiste_id = v_instru and panseur_id is null from public.interventions where id = v_libre),
    'changer de poste libère l''ancien : une même personne ne tient pas les deux');
  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.prendre_poste(%L, ''panseur'')', v_libre)) is not null,
    'le chirurgien ne prend pas un poste d''infirmier');
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, format('select public.prendre_poste(%L, ''panseur'')', v_case)) is not null,
    'le poste ne se choisit plus une fois l''acte commencé ou terminé');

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
  raise notice 'carnet : toutes les assertions passent';
end;
$verdict$;

rollback;
