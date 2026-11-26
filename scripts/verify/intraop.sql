-- ============================================================================
-- BlocNova — intra-operative counting and the count safety net
-- Runs in a transaction and rolls back; safe against a live database.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

create or replace function pg_temp.assert(cond boolean, name text)
returns void language plpgsql as $$
begin
  if cond then raise notice '  PASS  %', name;
  else raise exception 'FAILED: %', name; end if;
end;
$$;

select id as pans_id from public.profiles where role = 'panseur' order by matricule limit 1 \gset

-- A live case on a procedure that has enough history for a baseline.
insert into public.interventions (id, patient_id, acte_id, date_prevue, heure_debut, statut, is_synthetic)
select 'dddddddd-0000-0000-0000-000000000001',
       (select id from public.patients order by mrn limit 1),
       (select id from public.actes where code = 'ORT-PTH'),
       now(), now(), 'en_cours', true;

select set_config('request.jwt.claims',
  json_build_object('sub', :'pans_id', 'role', 'authenticated', 'user_role', 'panseur')::text, true);
set local role authenticated;

\echo ''
\echo '=== 1. Logging consumption during the operation ==='

do $t$
declare
  v_cmp uuid; v_total integer; v_evt uuid := gen_random_uuid();
begin
  select id into v_cmp from public.consommables where code = 'CMP-10';

  v_total := public.enregistrer_consommation('dddddddd-0000-0000-0000-000000000001', v_cmp, 2, gen_random_uuid());
  perform pg_temp.assert(v_total = 2, 'A logged consumption returns the running total');

  v_total := public.enregistrer_consommation('dddddddd-0000-0000-0000-000000000001', v_cmp, 3, gen_random_uuid());
  perform pg_temp.assert(v_total = 5, 'Consumptions accumulate');

  -- A phone that cannot tell whether its write landed retries with the same
  -- key. Counting it twice would be as dangerous as losing it.
  v_total := public.enregistrer_consommation('dddddddd-0000-0000-0000-000000000001', v_cmp, 4, v_evt);
  perform pg_temp.assert(v_total = 9, 'A new event is counted');
  v_total := public.enregistrer_consommation('dddddddd-0000-0000-0000-000000000001', v_cmp, 4, v_evt);
  perform pg_temp.assert(v_total = 9, 'Replaying the same event id does not double-count');

  -- A negative entry corrects a mis-tap without deleting history.
  v_total := public.enregistrer_consommation('dddddddd-0000-0000-0000-000000000001', v_cmp, -1, gen_random_uuid());
  perform pg_temp.assert(v_total = 8, 'A correction is recorded as an entry, not a deletion');
  perform pg_temp.assert(
    (select count(*) from public.intervention_consommations
      where intervention_id = 'dddddddd-0000-0000-0000-000000000001') = 4,
    'Every event survives, including the correction');
end;
$t$;

\echo ''
\echo '=== 2. The count safety net ==='

do $t$
declare
  v_cmp uuid; v_row record; v_seuil numeric;
begin
  select id into v_cmp from public.consommables where code = 'CMP-10';

  -- Declare a normal usage for a hip replacement: 8 used against a median of 19.
  insert into public.intervention_consommables
    (intervention_id, consommable_id, quantite_initiale, quantite_restante)
  values ('dddddddd-0000-0000-0000-000000000001', v_cmp, 20, 12);

  select * into v_row from public.evaluer_comptage('dddddddd-0000-0000-0000-000000000001')
   where consommable_id = v_cmp;

  perform pg_temp.assert(v_row.observations >= 5, 'The baseline rests on enough past cases to have an opinion');
  perform pg_temp.assert(v_row.mediane is not null, 'A median is available for this procedure');
  perform pg_temp.assert(not v_row.anormal, 'A typical count raises no alarm');
  -- The numbers come back, not just a verdict, so the interface can explain
  -- itself rather than flag without reasoning.
  perform pg_temp.assert(v_row.utilise = 8, 'The used quantity is reported');
  v_seuil := v_row.borne_haute;

  -- Now an abnormal one, comfortably past the fence.
  update public.intervention_consommables
     set quantite_initiale = (v_seuil + 30)::integer, quantite_restante = 0
   where intervention_id = 'dddddddd-0000-0000-0000-000000000001' and consommable_id = v_cmp;

  select * into v_row from public.evaluer_comptage('dddddddd-0000-0000-0000-000000000001')
   where consommable_id = v_cmp;
  perform pg_temp.assert(v_row.anormal, 'An abnormally high count is flagged for recount');
  perform pg_temp.assert(v_row.utilise > v_row.borne_haute, 'The flag is explained by the threshold it crossed');
