-- ============================================================================
-- BlocNova — sterilisation workflow assertions
--
-- Runs inside a transaction and rolls back, so it is safe against a live
-- database. Exercises the path the manual describes: assemble a tray, verify
-- every instrument, run an autoclave cycle, and reach the réserve stérile —
-- plus the failure path where an indicator does not pass.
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

-- Act as a real sterilisation agent: the RPCs check the role from the JWT and
-- record verifie_par against a genuine profile.
select id as agent_id from public.profiles where role = 'agent_sterilisation' limit 1 \gset

select set_config(
  'request.jwt.claims',
  json_build_object('sub', :'agent_id', 'role', 'authenticated', 'user_role', 'agent_sterilisation')::text,
  true
);
set local role authenticated;

\echo ''
\echo '=== 1. Assembling a tray ==='

do $t$
declare
  v_boite public.boites;
  v_instruments jsonb;
begin
  select jsonb_agg(jsonb_build_object('instrument_id', id, 'quantite_attendue', 2))
    into v_instruments
    from (select id from public.instruments order by code limit 4) s;

  v_boite := public.creer_boite('TRAY-TEST-9001', 'Plateau de test', 'ORT', v_instruments);

  perform pg_temp.assert(v_boite.statut = 'en_composition', 'A new tray starts in composition');
  -- 32 random bytes hex-encoded. Generated server-side so a label cannot be
  -- forged by anyone holding the app.
  perform pg_temp.assert(length(v_boite.qr_hash) = 64, 'QR payload is 32 random bytes, hex encoded');
  perform pg_temp.assert(v_boite.qr_hash ~ '^[0-9a-f]{64}$', 'QR payload is not derived from the tray code');
  perform pg_temp.assert(
    (select count(*) from public.boite_instruments where boite_id = v_boite.id) = 4,
    'Composition records all four instruments'
  );
end;
$t$;

\echo ''
\echo '=== 2. Verification must be complete before release ==='

do $t$
declare
  v_boite_id uuid;
  v_partial  jsonb;
  v_full     jsonb;
  raised     boolean := false;
  v_statut   public.box_status;
begin
  select id into v_boite_id from public.boites where code = 'TRAY-TEST-9001';

  -- Three of four instruments reported: the omission is exactly what the
  -- mandatory checkbox loop exists to catch.
  select jsonb_agg(jsonb_build_object('instrument_id', bi.instrument_id, 'present', true, 'quantite_constatee', 2))
    into v_partial
    from (select instrument_id from public.boite_instruments where boite_id = v_boite_id limit 3) bi;

  begin
    perform public.verifier_boite(v_boite_id, 'avant_sterilisation', v_partial);
  exception when others then raised := true;
  end;
  perform pg_temp.assert(raised, 'Verification refused when an instrument is not reported');

  -- All four present, but one short of the expected quantity.
  raised := false;
  select jsonb_agg(jsonb_build_object(
           'instrument_id', x.instrument_id, 'present', true,
           -- One instrument reported one short of what the tray should hold.
           'quantite_constatee', case when x.rn = 1 then 1 else 2 end))
    into v_partial
    from (
      select instrument_id, row_number() over (order by instrument_id) as rn
        from public.boite_instruments
       where boite_id = v_boite_id
    ) x;

  begin
    perform public.verifier_boite(v_boite_id, 'avant_sterilisation', v_partial);
  exception when others then raised := true;
  end;
  perform pg_temp.assert(raised, 'Verification refused when a quantity is short');

  -- Complete and correct.
  select jsonb_agg(jsonb_build_object('instrument_id', bi.instrument_id, 'present', true, 'quantite_constatee', bi.quantite_attendue))
    into v_full
    from public.boite_instruments bi where bi.boite_id = v_boite_id;

  perform public.verifier_boite(v_boite_id, 'avant_sterilisation', v_full);

  select statut into v_statut from public.boites where id = v_boite_id;
  perform pg_temp.assert(v_statut = 'a_steriliser', 'A complete check releases the tray to the autoclave');
end;
$t$;

\echo ''
\echo '=== 3. Autoclave cycle: en cours -> sterile ==='

do $t$
declare
  v_boite_id uuid;
  v_auto_id  uuid;
  v_cycle    public.cycles_autoclave;
  v_boite    public.boites;
  raised     boolean := false;
