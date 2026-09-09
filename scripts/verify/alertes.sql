-- ============================================================================
-- BlocNova — la chaîne d'alerte, attaquée là où elle a déjà cédé
--
-- Trois défauts réels sont couverts ici, chacun constaté avant d'être corrigé :
--   • une notification qui annulait la mise à jour clinique qu'elle accompagnait ;
--   • une recommandation posée à la création qui ne notifiait personne ;
--   • une accumulation d'alertes `info` qui faisait disparaître de l'écran du
--     chirurgien une alerte `critique` encore ouverte.
--
-- Comme `bypass.sql`, cette suite porte ses contrôles positifs : une suite qui
-- ne prouve que des absences passerait aussi bien si les alertes ne partaient
-- jamais du tout.
--
-- Tout se déroule dans une transaction annulée à la fin : la base de
-- démonstration doit être dans le même état après qu'avant.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== alertes : notification, déclenchement, fenêtre ==='

create temporary table resultat(ligne text) on commit drop;

do $suite$
declare
  v_chir      uuid;
  v_instru    uuid;
  v_pans      uuid;
  v_patient   uuid;
  v_acte      uuid;
  v_salle     uuid;
  v_id        uuid;
  v_avant     bigint;
  v_apres     bigint;
  v_ok        boolean;
  v_n         integer;
  v_critique  uuid;
  v_agent     uuid;
  v_sienne    uuid;
