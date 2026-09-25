-- Bypass attempts: can the safety invariants be circumvented by writing
-- directly to tables instead of calling the guarded functions?
--
-- Every guarantee this project claims is enforced by a SECURITY DEFINER
-- function that raises. That is only true if the underlying tables refuse the
-- same write when it arrives by another route. A signed-in clinician holds a
-- real JWT and can call PostgREST directly, so "the UI does not offer it" is
-- not an answer. These assertions attack each invariant from that position.
--
-- Runs inside a transaction and rolls back.

\set ON_ERROR_STOP on
begin;

-- Unlike the other suites this one records failures and keeps going. A bypass
-- audit is only useful if it reports every hole in one pass; stopping at the
-- first one hides the rest and invites fixing them one reconnaissance at a time.
create temporary table failures (name text);
-- The assertions run as `authenticated`, so that role must be able to record
-- its own failures.
grant insert, select on failures to authenticated;

create or replace function pg_temp.assert(cond boolean, name text)
returns void language plpgsql as $$
begin
  if cond then
    raise notice '  PASS  %', name;
  else
    raise warning '  FAIL  %', name;
    insert into failures values (name);
  end if;
end;
$$;

select id as chir_id from public.profiles where role = 'chirurgien' limit 1 \gset
select id as pans_id from public.profiles where role = 'panseur'    limit 1 \gset

-- An open case with an unbalanced count: 4 opened, 0 remaining declared, and
-- nothing logged during the operation. Four units are unaccounted for.
-- The surgeon is assigned to the case. The threat being modelled is not an
-- outsider but the clinician who is legitimately on it: they hold a valid
-- token, pass every care-team check, and are the person with a motive to
-- close a case whose count will not reconcile.
insert into public.interventions
  (id, patient_id, acte_id, chirurgien_id, date_prevue, statut)
select 'dddddddd-0000-0000-0000-000000000001',
       (select id from public.patients order by mrn limit 1),
       (select id from public.actes order by code limit 1),
       :'chir_id', now(), 'en_cours';

insert into public.intervention_consommables
  (intervention_id, consommable_id, quantite_initiale, quantite_restante)
select 'dddddddd-0000-0000-0000-000000000001',
       (select id from public.consommables order by code limit 1), 4, 0;

-- A second case, correctly reconciled: 2 opened, 0 remaining, 2 logged, and a
-- closing checklist. Section 8 closes and signs it. Without that control this
-- suite would pass just as well if the guards refused everything.
insert into public.interventions
  (id, patient_id, acte_id, chirurgien_id, date_prevue, statut)
select 'dddddddd-0000-0000-0000-000000000002',
       (select id from public.patients order by mrn limit 1),
       (select id from public.actes order by code limit 1),
       :'chir_id', now(), 'en_cours';

insert into public.intervention_consommables
  (intervention_id, consommable_id, quantite_initiale, quantite_restante)
select 'dddddddd-0000-0000-0000-000000000002',
       (select id from public.consommables order by code limit 1), 2, 0;

insert into public.intervention_consommations
  (intervention_id, consommable_id, quantite, enregistre_par, client_event_id)
select 'dddddddd-0000-0000-0000-000000000002',
       (select id from public.consommables order by code limit 1), 1,
       :'pans_id', gen_random_uuid()
from generate_series(1, 2);

insert into public.checklists_securite
  (intervention_id, phase, rien_a_signaler, created_by)
values ('dddddddd-0000-0000-0000-000000000002', 'apres_intervention', true, :'pans_id');
-- La clôture exige désormais le Sign Out OMS complet (carnet du 19/09).
insert into public.checklist_oms (intervention_id, moment, items, complete)
values ('dddddddd-0000-0000-0000-000000000002', 'sign_out', '{"comptage_correct": true}'::jsonb, true)
on conflict (intervention_id, moment) do update set complete = true;

select set_config('request.jwt.claims',
  json_build_object('sub', :'chir_id', 'role', 'authenticated', 'user_role', 'chirurgien')::text,
  true);
set local role authenticated;

\echo ''
\echo '=== 1. The closure gate cannot be walked around ==='