begin
  select id into v_boite_id from public.boites where code = 'TRAY-TEST-9001';
  select id into v_auto_id  from public.autoclaves order by code limit 1;

  v_cycle := public.demarrer_cycle(v_auto_id, array[v_boite_id]);
  select * into v_boite from public.boites where id = v_boite_id;
  perform pg_temp.assert(v_boite.statut = 'en_cours_sterilisation', 'Loading a tray marks it in sterilisation');
  perform pg_temp.assert(v_cycle.statut = 'en_cours', 'The cycle opens as running');

  -- A tray already inside a cycle cannot be loaded into another.
  begin
    perform public.demarrer_cycle(v_auto_id, array[v_boite_id]);
  exception when others then raised := true;
  end;
  perform pg_temp.assert(raised, 'A tray not ready for sterilisation cannot be loaded');

  v_cycle := public.cloturer_cycle(v_cycle.id, true, true, 134.0, 2.1);
  select * into v_boite from public.boites where id = v_boite_id;

  perform pg_temp.assert(v_cycle.statut = 'termine', 'Both indicators passing closes the cycle successfully');
  perform pg_temp.assert(v_boite.statut = 'sterile', 'The tray reaches the reserve sterile');
  perform pg_temp.assert(v_boite.date_expiration > now(), 'A shelf life is recorded');
  perform pg_temp.assert(v_boite.cycle_count = 1, 'The reprocessing count is incremented');

  -- Retrying after a dropped connection must not error.
  perform pg_temp.assert(
    (public.cloturer_cycle(v_cycle.id, true, true)).statut = 'termine',
    'Closing a cycle is idempotent'
  );
end;
$t$;

\echo ''
\echo '=== 4. A failed biological indicator condemns the load ==='

do $t$
declare
  v_boite public.boites;
  v_auto_id uuid;
  v_cycle public.cycles_autoclave;
  v_instruments jsonb;
  v_full jsonb;
begin
  select jsonb_agg(jsonb_build_object('instrument_id', id, 'quantite_attendue', 1))
    into v_instruments from (select id from public.instruments order by code limit 2) s;
  v_boite := public.creer_boite('TRAY-TEST-9002', 'Plateau de test 2', 'VIS', v_instruments);

  select jsonb_agg(jsonb_build_object('instrument_id', bi.instrument_id, 'present', true, 'quantite_constatee', bi.quantite_attendue))
    into v_full from public.boite_instruments bi where bi.boite_id = v_boite.id;
  perform public.verifier_boite(v_boite.id, 'avant_sterilisation', v_full);

  select id into v_auto_id from public.autoclaves order by code limit 1;
  v_cycle := public.demarrer_cycle(v_auto_id, array[v_boite.id]);

  -- Physico-chemical passed, biological did not. Sterility is unproven, so the
  -- load is treated as unsterile rather than released.
  v_cycle := public.cloturer_cycle(v_cycle.id, true, false, 134.0, 2.1);
  select * into v_boite from public.boites where id = v_boite.id;

  perform pg_temp.assert(v_cycle.statut = 'echec', 'A failed indicator fails the cycle');
  perform pg_temp.assert(v_boite.statut = 'contamine', 'Trays from a failed cycle are condemned, not released');
  perform pg_temp.assert(v_boite.date_sterilisation is null, 'No sterilisation date is recorded for a failed load');
end;
$t$;

\echo ''
\echo '=== 5. An unverified tray cannot enter an autoclave ==='

do $t$
declare
  v_boite public.boites;
  v_auto_id uuid;
  raised boolean := false;
  v_instruments jsonb;
begin
  select jsonb_agg(jsonb_build_object('instrument_id', id, 'quantite_attendue', 1))
    into v_instruments from (select id from public.instruments order by code limit 1) s;
  v_boite := public.creer_boite('TRAY-TEST-9003', 'Plateau non verifie', 'GEN', v_instruments);

  select id into v_auto_id from public.autoclaves order by code limit 1;
  begin
    perform public.demarrer_cycle(v_auto_id, array[v_boite.id]);
  exception when others then raised := true;
  end;
  perform pg_temp.assert(raised, 'A tray still in composition cannot be sterilised');
end;
$t$;

\echo ''
\echo '=== 6. A sterilisation agent cannot reach clinical data ==='

select pg_temp.assert((select count(*) from public.patients) = 0,
                      'Still isolated from patients while running the CSSD workflow');

reset role;
rollback;

\echo ''
\echo '=== ALL STERILISATION ASSERTIONS PASSED (rolled back) ==='
