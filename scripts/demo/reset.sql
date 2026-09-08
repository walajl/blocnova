\set ON_ERROR_STOP on
-- ============================================================================
-- BlocNova — stage the demonstration
--
-- Puts the database into a known starting position so the walkthrough in
-- SCENARIO.md runs the same way every time. Run it shortly before presenting;
-- it is idempotent, so running it twice is safe.
--
-- It touches only the objects the demonstration uses. The 1900-case history the
-- models and baselines depend on is left alone.
-- ============================================================================

-- 1. A tray waiting to be composed, so the CSSD flow starts from the beginning.
delete from public.boite_instruments where boite_id in
  (select id from public.boites where code like 'TRAY-DEMO-%');
delete from public.cycle_boites where boite_id in
  (select id from public.boites where code like 'TRAY-DEMO-%');
delete from public.intervention_boites where boite_id in
  (select id from public.boites where code like 'TRAY-DEMO-%');
delete from public.boites where code like 'TRAY-DEMO-%';

-- 2. Today's list back to its opening state.
--
-- date_prevue is moved to the current date, keeping each case's time of day.
-- The seed stamps these cases on the day it runs, and every screen that lists
-- "today" filters on that date, so the whole demonstration emptied itself at
-- the first midnight after seeding: six cases became "Aucune intervention
-- programmée aujourd'hui" with nothing to explain why. Staging the night
-- before a defence and presenting the next morning is the normal way to use
-- this script, and it was the one way that did not work.
update public.interventions
   set date_prevue = current_date + date_prevue::time,
       heure_debut = case
                       when id = 'cccccccc-0000-0000-0000-000000000004'
                         then now() - interval '40 minutes'
                       else null
                     end,
       statut = case
                  when id = 'cccccccc-0000-0000-0000-000000000004' then 'en_cours'
                  when id = 'cccccccc-0000-0000-0000-000000000003' then 'patient_pret'
                  else 'planifiee'
                end::public.intervention_status,
       heure_fin = null
 where id::text like 'cccccccc-%';

-- The demonstration case starts clean: no trays scanned, no counts, no
-- checklist. Consumption events are append-only by policy, so the parent rows
-- are removed and the log goes with them.
delete from public.intervention_consommables
 where intervention_id = 'cccccccc-0000-0000-0000-000000000001';
delete from public.checklists_securite
 where intervention_id = 'cccccccc-0000-0000-0000-000000000001';
delete from public.intervention_boites
 where intervention_id = 'cccccccc-0000-0000-0000-000000000001';
delete from public.comptes_rendus
 where intervention_id::text like 'cccccccc-%';

-- The count-mismatch case is the one the demonstration turns on: 20 compresses
-- declared used against 5 logged, so the statistical check reports a normal
-- total while the deterministic cross-check refuses closure.
--
-- quantite_restante has to be restored explicitly. Resetting the status alone
-- looked sufficient until a rehearsal actually closed this case: the count
-- stayed wherever the last run left it, and the mismatch — the whole point of
-- the step — silently disappeared on every subsequent run.
update public.intervention_consommables
   set quantite_restante = 0
 where intervention_id = 'cccccccc-0000-0000-0000-000000000004';

-- 3. No alert on screen when the surgeon signs in; the demonstration raises one.
update public.alertes set acquittee_at = now() where acquittee_at is null;

-- 3b. One recommendation waiting for the instrumentiste, so §6 of the manual is
--     visible rather than merely implemented.
--
--     The line above acknowledges every open alert, including the notification
--     the recommendation trigger produced. Nothing would raise it again, because
--     the trigger fires on a *change* to the recommendation and the column keeps
--     its value across resets — so the inbox would open empty at every rehearsal
--     and the feature would look absent. Clearing the column and setting it again
--     is what makes the notification real rather than staged: it travels the same
--     trigger the application uses.
--     Les deux colonnes sont vidées ensemble, puis reposées ensemble. Les vider
--     séparément produisait deux notifications au lieu d'une : effacer la liste
--     d'instruments est déjà un changement de recommandation, et la position du
--     patient — restée renseignée — suffisait à en justifier une.
--     Les deux instructions tiennent dans une transaction : avec
--     `ON_ERROR_STOP`, un échec sur la seconde laisserait sinon le cas 003 sans
--     position de patient et le reste du script non exécuté — une base de
--     démonstration à moitié préparée, ce qui est pire que pas préparée.
begin;
update public.interventions
   set instruments_supplementaires = '{}',
       position_patient = null
 where id = 'cccccccc-0000-0000-0000-000000000003';

update public.interventions
   set instruments_supplementaires = array['Pince de Kocher longue', 'Écarteur de Farabeuf'],
       position_patient = 'Décubitus latéral'
 where id = 'cccccccc-0000-0000-0000-000000000003';
commit;

-- 4. Sterile trays available to scan, and one deliberately not sterile so the
--    refusal can be shown.
update public.boites
   set statut = 'sterile',
       date_sterilisation = now() - interval '2 days',
       date_expiration = now() + interval '28 days'
 where code in ('TRAY-1101-ORT', 'TRAY-1102-ORT', 'TRAY-1201-VIS');

update public.boites
   set statut = 'a_steriliser', date_sterilisation = null, date_expiration = null
 where code = 'TRAY-1104-ORT';

-- 5. Exactly one non-conforming cycle, so the recall page tells one clear story.
update public.cycles_autoclave
   set statut = 'termine', test_biologique = true, commentaire = null
 where statut = 'echec';

update public.cycles_autoclave c
   set statut = 'echec', test_biologique = false,
       commentaire = 'Indicateur biologique non conforme après incubation.'
  from (
    select c2.id
      from public.cycles_autoclave c2
     where c2.debut > now() - interval '60 days'
       and (select count(*) from public.patients_exposes_au_cycle(c2.id)) between 3 and 10
     order by c2.debut desc
     limit 1
  ) pick
 where c.id = pick.id;

select 'trays sterile'   as item, count(*)::text from public.boites where statut = 'sterile'
union all select 'trays awaiting', count(*)::text from public.boites where statut = 'a_steriliser'
union all select 'cases today',    count(*)::text from public.interventions
    where date_prevue >= date_trunc('day', now()) and date_prevue < date_trunc('day', now()) + interval '1 day'
union all select 'open alerts',    count(*)::text from public.alertes where acquittee_at is null
union all select 'failed cycle exposes', coalesce((select cas_exposes::text from public.cycles_non_conformes() limit 1), '0');
