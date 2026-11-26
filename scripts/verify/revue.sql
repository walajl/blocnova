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
