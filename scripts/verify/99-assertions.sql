-- ============================================================================
-- BlocNova — schema verification assertions
--
-- The same checks as the pgTAP suite, written in portable SQL so they run on a
-- stock PostgreSQL instance. Any failure raises, so the script either completes
-- clean or stops at the first broken guarantee.
-- ============================================================================
\set ON_ERROR_STOP on

-- Tout se déroule dans une transaction annulée à la fin, comme les suites de
-- domaine à côté.
--
-- Le fichier n'en avait aucune, et la section qui éprouve la porte de clôture
-- crée quatre interventions de test. Elles étaient donc validées et restaient
-- dans la base — au point que ce fichier laissait derrière lui exactement ce que
-- sa propre assertion interdit : « aucune intervention fabriquée n'est laissée
-- sans drapeau ». Elle passait à l'exécution qui les créait et échouait à la
-- suivante, ce qui l'a fait passer pour un défaut du schéma plutôt que du test.
-- Quatre lignes traînaient ainsi dans la base de démonstration depuis le
-- 4 septembre, comptées comme des cas réels par les statistiques.
begin;

create or replace function pg_temp.assert(cond boolean, name text)
returns void language plpgsql as $$
begin
  if cond then
    raise notice '  PASS  %', name;
  else
    raise exception 'FAILED: %', name;
  end if;
end;
$$;

\echo ''
\echo '=== 1. Row level security coverage ==='

select pg_temp.assert(
  (select count(*) from pg_tables where schemaname = 'public' and rowsecurity = false) = 0,
  'Every table in the public schema has RLS enabled'
);

-- FORCE matters separately: without it the table owner bypasses every policy,
-- so the isolation checks below could pass while a privileged connection still
-- read everything.
select pg_temp.assert(
  (select count(*) from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and c.relrowsecurity and not c.relforcerowsecurity
      and c.relname <> 'audit_logs') = 0,
  'RLS is FORCEd everywhere except the append-only audit log'
);

\echo ''
\echo '=== 2. Seed sanity (so the emptiness checks below mean something) ==='

select pg_temp.assert((select count(*) from public.patients)      > 0, 'Seed created patients');
select pg_temp.assert((select count(*) from public.interventions) > 0, 'Seed created interventions');
select pg_temp.assert((select count(*) from public.boites)        > 0, 'Seed created instrument trays');
-- Les douze comptes du seed doivent exister et être actifs. On les nomme plutôt
-- que de les compter : un décompte exact se casse dès qu'un compte est ajouté
-- légitimement — ce qui est arrivé, et ce que l'écran Personnel fera en usage
-- réel. Nommer les matricules reste plus fort qu'un total, puisqu'un compte
-- manquant ne peut plus être masqué par un compte de test qui traîne.
select pg_temp.assert(
  (select count(*) from public.profiles
    where matricule in ('BN-10001','BN-10002','BN-10003','BN-10004','BN-10005','BN-10006',
                        'BN-10007','BN-10008','BN-10009','BN-10010','BN-10011','BN-10012',
                        'BN-10013')
      and actif) = 13,
  'The thirteen seeded staff accounts all exist and are active');

-- Et chaque rôle est représenté : un seed qui aurait perdu son agent de
-- stérilisation passerait le contrôle ci-dessus si un autre rôle doublait.
select pg_temp.assert(
  (select count(distinct role) from public.profiles where actif) = 7,
  'All seven roles are represented among active staff');

-- Un bloc est composé de salles (carnet) : aucune salle hors d'un bloc.
select pg_temp.assert(
  not exists (select 1 from public.salles where bloc_id is null),
  'Every room belongs to a bloc');
-- At least 2000, not exactly: the seed also stages the demonstration cases for
-- today, and pinning an exact total makes this assertion fail every time the
-- demo changes. What matters for training is that the history is large enough.
select pg_temp.assert(
  (select count(*) from public.interventions where is_synthetic) >= 2000,
  'Seed created at least 2000 synthetic historical interventions'
);

-- The honesty guarantee behind the flag: nothing fabricated may pass as real.
--
-- This first read "no unflagged row at all", which held only until the block
-- was used: a chef de service planning a real case through
-- planifier_intervention() made it fail on the first real day. Real cases are
-- the point. What must never exist is an unflagged row that no signed-in
-- clinician created, since generated data has no author: that is synthetic
-- data entering the population models train on and the mémoire reports as
-- measured results.
select pg_temp.assert(
  not exists (
    select 1
      from public.interventions i
     where not i.is_synthetic
       and not exists (
         select 1 from public.audit_logs a
          where a.table_name = 'interventions'
            and a.record_id = i.id::text
            and a.action = 'INSERT'
            and a.actor_id is not null)),
  'No fabricated intervention is left unflagged'
);

