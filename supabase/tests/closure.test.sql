-- ============================================================================
-- BlocNova — intervention closure gate
--
-- close_intervention() is the safety control that prevents an operation being
-- signed off while the consumable count does not reconcile. These tests are the
-- evidence that it cannot be bypassed, including by a direct API call.
-- ============================================================================
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

-- ---------------------------------------------------------------------------
-- Fixtures, created with fixed identifiers so the assertions below can name
-- them literally.
-- ---------------------------------------------------------------------------
do $fx$
declare
  v_patient uuid;
  v_acte    uuid;
  v_panseur uuid;
  v_compresse uuid;
begin
  select id into v_patient   from public.patients     order by mrn limit 1;
  select id into v_acte      from public.actes        order by code limit 1;
  select id into v_panseur   from public.profiles     where role = 'panseur' limit 1;
  select id into v_compresse from public.consommables where code = 'CMP-10';

  -- (A) Count still open: no final quantity recorded.
  insert into public.interventions (id, patient_id, acte_id, date_prevue, heure_debut, statut)
  values ('aaaaaaaa-0000-0000-0000-000000000001', v_patient, v_acte, now(), now(), 'en_cours');
  insert into public.intervention_consommables
    (intervention_id, consommable_id, quantite_initiale, quantite_restante)
  values ('aaaaaaaa-0000-0000-0000-000000000001', v_compresse, 10, null);

  -- (B) Counts recorded but contradicting each other: 7 declared used, 5 logged.
  insert into public.interventions (id, patient_id, acte_id, date_prevue, heure_debut, statut)
  values ('aaaaaaaa-0000-0000-0000-000000000002', v_patient, v_acte, now(), now(), 'en_cours');
  insert into public.intervention_consommables
    (intervention_id, consommable_id, quantite_initiale, quantite_restante)
  values ('aaaaaaaa-0000-0000-0000-000000000002', v_compresse, 10, 3);
  insert into public.intervention_consommations
    (intervention_id, consommable_id, quantite, enregistre_par, client_event_id)
  values ('aaaaaaaa-0000-0000-0000-000000000002', v_compresse, 5, v_panseur, gen_random_uuid());
  insert into public.checklists_securite (intervention_id, phase, created_by, rien_a_signaler)
  values ('aaaaaaaa-0000-0000-0000-000000000002', 'apres_intervention', v_panseur, true);

  -- (C) Everything reconciles: 7 declared used, 7 logged, checklist present.
  insert into public.interventions (id, patient_id, acte_id, date_prevue, heure_debut, statut)
  values ('aaaaaaaa-0000-0000-0000-000000000003', v_patient, v_acte, now(), now(), 'en_cours');
  insert into public.intervention_consommables
    (intervention_id, consommable_id, quantite_initiale, quantite_restante)
  values ('aaaaaaaa-0000-0000-0000-000000000003', v_compresse, 10, 3);
  insert into public.intervention_consommations
    (intervention_id, consommable_id, quantite, enregistre_par, client_event_id)
  values ('aaaaaaaa-0000-0000-0000-000000000003', v_compresse, 4, v_panseur, gen_random_uuid()),
         ('aaaaaaaa-0000-0000-0000-000000000003', v_compresse, 3, v_panseur, gen_random_uuid());
  insert into public.checklists_securite (intervention_id, phase, created_by, rien_a_signaler)
  values ('aaaaaaaa-0000-0000-0000-000000000003', 'apres_intervention', v_panseur, true);

  -- (D) Reconciles, but the closing checklist was never completed.
  insert into public.interventions (id, patient_id, acte_id, date_prevue, heure_debut, statut)
  values ('aaaaaaaa-0000-0000-0000-000000000004', v_patient, v_acte, now(), now(), 'en_cours');
  insert into public.intervention_consommables
    (intervention_id, consommable_id, quantite_initiale, quantite_restante)
  values ('aaaaaaaa-0000-0000-0000-000000000004', v_compresse, 5, 5);
end;
$fx$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000dd","role":"authenticated","user_role":"panseur"}';

select throws_ok(
  $q$ select public.close_intervention('aaaaaaaa-0000-0000-0000-000000000001') $q$,
  'P0001', null,
  'Closure is refused while any consumable has no final count'
);

-- The headline safety check: the declared count and the logged count are two
-- independent measurements, and disagreement means something was used but never
-- recorded — the condition that precedes a retained foreign body.
select throws_ok(
  $q$ select public.close_intervention('aaaaaaaa-0000-0000-0000-000000000002') $q$,
  'P0001', null,
  'Closure is refused when declared usage and logged usage disagree'
);

select throws_ok(
  $q$ select public.close_intervention('aaaaaaaa-0000-0000-0000-000000000004') $q$,
  'P0001', null,
  'Closure is refused when the closing safety checklist is missing'
);

select lives_ok(
  $q$ select public.close_intervention('aaaaaaaa-0000-0000-0000-000000000003') $q$,
  'Closure succeeds when both counts reconcile and the checklist exists'
);

-- A phone that lost its connection mid-call will retry. If the retry failed,
-- staff would believe closure had not happened and try to force it.
select lives_ok(
  $q$ select public.close_intervention('aaaaaaaa-0000-0000-0000-000000000003') $q$,
  'Closure is idempotent, so a retry after a dropped connection is safe'
);

-- Authorisation is checked inside the function, not merely in the UI.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000ee","role":"authenticated","user_role":"agent_sterilisation"}';
select throws_ok(
  $q$ select public.close_intervention('aaaaaaaa-0000-0000-0000-000000000003') $q$,
  '42501', null,
  'An agent de stérilisation cannot close an intervention'
);

select * from finish();
rollback;