begin
  select id into v_chir   from public.profiles where role = 'chirurgien'     limit 1;
  select id into v_instru from public.profiles where role = 'instrumentiste' limit 1;
  select id into v_pans   from public.profiles where role = 'panseur'        limit 1;
  select id into v_patient from public.patients limit 1;
  select id into v_acte    from public.actes    limit 1;
  select id into v_salle   from public.salles   limit 1;

  -- ==========================================================================
  -- 1. Une recommandation posée dès la création notifie l'instrumentiste.
  --    C'est le chemin que `seed.sql` emprunte et que l'ancien déclencheur,
  --    AFTER UPDATE seulement, laissait passer en silence.
  -- ==========================================================================
  select count(*) into v_avant from public.alertes;

  insert into public.interventions
    (patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id, panseur_id,
     date_prevue, statut, position_patient, is_synthetic)
  values (v_patient, v_acte, v_salle, v_chir, v_instru, v_pans,
          now(), 'planifiee', 'Décubitus latéral gauche', false)
  returning id into v_id;

  select count(*) into v_apres from public.alertes;
  insert into resultat values (
    case when v_apres = v_avant + 1 then 'PASS' else 'FAIL' end
    || '  une recommandation à la création notifie (INSERT)');

  select exists (
    select 1 from public.alertes
     where intervention_id = v_id
       and destinataire_role = 'instrumentiste'
       and severite = 'info'
       and message like '%Décubitus latéral gauche%'
  ) into v_ok;
  insert into resultat values (
    case when v_ok then 'PASS' else 'FAIL' end
    || '  la notification nomme le destinataire, la sévérité et le contenu');

  -- ==========================================================================
  -- 2. Une intervention passée ne notifie pas.
  --    2 004 interventions de l'historique portent une recommandation ; sans
  --    cette garde, rejouer le seed remplirait la table d'alertes et emporterait
  --    la fenêtre vérifiée en 4. Le critère est la date et non le drapeau
  --    `is_synthetic` : les six cas de la démonstration sont eux aussi
  --    synthétiques, et doivent bien notifier.
  -- ==========================================================================
  select count(*) into v_avant from public.alertes;
  insert into public.interventions
    (patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id, panseur_id,
     date_prevue, statut, position_patient, is_synthetic)
  values (v_patient, v_acte, v_salle, v_chir, v_instru, v_pans,
          now() - interval '2 years', 'terminee', 'Position gynécologique', true);
  select count(*) into v_apres from public.alertes;
  insert into resultat values (
    case when v_apres = v_avant then 'PASS' else 'FAIL' end
    || '  une intervention passée ne notifie personne');

  -- Contrôle positif du même critère : un cas synthétique daté d'aujourd'hui —
  -- exactement ce qu'est la démonstration — doit bien notifier.
  select count(*) into v_avant from public.alertes;
  insert into public.interventions
    (patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id, panseur_id,
     date_prevue, statut, position_patient, is_synthetic)
  values (v_patient, v_acte, v_salle, v_chir, v_instru, v_pans,
          now(), 'planifiee', 'Position gynécologique', true);
  select count(*) into v_apres from public.alertes;
  insert into resultat values (
    case when v_apres = v_avant + 1 then 'PASS' else 'FAIL' end
    || '  contrôle positif : un cas de démonstration notifie bien');

  -- ==========================================================================
  -- 3. Aucun émetteur identifiable : la notification est abandonnée, la mise à
  --    jour clinique passe quand même.
  --    C'est le cas qui annulait l'UPDATE en 23502 : `chirurgien_id` nul et
  --    aucune session, donc `emetteur_id` nul sur une colonne NOT NULL.
  -- ==========================================================================
  insert into public.interventions
    (patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id, panseur_id,
     date_prevue, statut, is_synthetic)
  values (v_patient, v_acte, v_salle, null, v_instru, v_pans,
          now(), 'planifiee', false)
  returning id into v_id;

  -- auth.uid() est nul hors session, chirurgien_id est nul : les deux sources
  -- d'émetteur manquent.
  begin
    update public.interventions
       set position_patient = 'Décubitus ventral'
     where id = v_id;
    insert into resultat values ('PASS  sans émetteur, la mise à jour clinique aboutit');
  exception when others then
    insert into resultat values ('FAIL  sans émetteur, la mise à jour clinique échoue : ' || sqlerrm);
  end;

  select position_patient = 'Décubitus ventral' into v_ok
    from public.interventions where id = v_id;
  insert into resultat values (
    case when v_ok then 'PASS' else 'FAIL' end
    || '  et la donnée est bien enregistrée, pas seulement acceptée');

  select count(*) into v_n from public.alertes where intervention_id = v_id;
  insert into resultat values (
    case when v_n = 0 then 'PASS' else 'FAIL' end
    || '  la notification sans émetteur est abandonnée plutôt qu''inventée');

  -- ==========================================================================
  -- 4. Le cœur : une alerte critique ne peut plus être chassée de la fenêtre.
  --
  --    RLS ne restreint pas `alertes` par destinataire — vérifié : un chirurgien
  --    lit bien une alerte adressée à l'instrumentiste. Les `info` occupent donc
  --    des places dans SA fenêtre. On en pose trente, toutes plus récentes que
  --    la critique, et on demande les vingt premières.
  -- ==========================================================================
  select id into v_id from public.interventions
   where is_synthetic = false and statut <> 'annulee' limit 1;

  insert into public.alertes
    (intervention_id, emetteur_id, destinataire_role, severite, message, created_at)
  values (v_id, v_pans, null, 'critique', 'Compte de compresses incorrect',
          now() - interval '1 hour')
  returning id into v_critique;

  insert into public.alertes
    (intervention_id, emetteur_id, destinataire_role, severite, message, created_at)
  select v_id, v_pans, 'instrumentiste'::public.app_role, 'info'::public.alert_severity,
         'Instruments supplémentaires : pince n°' || g, now() - (g * interval '1 second')
    from generate_series(1, 30) g;

  -- On se place comme le chirurgien, à travers la même fonction que les deux
  -- clients appellent.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_chir, 'role', 'authenticated')::text, true);

  select count(*) into v_n from public.alertes_ouvertes(20);
  insert into resultat values (
    case when v_n > 0 then 'PASS' else 'FAIL' end
    || '  contrôle positif : la fenêtre du chirurgien n''est pas vide (' || v_n || ')');

  select exists (select 1 from public.alertes_ouvertes(20) where id = v_critique) into v_ok;
  insert into resultat values (
    case when v_ok then 'PASS' else 'FAIL' end
    || '  trente « info » ne chassent pas la « critique » hors des vingt');

  select count(*) into v_n from public.alertes_ouvertes(20)
   where destinataire_role = 'instrumentiste';
  insert into resultat values (
    case when v_n = 0 then 'PASS' else 'FAIL' end
    || '  la fenêtre du chirurgien ne contient plus les alertes d''un autre rôle');

  -- Contrôle positif du filtre : l'instrumentiste, lui, doit les voir.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_instru, 'role', 'authenticated')::text, true);
  select count(*) into v_n from public.alertes_ouvertes(50)
   where destinataire_role = 'instrumentiste';
  insert into resultat values (
    case when v_n >= 30 then 'PASS' else 'FAIL' end
    || '  contrôle positif : l''instrumentiste reçoit bien les siennes (' || v_n || ')');

  -- ==========================================================================
  -- 5. Une alerte adressée à l'agent de stérilisation lui est lisible.
  --
  --    `alertes_select` n'admettait que l'équipe soignante, qui l'exclut. Comme
  --    `alertes_ouvertes()` ne retient par ailleurs que les alertes sans
  --    destinataire ou adressées à l'appelant, une alerte qui lui était destinée
  --    n'était lisible par personne et restait ouverte indéfiniment.
  -- ==========================================================================
  perform set_config('request.jwt.claims', '', true);
  insert into public.alertes
    (intervention_id, emetteur_id, destinataire_role, severite, message)
  values (null, v_pans, 'agent_sterilisation'::public.app_role,
          'critique'::public.alert_severity, 'Autoclave 2 hors service')
  returning id into v_sienne;

  select id into v_agent from public.profiles where role = 'agent_sterilisation' limit 1;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_agent, 'role', 'authenticated')::text, true);

  -- On cherche l'alerte que ce test vient de poser, et non un décompte global :
  -- compter toutes les alertes du rôle faisait échouer l'assertion dès qu'une
  -- autre en laissait traîner une, ce qui ressemblait à une régression du
  -- produit alors que c'était une fragilité du test.
  select exists (select 1 from public.alertes_ouvertes(50) where id = v_sienne) into v_ok;
  insert into resultat values (
    case when v_ok then 'PASS' else 'FAIL' end
    || '  l''agent de stérilisation lit l''alerte qui lui est adressée');

  -- Et il ne gagne rien d'autre au passage : le dossier clinique lui reste
  -- fermé. Sans ce contrôle, élargir la politique pourrait tout ouvrir sans
  -- que rien ici ne s'en aperçoive.
  --
  -- `set local role authenticated` est indispensable et manquait d'abord : ce
  -- bloc s'exécute autrement en superutilisateur, qui contourne RLS même avec
  -- `force row level security`. L'assertion rapportait alors 320 patients et
  -- ressemblait à une brèche, alors qu'elle ne mesurait simplement rien.
  execute 'set local role authenticated';
  select count(*) into v_n from public.patients;
  execute 'reset role';
  insert into resultat values (
    case when v_n = 0 then 'PASS' else 'FAIL' end
    || '  et il ne lit toujours aucun patient (' || v_n || ')');

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_chir, 'role', 'authenticated')::text, true);

  -- Et l'alerte de bloc, sans destinataire, atteint tout le monde.
  select exists (select 1 from public.alertes_ouvertes(50) where id = v_critique) into v_ok;
  insert into resultat values (
    case when v_ok then 'PASS' else 'FAIL' end
    || '  une alerte sans destinataire concerne tout le bloc');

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
  raise notice 'alertes : toutes les assertions passent';
end;
$verdict$;

rollback;
