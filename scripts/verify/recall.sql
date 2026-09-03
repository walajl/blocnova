-- ============================================================================
-- BlocNova — sanitary recall
--
-- A biological indicator needs incubation, so a cycle can be declared failed
-- hours after its trays have been used. This is the query that answers "who
-- was exposed?" — and the window it uses is what makes the answer actionable.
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

select id as agent_id from public.profiles where role = 'agent_sterilisation' limit 1 \gset
select id as chir_id  from public.profiles where role = 'chirurgien' limit 1 \gset

\echo ''
\echo '=== 1. The exposure window closes when the tray is reprocessed ==='

do $t$
declare
  v_boite uuid; v_auto uuid; v_agent uuid; v_pat uuid; v_acte uuid;
  v_c1 uuid; v_c2 uuid;
  v_before uuid := 'eeeeeeee-0000-0000-0000-000000000001';
  v_after  uuid := 'eeeeeeee-0000-0000-0000-000000000002';
  n_first integer; n_second integer;
begin
  -- A tray of its own. Reusing a seeded one would put the daily cycle history
  -- between the two fixtures below, closing the window before the second case
  -- and making the test fail for a reason the code is right about.
  insert into public.boites (code, libelle, type, qr_hash, statut)
  values ('TRAY-RECALL-TEST', 'Plateau de test rappel', 'GEN',
          encode(extensions.gen_random_bytes(32), 'hex'), 'sterile')
  returning id into v_boite;
  select id into v_auto  from public.autoclaves order by code limit 1;
  select id into v_agent from public.profiles where role = 'agent_sterilisation' limit 1;
  select id into v_pat   from public.patients order by mrn limit 1;
  select id into v_acte  from public.actes order by code limit 1;

  -- Two cycles for the same tray, three days apart.
  insert into public.cycles_autoclave (autoclave_id, operateur_id, debut, fin, statut, validation_physico_chimique, test_biologique)
  values (v_auto, v_agent, now() - interval '10 days', now() - interval '10 days' + interval '1 hour', 'termine', true, true)
  returning id into v_c1;
  insert into public.cycles_autoclave (autoclave_id, operateur_id, debut, fin, statut, validation_physico_chimique, test_biologique)
  values (v_auto, v_agent, now() - interval '7 days', now() - interval '7 days' + interval '1 hour', 'termine', true, true)
  returning id into v_c2;

  insert into public.cycle_boites (cycle_id, boite_id) values (v_c1, v_boite), (v_c2, v_boite);

  -- One case between the two cycles, one after the second.
  insert into public.interventions (id, patient_id, acte_id, date_prevue, statut, is_synthetic)
  values (v_before, v_pat, v_acte, now() - interval '9 days', 'terminee', true),
         (v_after,  v_pat, v_acte, now() - interval '5 days', 'terminee', true);

  insert into public.intervention_boites (intervention_id, boite_id, scanne_at, scanne_par, sterilite_confirmee)
  values (v_before, v_boite, now() - interval '9 days', v_agent, true),
         (v_after,  v_boite, now() - interval '5 days', v_agent, true);

  select count(*) into n_first  from public.patients_exposes_au_cycle(v_c1)
   where intervention_id in (v_before, v_after);
  select count(*) into n_second from public.patients_exposes_au_cycle(v_c2)
   where intervention_id in (v_before, v_after);

  -- The first cycle is answerable only for the case that used the tray before
  -- it was sterilised again. Counting the later one would blame a load for
  -- contamination a subsequent valid cycle had already cleared.
  perform pg_temp.assert(n_first = 1, 'A cycle covers only cases before the tray was reprocessed');
  perform pg_temp.assert(
    exists (select 1 from public.patients_exposes_au_cycle(v_c1) where intervention_id = v_before),
    'The case between the two cycles is included');
  perform pg_temp.assert(
    not exists (select 1 from public.patients_exposes_au_cycle(v_c1) where intervention_id = v_after),
    'The case after reprocessing is excluded');
  perform pg_temp.assert(n_second = 1, 'The later cycle covers the case that followed it');
end;
$t$;

\echo ''
\echo '=== 2. The recall names the tray, not just the patient ==='

do $t$
declare r record;
begin
  select * into r from public.patients_exposes_au_cycle(
    (select cb.cycle_id from public.cycle_boites cb
      join public.intervention_boites ib on ib.boite_id = cb.boite_id
      join public.cycles_autoclave c on c.id = cb.cycle_id and ib.scanne_at >= c.debut
     limit 1)) limit 1;
  perform pg_temp.assert(r.mrn is not null, 'The patient is identifiable for contact');
  perform pg_temp.assert(r.boite_code is not null, 'The implicated tray is named');
  perform pg_temp.assert(r.date_intervention is not null, 'The exposure date is given');
end;
$t$;

\echo ''
\echo '=== 3. A recall cannot be used to bypass the patient boundary ==='

do $t$
declare n integer; v_cycle uuid;
begin
  select cb.cycle_id into v_cycle from public.cycle_boites cb
    join public.intervention_boites ib on ib.boite_id = cb.boite_id
    join public.cycles_autoclave c on c.id = cb.cycle_id and ib.scanne_at >= c.debut limit 1;

  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.profiles where role='agent_sterilisation' limit 1),
                      'role','authenticated','user_role','agent_sterilisation')::text, true);
  set local role authenticated;
  select count(*) into n from public.patients_exposes_au_cycle(v_cycle);
  -- The function runs as the caller, so RLS still hides patients from the CSSD.
  perform pg_temp.assert(n = 0, 'An agent de stérilisation gets no patients from a recall');

  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.profiles where role='chirurgien' limit 1),
                      'role','authenticated','user_role','chirurgien')::text, true);
  select count(*) into n from public.patients_exposes_au_cycle(v_cycle);
  perform pg_temp.assert(n > 0, 'POSITIVE CONTROL: a surgeon does get the exposed patients');
  reset role;
end;
$t$;

rollback;
\echo ''
\echo '=== ALL RECALL ASSERTIONS PASSED (rolled back) ==='