do $t$
declare v_ok boolean; v_statut public.intervention_status;
begin
  -- The guarded route refuses: 4 opened minus 0 remaining is 4 used, but the
  -- intra-op log holds none. Something was used and never recorded.
  begin
    perform public.close_intervention('dddddddd-0000-0000-0000-000000000001');
    v_ok := false;
  exception when others then v_ok := true;
  end;
  perform pg_temp.assert(v_ok, 'close_intervention() refuses an unbalanced count');

  -- The same outcome by direct write. If this succeeds the gate is decorative:
  -- any client holding a valid token could mark the case closed itself.
  begin
    update public.interventions set statut = 'terminee'
     where id = 'dddddddd-0000-0000-0000-000000000001';
  exception when others then null;
  end;
  select statut into v_statut from public.interventions
   where id = 'dddddddd-0000-0000-0000-000000000001';
  perform pg_temp.assert(v_statut is distinct from 'terminee',
    'A direct UPDATE cannot mark an unbalanced case terminee');
end;
$t$;

\echo ''
\echo '=== 2. The intra-op log is append-only in fact, not only by intention ==='

-- Logging a count belongs to the panseur; the insert policy deliberately
-- excludes the surgeon. Become that role to create the event, then attack it.
select set_config('request.jwt.claims',
  json_build_object('sub', :'pans_id', 'role', 'authenticated', 'user_role', 'panseur')::text,
  true);

do $t$
declare v_before integer; v_after integer; v_id uuid; v_qty integer;
begin
  insert into public.intervention_consommations
    (intervention_id, consommable_id, quantite, enregistre_par, client_event_id)
  select 'dddddddd-0000-0000-0000-000000000001',
         (select id from public.consommables order by code limit 1), 3,
         (select id from public.profiles where role = 'panseur' limit 1),
         gen_random_uuid()
  returning id into v_id;

  select count(*) into v_before from public.intervention_consommations
   where intervention_id = 'dddddddd-0000-0000-0000-000000000001';

  -- Deleting an event would let someone erase a compress from the count after
  -- the fact. This is the write that must be impossible.
  begin
    delete from public.intervention_consommations where id = v_id;
  exception when others then null;
  end;
  select count(*) into v_after from public.intervention_consommations
   where intervention_id = 'dddddddd-0000-0000-0000-000000000001';
  perform pg_temp.assert(v_after = v_before, 'A logged consumption cannot be deleted');

  -- Rewriting the quantity is the same erasure by another name.
  begin
    update public.intervention_consommations set quantite = 99 where id = v_id;
  exception when others then null;
  end;
  select quantite into v_qty from public.intervention_consommations where id = v_id;
  perform pg_temp.assert(v_qty = 3, 'A logged consumption cannot be rewritten');
end;
$t$;

-- Back to the surgeon for the remaining attacks.
select set_config('request.jwt.claims',
  json_build_object('sub', :'chir_id', 'role', 'authenticated', 'user_role', 'chirurgien')::text,
  true);

\echo ''
\echo '=== 3. Sterility cannot be self-declared ==='

do $t$
declare v_id uuid; v_statut public.box_status;
begin
  -- A tray reaches sterile by passing an autoclave cycle with both indicators.
  -- If a client can simply write the status, the whole CSSD chain is bypassable
  -- and the traceability records a sterilisation that never happened.
  select id into v_id from public.boites where statut <> 'sterile' limit 1;
  begin
    update public.boites set statut = 'sterile', date_sterilisation = now() where id = v_id;
  exception when others then null;
  end;
  select statut into v_statut from public.boites where id = v_id;
  perform pg_temp.assert(v_statut <> 'sterile',
    'A tray cannot be marked sterile without a cycle');
end;
$t$;

\echo ''
\echo '=== 4. Autoclave results cannot be revised after the fact ==='

do $t$
declare v_id uuid; v_bio boolean;
begin
  -- Flipping a failed biological indicator to passed would dissolve a recall:
  -- the exposed patients simply stop being exposed.
  select id into v_id from public.cycles_autoclave where test_biologique = false limit 1;
  if v_id is null then
    perform pg_temp.assert(true, 'SKIPPED: no failed cycle present');
    return;
  end if;
  begin
    update public.cycles_autoclave set test_biologique = true where id = v_id;
  exception when others then null;
  end;
  select test_biologique into v_bio from public.cycles_autoclave where id = v_id;
  perform pg_temp.assert(v_bio is not true,
    'A failed biological indicator cannot be flipped to passed');