-- L'invariant que la clôture impose doit aussi tenir dans l'historique fabriqué.
-- Sinon la base contient des opérations clôturées que le système refuserait,
-- et c'est la première requête qu'un examinateur écrit.
select pg_temp.assert(
  (select count(*)
     from public.intervention_consommables ic
     join public.interventions i on i.id = ic.intervention_id
    where i.statut = 'terminee'
      and ic.quantite_utilisee is distinct from (
            select coalesce(sum(quantite), 0)
              from public.intervention_consommations c
             where c.intervention_id = ic.intervention_id
               and c.consommable_id = ic.consommable_id)) = 0,
  'Every closed intervention reconciles its counts, history included'
);

\echo ''
\echo '=== 3. The agent de sterilisation confidentiality boundary ==='

set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000aa","role":"authenticated","user_role":"agent_sterilisation"}';

select pg_temp.assert((select count(*) from public.patients)       = 0, 'agent_sterilisation cannot read patient identities');
select pg_temp.assert((select count(*) from public.interventions)  = 0, 'agent_sterilisation cannot read interventions');
select pg_temp.assert((select count(*) from public.comptes_rendus) = 0, 'agent_sterilisation cannot read operative reports');

-- Positive control. This is what proves the three assertions above are a policy
-- result rather than an empty table or a dead connection.
select pg_temp.assert(
  (select count(*) from public.boites) > 0,
  'POSITIVE CONTROL: agent_sterilisation still reads instrument trays'
);

\echo ''
\echo '=== 4. Care team access, and fail-closed on a missing claim ==='

set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000bb","role":"authenticated","user_role":"chirurgien"}';
select pg_temp.assert((select count(*) from public.patients) > 0, 'A surgeon can read patient identities');

-- auth_role() returns NULL rather than defaulting to the weakest role, so a
-- stripped or malformed token must get nothing at all.
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000cc","role":"authenticated"}';
select pg_temp.assert((select count(*) from public.boites) = 0, 'A token with no role claim is denied even catalogue data');

reset role;
reset request.jwt.claims;

\echo ''
\echo '=== 5. The closure gate ==='

-- Fixtures with fixed identifiers so the assertions can name them literally.
do $fx$
declare
  v_patient uuid; v_acte uuid; v_panseur uuid; v_compresse uuid;
begin
  select id into v_patient   from public.patients     order by mrn limit 1;
  select id into v_acte      from public.actes        order by code limit 1;
  select id into v_panseur   from public.profiles     where role = 'panseur' limit 1;
  select id into v_compresse from public.consommables where code = 'CMP-10';

  -- (A) Count still open: no final quantity recorded.
  insert into public.interventions (id, patient_id, acte_id, date_prevue, heure_debut, statut)
  values ('aaaaaaaa-0000-0000-0000-000000000001', v_patient, v_acte, now(), now(), 'en_cours');
  insert into public.intervention_consommables (intervention_id, consommable_id, quantite_initiale, quantite_restante)
  values ('aaaaaaaa-0000-0000-0000-000000000001', v_compresse, 10, null);

  -- (B) Both counts present but contradicting: 7 declared used, 5 logged.
  insert into public.interventions (id, patient_id, acte_id, date_prevue, heure_debut, statut)
  values ('aaaaaaaa-0000-0000-0000-000000000002', v_patient, v_acte, now(), now(), 'en_cours');
  insert into public.intervention_consommables (intervention_id, consommable_id, quantite_initiale, quantite_restante)
  values ('aaaaaaaa-0000-0000-0000-000000000002', v_compresse, 10, 3);
  insert into public.intervention_consommations (intervention_id, consommable_id, quantite, enregistre_par, client_event_id)
  values ('aaaaaaaa-0000-0000-0000-000000000002', v_compresse, 5, v_panseur, gen_random_uuid());
  insert into public.checklists_securite (intervention_id, phase, created_by, rien_a_signaler)
  values ('aaaaaaaa-0000-0000-0000-000000000002', 'apres_intervention', v_panseur, true);