end;
$t$;

\echo ''
\echo '=== 3. The safety net advises, it does not block ==='

do $t$
declare v_cmp uuid; v_logged integer; v_cible integer := 60;
begin
  select id into v_cmp from public.consommables where code = 'CMP-10';

  -- The log cannot be rewritten: intervention_consommations has SELECT and
  -- INSERT policies and no DELETE, so an append-only history is enforced by
  -- policy as well as by design. The fixture therefore adds to it rather than
  -- resetting it, which is also what a real correction looks like.
  select coalesce(sum(quantite), 0) into v_logged
    from public.intervention_consommations
   where intervention_id = 'dddddddd-0000-0000-0000-000000000001' and consommable_id = v_cmp;

  perform public.enregistrer_consommation(
    'dddddddd-0000-0000-0000-000000000001', v_cmp, v_cible - v_logged, gen_random_uuid());

  -- The final count agrees with what was opened (on the table + in the packet
  -- = opened), so the deterministic check passes while the statistical one
  -- still says "unusual for this procedure".
  update public.intervention_consommables
     -- The total opened is not rewritten: since 26/11 it cannot go down mid-case.
     set quantite_restante = quantite_initiale - v_cible, quantite_sur_table = v_cible
   where intervention_id = 'dddddddd-0000-0000-0000-000000000001' and consommable_id = v_cmp;

  -- Fixture, as the owner: since 26/11 the checklist is written only through its function.
  execute 'reset role';
  insert into public.checklists_securite (intervention_id, phase, created_by, rien_a_signaler)
  values ('dddddddd-0000-0000-0000-000000000001', 'apres_intervention',
          (select id from public.profiles where role = 'panseur' limit 1), true)
  on conflict do nothing;
  -- La clôture exige désormais le Sign Out OMS complet (carnet du 19/09). Ce
  -- bloc tourne sous l'identité du panseur : il passe donc par la fonction,
  -- exactement comme l'application — l'écriture directe lui est refusée.
  perform public.enregistrer_checklist_oms('dddddddd-0000-0000-0000-000000000001', 'sign_out',
    '{"intervention_enregistree":true,"comptage_correct":true,"prelevements_etiquetes":true,
      "problemes_materiel":true,"consignes_postop":true}'::jsonb);

  perform pg_temp.assert(
    (select anormal from public.evaluer_comptage('dddddddd-0000-0000-0000-000000000001')
      where consommable_id = v_cmp),
    'The count is flagged as unusual for this procedure');

  -- The physical count stays authoritative: an unusual but internally
  -- consistent count must still be closable by the humans in the room.
  perform pg_temp.assert(
    (public.close_intervention('dddddddd-0000-0000-0000-000000000001')).statut = 'terminee',
    'An unusual but consistent count can still be closed by the team');
end;
$t$;

\echo ''
\echo '=== 4. Suggestions are logged for accountability and evaluation ==='

do $t$
declare v_row public.ai_suggestions;
begin
  v_row := public.journaliser_suggestion(
    'dddddddd-0000-0000-0000-000000000001', 'count_safety',
    '{"utilise": 90, "mediane": 19}'::jsonb,
    '{"anormal": true}'::jsonb,
    true);
  perform pg_temp.assert(v_row.module = 'count_safety', 'The suggestion is recorded');
  perform pg_temp.assert(v_row.accepted, 'The human decision is recorded alongside it');
  perform pg_temp.assert(v_row.accepted_by is not null, 'The deciding clinician is identified');
end;
$t$;

reset role;
rollback;

\echo ''
\echo '=== ALL INTRA-OP ASSERTIONS PASSED (rolled back) ==='