end;
$t$;

\echo ''
\echo '=== 5. Roles cannot be self-granted ==='

do $t$
declare v_role public.app_role; v_target uuid;
begin
  -- The single most valuable write in the system: if a user can edit their own
  -- profile role, every RLS policy in the database becomes advisory.
  select id into v_target from public.profiles where role = 'chirurgien' limit 1;
  begin
    update public.profiles set role = 'chef_service' where id = v_target;
  exception when others then null;
  end;
  select role into v_role from public.profiles where id = v_target;
  perform pg_temp.assert(v_role is distinct from 'chef_service',
    'A clinician cannot promote themselves to chef de service');
end;
$t$;

\echo ''
\echo '=== 6. The audit trail cannot be edited by its subjects ==='

do $t$
declare v_before integer; v_after integer;
begin
  select count(*) into v_before from public.audit_logs;
  begin
    delete from public.audit_logs;
  exception when others then null;
  end;
  select count(*) into v_after from public.audit_logs;
  perform pg_temp.assert(v_after = v_before, 'Audit rows cannot be deleted by a clinician');
end;
$t$;

\echo ''
\echo '=== 7. A report cannot be signed by someone who did not operate ==='

do $t$
declare v_valide uuid;
begin
  insert into public.comptes_rendus (intervention_id, contenu)
  values ('dddddddd-0000-0000-0000-000000000001', '{}'::jsonb)
  on conflict do nothing;

  -- Signature is what makes the report a legal document. It must come from
  -- valider_compte_rendu() stamping the caller, never from a client-supplied id.
  begin
    update public.comptes_rendus
       set valide_par = (select id from public.profiles where role = 'panseur' limit 1),
           valide_at = now()
     where intervention_id = 'dddddddd-0000-0000-0000-000000000001';
  exception when others then null;
  end;
  select valide_par into v_valide from public.comptes_rendus
   where intervention_id = 'dddddddd-0000-0000-0000-000000000001';
  perform pg_temp.assert(v_valide is null,
    'A report cannot be signed by writing the signature field directly');
end;
$t$;

\echo ''
\echo '=== 8. POSITIVE CONTROL: the legitimate route still works ==='

do $t$
declare v_res public.interventions; v_cr public.comptes_rendus;
begin
  -- If the guards were merely blunt, this would fail too, and the seven
  -- refusals above would mean nothing.
  -- Carnet du 19/09 : la clôture revient au panseur (il compte), la signature
  -- au chirurgien de l'acte. Deux identités, dans cet ordre.
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.profiles where role = 'panseur' limit 1),
                      'role', 'authenticated', 'user_role', 'panseur')::text, true);
  v_res := public.close_intervention('dddddddd-0000-0000-0000-000000000002');
  perform pg_temp.assert(v_res.statut = 'terminee',
    'POSITIVE CONTROL: a reconciled case still closes');
  perform pg_temp.assert(v_res.heure_fin is not null,
    'POSITIVE CONTROL: closure stamps the end time');

  perform set_config('request.jwt.claims',
    json_build_object('sub', (select chirurgien_id from public.interventions
                               where id = 'dddddddd-0000-0000-0000-000000000002'),
                      'role', 'authenticated', 'user_role', 'chirurgien')::text, true);
  v_cr := public.valider_compte_rendu('dddddddd-0000-0000-0000-000000000002', '{}'::jsonb);
  perform pg_temp.assert(v_cr.valide_par = (select auth.uid()),
    'POSITIVE CONTROL: the report is signed, in the signer''s own name');
end;
$t$;

\echo ''
\echo '=== 9. An anonymous caller reaches nothing ==='

do $t$
declare v_ok boolean;
begin
  -- The publishable key ships inside the JavaScript bundle by design, so an
  -- unauthenticated caller always exists and always holds it. What must be true
  -- is that the key alone buys nothing.
  --
  -- has_role() returned NULL rather than false for a caller with no session,
  -- and `if not NULL then raise` does not raise, so every role gate in every
  -- privileged RPC was a no-op. Confirmed against the live project by creating
  -- a real tray with no account. The two assertions below are the two
  -- independent reasons that cannot happen again.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);

  perform pg_temp.assert(
    public.has_role('panseur', 'chirurgien', 'surveillant', 'chef_service') = false,
    'has_role() is false, not null, for a caller with no session');

  perform pg_temp.assert(
    not has_function_privilege('anon', 'public.creer_boite(text,text,text,jsonb)', 'execute'),
    'anon cannot execute a privileged RPC');
