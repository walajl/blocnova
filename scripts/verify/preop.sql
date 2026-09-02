-- ============================================================================
-- BlocNova — pre-operative workflow assertions
--
-- Runs in a transaction and rolls back, so it is safe against a live database.
-- Covers the last automated barrier before a tray is opened over a patient.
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

select id as instru_id from public.profiles where role = 'instrumentiste' order by matricule limit 1 \gset
select id as steri_id  from public.profiles where role = 'agent_sterilisation' limit 1 \gset

-- A fresh intervention to scan into; the seeded ones are historical.
insert into public.interventions (id, patient_id, acte_id, date_prevue, statut)
select 'bbbbbbbb-0000-0000-0000-000000000001',
       (select id from public.patients order by mrn limit 1),
       (select id from public.actes order by code limit 1),
       now(), 'planifiee';

select set_config('request.jwt.claims',
  json_build_object('sub', :'instru_id', 'role', 'authenticated', 'user_role', 'instrumentiste')::text,
  true);
set local role authenticated;

\echo ''
\echo '=== 1. Scanning a sterile tray ==='

do $t$
declare
  v_hash text; v_boite public.boites; v_link public.intervention_boites;
begin
  select qr_hash into v_hash from public.boites where statut = 'sterile'
    and (date_expiration is null or date_expiration > now()) limit 1;

  v_boite := public.scanner_boite_intervention('bbbbbbbb-0000-0000-0000-000000000001', v_hash);
  perform pg_temp.assert(v_boite.statut = 'en_utilisation', 'A scanned tray is marked in use');

  select * into v_link from public.intervention_boites
   where intervention_id = 'bbbbbbbb-0000-0000-0000-000000000001' and boite_id = v_boite.id;

  perform pg_temp.assert(v_link.sterilite_confirmee, 'Sterility is recorded as confirmed');
  perform pg_temp.assert(v_link.scanne_at is not null, 'The scan is timestamped');
  -- This row is what a recall later reads to find exposed patients.
  perform pg_temp.assert(v_link.scanne_par is not null, 'The scanning operator is recorded');
end;
$t$;

\echo ''
\echo '=== 2. Trays that must be refused ==='

do $t$
declare raised boolean := false;
begin
  begin
    perform public.scanner_boite_intervention('bbbbbbbb-0000-0000-0000-000000000001',
      'deadbeef00000000000000000000000000000000000000000000000000000000');
  exception when others then raised := true; end;
  perform pg_temp.assert(raised, 'An unrecognised QR code is refused');
end;
$t$;

do $t$
declare v_hash text; raised boolean := false;
begin
  -- A tray still awaiting sterilisation must never reach a patient.
  select qr_hash into v_hash from public.boites where statut = 'a_steriliser' limit 1;
  begin
    perform public.scanner_boite_intervention('bbbbbbbb-0000-0000-0000-000000000001', v_hash);
  exception when others then raised := true; end;
  perform pg_temp.assert(raised, 'A tray that is not sterile is refused');
end;
$t$;

do $t$
declare v_hash text; raised boolean := false;
begin
  reset role;
  -- Age a sterile tray past its shelf life.
  update public.boites set date_expiration = now() - interval '1 day'
   where id = (select id from public.boites where statut = 'sterile' limit 1)
  returning qr_hash into v_hash;
  set local role authenticated;

  begin
    perform public.scanner_boite_intervention('bbbbbbbb-0000-0000-0000-000000000001', v_hash);
  exception when others then raised := true; end;
  -- Expired is not sterile in practice, whatever the status column says.
  perform pg_temp.assert(raised, 'An expired tray is refused even though its status says sterile');
end;
$t$;

\echo ''
\echo '=== 3. Safety checklist ==='

do $t$
declare
  v_before integer; v_after integer; v_statut public.intervention_status;