-- La clôture exige désormais le Sign Out OMS complet (carnet du 19/09).
insert into public.checklist_oms (intervention_id, moment, items, complete)
values ('aaaaaaaa-0000-0000-0000-000000000002', 'sign_out', '{"comptage_correct": true}'::jsonb, true)
on conflict (intervention_id, moment) do update set complete = true;

  -- (C) Everything reconciles: 7 declared, 4 + 3 logged, checklist present.
  insert into public.interventions (id, patient_id, acte_id, date_prevue, heure_debut, statut)
  values ('aaaaaaaa-0000-0000-0000-000000000003', v_patient, v_acte, now(), now(), 'en_cours');
  insert into public.intervention_consommables (intervention_id, consommable_id, quantite_initiale, quantite_restante)
  values ('aaaaaaaa-0000-0000-0000-000000000003', v_compresse, 10, 3);
  insert into public.intervention_consommations (intervention_id, consommable_id, quantite, enregistre_par, client_event_id)
  values ('aaaaaaaa-0000-0000-0000-000000000003', v_compresse, 4, v_panseur, gen_random_uuid()),
         ('aaaaaaaa-0000-0000-0000-000000000003', v_compresse, 3, v_panseur, gen_random_uuid());
  insert into public.checklists_securite (intervention_id, phase, created_by, rien_a_signaler)
  values ('aaaaaaaa-0000-0000-0000-000000000003', 'apres_intervention', v_panseur, true);
-- La clôture exige désormais le Sign Out OMS complet (carnet du 19/09).
insert into public.checklist_oms (intervention_id, moment, items, complete)
values ('aaaaaaaa-0000-0000-0000-000000000003', 'sign_out', '{"comptage_correct": true}'::jsonb, true)
on conflict (intervention_id, moment) do update set complete = true;

  -- (D) Reconciles, but the closing checklist was never completed.
  insert into public.interventions (id, patient_id, acte_id, date_prevue, heure_debut, statut)
  values ('aaaaaaaa-0000-0000-0000-000000000004', v_patient, v_acte, now(), now(), 'en_cours');
  insert into public.intervention_consommables (intervention_id, consommable_id, quantite_initiale, quantite_restante)
  values ('aaaaaaaa-0000-0000-0000-000000000004', v_compresse, 5, 5);
end;
$fx$;

set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000dd","role":"authenticated","user_role":"panseur"}';

do $t$
declare raised boolean := false;
begin
  begin perform public.close_intervention('aaaaaaaa-0000-0000-0000-000000000001');
  exception when others then raised := true; end;
  perform pg_temp.assert(raised, 'Closure refused while a consumable has no final count');
end;
$t$;

-- The headline safety check: two independent measurements of the same quantity.
-- Disagreement means something was used but never logged.
do $t$
declare raised boolean := false;
begin
  begin perform public.close_intervention('aaaaaaaa-0000-0000-0000-000000000002');
  exception when others then raised := true; end;
  perform pg_temp.assert(raised, 'Closure refused when declared and logged usage disagree');
end;
$t$;

do $t$
declare raised boolean := false;
begin
  begin perform public.close_intervention('aaaaaaaa-0000-0000-0000-000000000004');
  exception when others then raised := true; end;
  perform pg_temp.assert(raised, 'Closure refused when the closing checklist is missing');
end;
$t$;

do $t$
declare ok boolean := false;
begin
  begin
    perform public.close_intervention('aaaaaaaa-0000-0000-0000-000000000003');
    ok := true;
  exception when others then ok := false; end;
  perform pg_temp.assert(ok, 'Closure succeeds when counts reconcile and the checklist exists');
end;
$t$;

-- A phone that lost its connection mid-call will retry; a failed retry would
-- make staff believe closure never happened.
do $t$
declare ok boolean := false;
begin
  begin
    perform public.close_intervention('aaaaaaaa-0000-0000-0000-000000000003');
    ok := true;
  exception when others then ok := false; end;
  perform pg_temp.assert(ok, 'Closure is idempotent, so a retry after a dropped connection is safe');
end;
$t$;

set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ee","role":"authenticated","user_role":"agent_sterilisation"}';
do $t$
declare raised boolean := false;
begin
  begin perform public.close_intervention('aaaaaaaa-0000-0000-0000-000000000003');
  exception when others then raised := true; end;
  perform pg_temp.assert(raised, 'An agent de sterilisation cannot close an intervention');
end;
$t$;

reset role;
reset request.jwt.claims;

\echo ''
\echo '=== 6. Traceability chain supports a sanitary recall ==='

select pg_temp.assert(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'patients_exposes_au_cycle') = 1,
  'patients_exposes_au_cycle() exists for cycle-to-patient recall'
);

select pg_temp.assert(
  (select count(*) from public.audit_logs) > 0,
  'Audit trigger recorded the seed activity'
);

rollback;

\echo ''
\echo '=== ALL ASSERTIONS PASSED (rolled back) ==='