end;
$t$;

\echo ''
\echo '=== 10. Robustesse de auth_role() et voie d'administration ==='

do $t$
declare v_role text; v_count integer;
begin
  -- current_setting(..., true) rend NULL quand le paramètre n'a jamais été posé,
  -- mais la chaîne vide quand il a été posé à vide — ce que le regroupement de
  -- connexions produit réellement. Le cast ''::jsonb levait alors, et comme
  -- toutes les politiques passent par auth_role(), ce n'était pas une requête
  -- qui échouait mais toutes, sur toutes les tables.
  perform set_config('request.jwt.claims', '', true);

  select coalesce(public.auth_role()::text, 'NULL') into v_role;
  perform pg_temp.assert(v_role = 'NULL',
    'auth_role() rend NULL sur des revendications vides, sans lever');

  select count(*) into v_count from public.boites;
  perform pg_temp.assert(v_count = 0,
    'une session aux revendications vides ne lit rien, et n''erre pas');
end;
$t$;

reset role;


-- ============================================================================
-- La porte de clôture attaquée par ce qui n'est pas un UPDATE.
--
-- Trois trous réels, trouvés en attaquant la base plutôt qu'en la relisant.
-- `verifier_cloture()` parcourt les lignes déclarées : tout ce qui n'y figure
-- pas n'était pas vérifié. Le panseur pouvait donc SUPPRIMER la ligne qui le
-- bloquait, le chef de service INSÉRER un cas déjà « terminee », et un
-- consommable journalisé sans déclaration échappait à toute comparaison.
--
-- Les contrôles positifs comptent autant : une garde qui refuse tout passerait
-- ces épreuves aussi bien qu'une garde correcte, en rendant l'application
-- inutilisable.
-- ============================================================================
\echo ''
\echo '-- la porte, attaquée autrement que par UPDATE --'

do $gate$
declare
  v_pans uuid; v_chef uuid; v_chir uuid;
  v_pat uuid; v_acte uuid; v_cons uuid;
  v_case uuid; v_plan uuid;
  v_n integer; v_msg text;
begin
  select id into v_pans from public.profiles where role='panseur' limit 1;
  select id into v_chef from public.profiles where role='chef_service' limit 1;
  select id into v_chir from public.profiles where role='chirurgien' limit 1;
  select id into v_pat from public.patients limit 1;
  select id into v_acte from public.actes limit 1;
  select id into v_cons from public.consommables limit 1;

  -- Un cas en cours, volontairement déséquilibré.
  insert into public.interventions (patient_id, acte_id, chirurgien_id, panseur_id,
                                    date_prevue, statut, is_synthetic)
  values (v_pat, v_acte, v_chir, v_pans, now(), 'en_cours', true) returning id into v_case;
  insert into public.intervention_consommables
    (intervention_id, consommable_id, quantite_initiale, quantite_restante)
  values (v_case, v_cons, 10, 0);

  -- 1. Supprimer la ligne qui bloque.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_pans, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin delete from public.intervention_consommables where intervention_id = v_case;
  exception when others then null; end;
  execute 'reset role';
  select count(*) into v_n from public.intervention_consommables where intervention_id = v_case;
  perform pg_temp.assert(v_n = 1,
    'A declared consumable cannot be deleted mid-operation to unblock closure');

  -- 2. Créer un cas déjà terminé.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_chef, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  v_msg := null;
  begin
    insert into public.interventions (patient_id, acte_id, chirurgien_id,
                                      date_prevue, statut, is_synthetic)
    values (v_pat, v_acte, v_chir, now(), 'terminee', true);
  exception when others then v_msg := sqlerrm; end;
  execute 'reset role';
  perform pg_temp.assert(v_msg is not null,
    'An intervention cannot be INSERTed already terminee, bypassing the gate');

  -- 3. Un consommable journalisé sans déclaration bloque la clôture.
  delete from public.intervention_consommations where intervention_id = v_case;
  insert into public.intervention_consommations
    (intervention_id, consommable_id, quantite, enregistre_par, client_event_id)
  select v_case, id, 3, v_pans, gen_random_uuid()
    from public.consommables where id <> v_cons limit 1;
  update public.intervention_consommables set quantite_restante = 10
   where intervention_id = v_case;
  insert into public.checklists_securite (intervention_id, phase, created_by, rien_a_signaler)
  values (v_case, 'apres_intervention', v_pans, true)
  on conflict do nothing;