begin
  select count(*) into v_before from public.alertes
   where intervention_id = 'bbbbbbbb-0000-0000-0000-000000000001';

  perform public.enregistrer_checklist(
    'bbbbbbbb-0000-0000-0000-000000000001', 'avant_intervention',
    true, true, false, false, false, true, null);

  perform pg_temp.assert(
    exists (select 1 from public.checklists_securite
             where intervention_id = 'bbbbbbbb-0000-0000-0000-000000000001'
               and phase = 'avant_intervention' and salle_prete),
    'The checklist is recorded');

  -- Re-submitting the same phase updates rather than duplicating.
  perform public.enregistrer_checklist(
    'bbbbbbbb-0000-0000-0000-000000000001', 'avant_intervention',
    true, true, true, true, false, false, 'Compresses manquantes');

  perform pg_temp.assert(
    (select count(*) from public.checklists_securite
      where intervention_id = 'bbbbbbbb-0000-0000-0000-000000000001'
        and phase = 'avant_intervention') = 1,
    'Re-submitting a phase updates it instead of duplicating');

  select count(*) into v_after from public.alertes
   where intervention_id = 'bbbbbbbb-0000-0000-0000-000000000001';

  -- The toggle must actually escalate. A checkbox that recorded a concern
  -- without telling anyone would be worse than no checkbox.
  perform pg_temp.assert(v_after = v_before + 1, 'Requesting a surgeon alert raises a real alert row');
  perform pg_temp.assert(
    (select severite from public.alertes
      where intervention_id = 'bbbbbbbb-0000-0000-0000-000000000001'
      order by created_at desc limit 1) = 'critique',
    'The raised alert is critical severity');

  -- Cancelling from the checklist cancels the intervention itself.
  perform public.enregistrer_checklist(
    'bbbbbbbb-0000-0000-0000-000000000001', 'avant_sterilisation',
    false, false, false, false, true, false, 'Patient non présenté');

  select statut into v_statut from public.interventions
   where id = 'bbbbbbbb-0000-0000-0000-000000000001';
  perform pg_temp.assert(v_statut = 'annulee', 'Marking the act cancelled cancels the intervention');
end;
$t$;

\echo ''
\echo '=== 4. Declared consumables ==='

do $t$
declare v_lignes jsonb; v_row public.intervention_consommables;
begin
  select jsonb_agg(jsonb_build_object('consommable_id', id, 'quantite_initiale', 10))
    into v_lignes from (select id from public.consommables order by code limit 3) s;

  perform public.declarer_consommables('bbbbbbbb-0000-0000-0000-000000000001', v_lignes);

  perform pg_temp.assert(
    (select count(*) from public.intervention_consommables
      where intervention_id = 'bbbbbbbb-0000-0000-0000-000000000001') = 3,
    'Opened consumables are recorded before the operation');

  select * into v_row from public.intervention_consommables
   where intervention_id = 'bbbbbbbb-0000-0000-0000-000000000001' limit 1;
  -- quantite_utilisee is generated; with nothing returned yet it must be null,
  -- not zero, or the closing reconciliation would start from a false premise.
  perform pg_temp.assert(v_row.quantite_restante is null, 'The remaining count starts empty');
  perform pg_temp.assert(v_row.quantite_utilisee is null, 'Used is unknown until a final count exists');
end;
$t$;

\echo ''
\echo '=== 5. A sterilisation agent cannot run the pre-op flow ==='

do $t$
declare raised boolean := false; v_hash text;
begin
  reset role;
  select qr_hash into v_hash from public.boites where statut = 'sterile' limit 1;
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.profiles where role = 'agent_sterilisation' limit 1),
                      'role', 'authenticated', 'user_role', 'agent_sterilisation')::text, true);
  set local role authenticated;

  begin
    perform public.scanner_boite_intervention('bbbbbbbb-0000-0000-0000-000000000001', v_hash);
  exception when others then raised := true; end;
  perform pg_temp.assert(raised, 'An agent de stérilisation cannot scan a tray into an intervention');
end;
$t$;

reset role;
rollback;

\echo ''
\echo '=== ALL PRE-OP ASSERTIONS PASSED (rolled back) ==='
