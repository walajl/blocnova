-- Code review of 26/11/2026: the total opened, deleting alerts, the acknowledger.
-- Runs inside a transaction and rolls back.
\set ON_ERROR_STOP on
begin;

\echo '=== revue du 26/11 ==='

create temporary table resultat(ligne text) on commit drop;
grant insert, select on resultat to authenticated;
create function pg_temp.verdict(p_ok boolean, p_nom text) returns void language sql as $$
  insert into resultat values ((case when p_ok then 'PASS  ' else 'FAIL  ' end) || p_nom);
$$;

do $suite$
declare
  v_pans uuid; v_chir uuid; v_case uuid; v_cons uuid; v_alerte uuid; v_n integer; v_ok boolean;
  v_agent uuid; v_instru uuid; v_boite uuid; v_stock integer; v_surv uuid; v_chef uuid; v_autre uuid;
begin
  select id into v_pans from public.profiles where role = 'panseur' and actif limit 1;
  select id into v_chir from public.profiles where role = 'chirurgien' and actif limit 1;
  select id into v_cons from public.consommables where type = 'compresse' limit 1;

  insert into public.interventions (patient_id, acte_id, chirurgien_id, panseur_id, date_prevue, statut, is_synthetic)
  values ((select id from public.patients limit 1), (select id from public.actes limit 1), v_chir, v_pans,
          now(), 'en_cours', true)
  returning id into v_case;
  insert into public.intervention_consommables (intervention_id, consommable_id, quantite_initiale)
  values (v_case, v_cons, 15);

  perform set_config('request.jwt.claims', json_build_object('sub', v_pans, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  -- 1. The total opened cannot go down once the case has started.
  begin
    update public.intervention_consommables set quantite_initiale = 10
     where intervention_id = v_case and consommable_id = v_cons;
    v_ok := false;
  exception when others then v_ok := true;
  end;
  perform pg_temp.verdict(v_ok, 'en cours, le total ouvert ne peut pas baisser (15 → 10)');

  update public.intervention_consommables set quantite_initiale = 16
   where intervention_id = v_case and consommable_id = v_cons;
  get diagnostics v_n = row_count;
  perform pg_temp.verdict(v_n = 1, 'CONTRÔLE POSITIF : il peut monter (15 → 16)');

  -- 3. A care-team member cannot delete someone else's alert.
  execute 'reset role';
  insert into public.alertes (message, intervention_id, destinataire_id, emetteur_id)
  values ('test revue', v_case, v_chir, v_pans)
  returning id into v_alerte;
  execute 'set local role authenticated';
  begin
    delete from public.alertes where id = v_alerte;
    get diagnostics v_n = row_count;
    v_ok := v_n = 0;
  exception when others then v_ok := true;
  end;
  perform pg_temp.verdict(v_ok, 'le panseur ne peut pas supprimer l''appel du chirurgien');

  -- The recipient acknowledges, and the acknowledger is the signed-in user.
  perform set_config('request.jwt.claims', json_build_object('sub', v_chir, 'role', 'authenticated')::text, true);
  update public.alertes set acquittee_at = now(), acquittee_par = v_pans where id = v_alerte;
  execute 'reset role';
  perform pg_temp.verdict(
    (select acquittee_par from public.alertes where id = v_alerte) = v_chir,
    'l''acquittement porte le nom de la personne connectée, pas celui envoyé');
  perform pg_temp.verdict(
    (select acquittee_at is not null from public.alertes where id = v_alerte),
    'CONTRÔLE POSITIF : le destinataire acquitte son appel');

  -- Sterilisation: no direct write around the checks.
  select id into v_agent from public.profiles where role = 'agent_sterilisation' and actif limit 1;
  select id into v_instru from public.profiles where role = 'instrumentiste' and actif limit 1;
  select id into v_boite from public.boites where statut <> 'sterile' limit 1;

  perform set_config('request.jwt.claims', json_build_object('sub', v_instru, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    insert into public.intervention_boites (intervention_id, boite_id, sterilite_confirmee) values (v_case, v_boite, true);
    v_ok := false;
  exception when others then v_ok := true;
  end;
  execute 'reset role';
  perform pg_temp.verdict(v_ok, 'l''instrumentiste n''associe pas une boîte non stérile sans passer par le scan');

  perform set_config('request.jwt.claims', json_build_object('sub', v_agent, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    update public.boites set statut = 'sterile', date_expiration = now() + interval '30 days' where id = v_boite;
    get diagnostics v_n = row_count;
    v_ok := v_n = 0;
  exception when others then v_ok := true;
  end;
  select count(*) into v_n from public.boites;
  execute 'reset role';
  perform pg_temp.verdict(v_ok, 'l''agent ne déclare pas une boîte stérile par écriture directe');
  perform pg_temp.verdict(v_n > 0, 'CONTRÔLE POSITIF : l''agent lit toujours les boîtes');

  -- A deleted planned line returns to the stock.
  update public.interventions set statut = 'planifiee' where id = v_case;
  select stock into v_stock from public.consommables where id = v_cons;
  delete from public.intervention_consommables where intervention_id = v_case and consommable_id = v_cons;
  perform pg_temp.verdict(
    (select stock from public.consommables where id = v_cons) = v_stock + 16,
    'une ligne supprimée d''une intervention planifiée revient en stock');

  -- Identity: a surveillante does not create, delete or deactivate management accounts.
  select id into v_surv from public.profiles where role = 'surveillant' and actif limit 1;
  select id into v_chef from public.profiles where role = 'chef_service' and actif limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_surv, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    delete from public.profiles where id = v_chef;
    get diagnostics v_n = row_count;
    v_ok := v_n = 0;
  exception when others then v_ok := true;
  end;
  perform pg_temp.verdict(v_ok, 'la surveillante ne supprime pas le profil du chef de service');
  begin
    update public.profiles set actif = false where id = v_chef;
    v_ok := false;
  exception when others then v_ok := true;
  end;
  perform pg_temp.verdict(v_ok, 'la surveillante ne désactive pas le chef de service');
  update public.profiles set equipe_id = equipe_id where id = v_pans;
  get diagnostics v_n = row_count;
  perform pg_temp.verdict(v_n = 1, 'CONTRÔLE POSITIF : la surveillante gère l''équipe d''un soignant');
  execute 'reset role';

  -- The WHO checklist goes through its function only.
  perform set_config('request.jwt.claims', json_build_object('sub', v_chir, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    insert into public.checklists_securite (intervention_id, phase, created_by, rien_a_signaler)
    values (v_case, 'apres_intervention', v_pans, true);
    v_ok := false;
  exception when others then v_ok := true;
  end;
  execute 'reset role';
  perform pg_temp.verdict(v_ok, 'le chirurgien n''écrit pas la checklist au nom du panseur');

  -- Cases: a clinician changes only the cases they are on.
  execute 'reset role';
  update public.interventions set statut = 'planifiee' where id = v_case;
  select id into v_autre from public.profiles where role = 'panseur' and actif and id <> v_pans limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_autre, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.interventions set salle_id = salle_id where id = v_case;
  get diagnostics v_n = row_count;
  execute 'reset role';
  perform pg_temp.verdict(v_n = 0, 'un panseur ne modifie pas une intervention qui n''est pas la sienne');
  perform set_config('request.jwt.claims', json_build_object('sub', v_pans, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.interventions set salle_id = salle_id where id = v_case;
  get diagnostics v_n = row_count;
  execute 'reset role';
  perform pg_temp.verdict(v_n = 1, 'CONTRÔLE POSITIF : le panseur de l''intervention la modifie');

  -- System health: management reads it, the agent does not.
  perform set_config('request.jwt.claims', json_build_object('sub', v_chef, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform pg_temp.verdict((public.sante_systeme() ->> 'taille_base')::bigint > 0, 'CONTRÔLE POSITIF : le chef de service lit la santé du système');
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', v_agent, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.sante_systeme();
    v_ok := false;
  exception when others then v_ok := true;
  end;
  execute 'reset role';
  perform pg_temp.verdict(v_ok, 'l''agent ne lit pas la santé du système');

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
  raise notice 'revue du 26/11 : toutes les assertions passent';
end;
$verdict$;

rollback;