-- La clôture exige désormais le Sign Out OMS complet (carnet du 19/09).
insert into public.checklist_oms (intervention_id, moment, items, complete)
values (v_case, 'sign_out', '{"comptage_correct": true}'::jsonb, true)
on conflict (intervention_id, moment) do update set complete = true;
  v_msg := null;
  begin perform public.verifier_cloture(v_case);
  exception when others then v_msg := sqlerrm; end;
  perform pg_temp.assert(v_msg is not null,
    'A consumable logged without a declaration blocks closure');

  -- CONTRÔLE POSITIF : avant l'opération, une déclaration reste corrigeable.
  insert into public.interventions (patient_id, acte_id, chirurgien_id, panseur_id,
                                    date_prevue, statut, is_synthetic)
  values (v_pat, v_acte, v_chir, v_pans, now(), 'planifiee', true) returning id into v_plan;
  insert into public.intervention_consommables
    (intervention_id, consommable_id, quantite_initiale, quantite_restante)
  values (v_plan, v_cons, 5, null);
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_pans, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin delete from public.intervention_consommables where intervention_id = v_plan;
  exception when others then null; end;
  execute 'reset role';
  select count(*) into v_n from public.intervention_consommables where intervention_id = v_plan;
  perform pg_temp.assert(v_n = 0,
    'POSITIVE CONTROL: a mis-declared consumable can still be corrected before the case starts');

  -- CONTRÔLE POSITIF : créer un cas ouvert reste permis.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_chef, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  v_msg := null;
  begin
    insert into public.interventions (patient_id, acte_id, chirurgien_id,
                                      date_prevue, statut, is_synthetic)
    values (v_pat, v_acte, v_chir, now(), 'planifiee', true);
  exception when others then v_msg := sqlerrm; end;
  execute 'reset role';
  perform pg_temp.assert(v_msg is null,
    'POSITIVE CONTROL: an ordinary open intervention can still be created');

  perform set_config('request.jwt.claims', '', true);
end;
$gate$;


-- ============================================================================
-- Le dossier clôturé, attaqué après coup.
--
-- La porte vérifiait le comptage à l'instant de la clôture et plus jamais
-- ensuite : un cas réconcilié puis clôturé voyait son comptage réécrit, restait
-- « terminee », et portait un compte-rendu signé sur des chiffres devenus faux.
-- ============================================================================
\echo ''
\echo '-- le dossier clos, attaqué après coup --'

do $clos$
declare
  v_pans uuid; v_chir uuid; v_pat uuid; v_acte uuid; v_cons uuid;
  v_case uuid; v_n integer; v_msg text; v_statut text;
begin
  select id into v_pans from public.profiles where role='panseur' limit 1;
  select id into v_chir from public.profiles where role='chirurgien' limit 1;
  select id into v_pat from public.patients limit 1;
  select id into v_acte from public.actes limit 1;
  select id into v_cons from public.consommables limit 1;

  insert into public.interventions (patient_id, acte_id, chirurgien_id, panseur_id,
                                    date_prevue, statut, is_synthetic)
  values (v_pat, v_acte, v_chir, v_pans, now(), 'en_cours', true) returning id into v_case;
  insert into public.intervention_consommables
    (intervention_id, consommable_id, quantite_initiale, quantite_restante)
  values (v_case, v_cons, 10, 6);
  insert into public.intervention_consommations
    (intervention_id, consommable_id, quantite, enregistre_par, client_event_id)
  values (v_case, v_cons, 4, v_pans, gen_random_uuid());
  insert into public.checklists_securite (intervention_id, phase, created_by, rien_a_signaler)
  values (v_case, 'apres_intervention', v_pans, true);
-- La clôture exige désormais le Sign Out OMS complet (carnet du 19/09).
insert into public.checklist_oms (intervention_id, moment, items, complete)
values (v_case, 'sign_out', '{"comptage_correct": true}'::jsonb, true)
on conflict (intervention_id, moment) do update set complete = true;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_pans, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.close_intervention(v_case); exception when others then null; end;
  execute 'reset role';
  select statut into v_statut from public.interventions where id = v_case;
  perform pg_temp.assert(v_statut = 'terminee',
    'POSITIVE CONTROL: a reconciled case still closes through the API');

  -- Réécrire le comptage après la signature.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_pans, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  v_msg := null;
  begin
    perform public.enregistrer_comptage_final(
      v_case, json_build_array(json_build_object('consommable_id', v_cons,
                                                 'quantite_restante', 0))::jsonb);
  exception when others then v_msg := sqlerrm; end;
  execute 'reset role';
  perform pg_temp.assert(v_msg is not null,
    'A closed case''s final count cannot be rewritten after closure');

  -- Ajouter une consommation après la clôture.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_pans, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  v_msg := null;
  begin perform public.enregistrer_consommation(v_case, v_cons, 5, gen_random_uuid());
  exception when others then v_msg := sqlerrm; end;
  execute 'reset role';
  perform pg_temp.assert(v_msg is not null,
    'A consumption cannot be logged against a closed case');

  -- Le cas doit être resté cohérent.
  select count(*) into v_n
    from public.intervention_consommables ic
   where ic.intervention_id = v_case
     and ic.quantite_utilisee is distinct from coalesce((
       select sum(q.quantite) from public.intervention_consommations q
        where q.intervention_id = ic.intervention_id
          and q.consommable_id = ic.consommable_id), 0);
  perform pg_temp.assert(v_n = 0,
    'A closed case stays reconciled — the guarantee outlives the moment of closure');

  -- CONTRÔLE POSITIF : un cas annulé accepte encore ses comptes, parce que du
  -- matériel a pu être ouvert avant l'annulation.
  --
  -- Le cas est annulé depuis « en_cours », et non depuis « terminee » : rouvrir
  -- un dossier clos est désormais refusé, et cette assertion visait par erreur
  -- ce chemin-là. Elle éprouvait donc la mauvaise chose.
  declare v_annule uuid;
  begin
    insert into public.interventions (patient_id, acte_id, chirurgien_id, panseur_id,
                                      date_prevue, statut, is_synthetic)
    select i.patient_id, i.acte_id, i.chirurgien_id, i.panseur_id, now(), 'en_cours', true
      from public.interventions i where i.id = v_case
    returning id into v_annule;
    insert into public.intervention_consommables
      (intervention_id, consommable_id, quantite_initiale, quantite_restante)
    values (v_annule, v_cons, 5, null);
    update public.interventions set statut = 'annulee' where id = v_annule;

    perform set_config('request.jwt.claims',
      json_build_object('sub', v_pans, 'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_msg := null;
    begin
      insert into public.intervention_consommations
        (intervention_id, consommable_id, quantite, enregistre_par, client_event_id)
      values (v_annule, v_cons, 1, v_pans, gen_random_uuid());
    exception when others then v_msg := sqlerrm; end;
    execute 'reset role';
  end;
  perform pg_temp.assert(v_msg is null,
    'POSITIVE CONTROL: a cancelled case can still record what was actually opened');

  -- Et rouvrir un dossier clos reste refusé.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_pans, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  v_msg := null;
  begin update public.interventions set statut = 'en_cours' where id = v_case;
  exception when others then v_msg := sqlerrm; end;
  execute 'reset role';
  perform pg_temp.assert(v_msg is not null,
    'A closed case cannot be reopened to switch the immutability guard back off');

  perform set_config('request.jwt.claims', '', true);
end;
$clos$;

\echo ''
do $r$
declare v_n integer; v_row record;
begin
  select count(*) into v_n from failures;
  if v_n = 0 then
    raise notice 'ALL BYPASS ATTEMPTS REFUSED (rolled back)';
  else
    for v_row in select name from failures loop
      raise warning '    HOLE  %', v_row.name;
    end loop;
    -- Every hole is listed above before this aborts, so one run shows the whole
    -- picture; but the run must still fail, or a bypass would pass CI as a
    -- warning nobody reads.
    raise exception '% BYPASS ATTEMPT(S) SUCCEEDED', v_n;
  end if;
end;
$r$;
rollback;
