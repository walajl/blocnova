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

-- Test fixtures that once leaked into the demonstration project. Unreferenced,
-- but they appeared in the tray inventory in front of the jury.
delete from public.boites b
 where b.code like 'ZZPM-%'
   and not exists (select 1 from public.intervention_boites ib where ib.boite_id = b.id)
   and not exists (select 1 from public.cycle_boites cb where cb.boite_id = b.id);

-- 2. Today's list back to its opening state. « Today » is the Tunis date: run between
-- 00:00 and 01:00 Tunis, current_date (UTC) was still yesterday and dated the demo a day early.
--
-- date_prevue is moved to the current date, keeping each case's time of day.
-- The seed stamps these cases on the day it runs, and every screen that lists
-- "today" filters on that date, so the whole demonstration emptied itself at
-- the first midnight after seeding: six cases became "Aucune intervention
-- programmée aujourd'hui" with nothing to explain why. Staging the night
-- before a defence and presenting the next morning is the normal way to use
-- this script, and it was the one way that did not work.
update public.interventions
   set date_prevue = (now() at time zone 'Africa/Tunis')::date + date_prevue::time,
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

-- The demonstration team, so each role finds its own cases under « Mon
-- programme » (carnet du 19/09): BN-10003 operates cases 1 and 4, BN-10004
-- instruments them, BN-10005 circulates. The seed spread the six cases across
-- the whole staff, which left the demonstration accounts looking at someone
-- else's list.
update public.interventions i
   set chirurgien_id     = (select id from public.profiles where matricule = 'BN-10003'),
       instrumentiste_id = (select id from public.profiles where matricule = 'BN-10004'),
       panseur_id        = (select id from public.profiles where matricule = 'BN-10005')
 where i.id in ('cccccccc-0000-0000-0000-000000000001',
                'cccccccc-0000-0000-0000-000000000004');

-- WHO checklist. Case 4 is forty minutes into surgery, so its Sign In and Time
-- Out were done before induction and incision; its Sign Out is what the
-- closure step completes on screen, and closure is refused without it. Every
-- other demonstration case starts with nothing ticked.
delete from public.checklist_oms where intervention_id::text like 'cccccccc-%';
insert into public.checklist_oms (intervention_id, moment, items, complete, valide_par, valide_at)
select 'cccccccc-0000-0000-0000-000000000004', i.moment,
       jsonb_object_agg(i.cle, true), true,
       (select id from public.profiles where matricule = 'BN-10005'),
       now() - interval '45 minutes'
  from public.checklist_oms_items i
 where i.moment in ('sign_in', 'time_out')
 group by i.moment;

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
--
-- Resetting quantite_restante alone was not enough either: the fixture itself
-- had drifted (2 compresses and 10 drapes declared, events appended by earlier
-- runs), and nothing here rebuilt it. It is now rebuilt from scratch — one line,
-- 15 compresses declared at the start, then five more opened one by one during
-- the operation, as the panseur would have added them: 20 opened, no final
-- count yet (on the table + in the packet must come to 20).
delete from public.intervention_consommations
 where intervention_id = 'cccccccc-0000-0000-0000-000000000004';
delete from public.intervention_consommables
 where intervention_id = 'cccccccc-0000-0000-0000-000000000004';

insert into public.intervention_consommables
  (intervention_id, consommable_id, quantite_initiale, quantite_restante)
select 'cccccccc-0000-0000-0000-000000000004', id, 15, null
  from public.consommables where code = 'CMP-10';

insert into public.intervention_consommations
  (intervention_id, consommable_id, quantite, enregistre_par, enregistre_at, client_event_id)
select 'cccccccc-0000-0000-0000-000000000004', c.id, 1,
       (select id from public.profiles where matricule = 'BN-10005'),
       now() - make_interval(mins => 6 * n), gen_random_uuid()
  from public.consommables c, generate_series(1, 5) n
 where c.code = 'CMP-10';

-- Every room clean and free: case 4's closure is what puts Salle 05 into
-- cleaning during the demonstration.
update public.salles set statut = 'libre' where statut = 'nettoyage';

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

-- Sterile trays expire in real time, so a few days between rehearsals turned
-- most of the inventory « périmé » on the dashboard. Every sterile tray is
-- brought back into date, except one kept expired on purpose: the CSSD tile
-- exists to surface exactly that, and one is enough to show it.
update public.boites
   set date_sterilisation = now() - interval '3 days',
       date_expiration = now() + interval '27 days'
 where statut = 'sterile' and code like 'TRAY-%' and code <> 'TRAY-1602-GEN';
update public.boites
   set date_sterilisation = now() - interval '40 days',
       date_expiration = now() - interval '10 days'
 where code = 'TRAY-1602-GEN';

update public.boites
   set statut = 'a_steriliser', date_sterilisation = null, date_expiration = null
 where code = 'TRAY-1104-ORT';

-- 5. Exactly one non-conforming cycle, so the recall page tells one clear story.
-- Cycles a test or a try on the site closed with a failed check are put back to
-- conforming too: one from 24/11 (0 patients exposed) came first on the recall page.
update public.cycles_autoclave
   set test_biologique = true, validation_physico_chimique = true
 where statut = 'termine' and (test_biologique is false or validation_physico_chimique is false);
update public.cycles_autoclave
   set statut = 'termine', test_biologique = true, commentaire = null
 where statut = 'echec';

update public.cycles_autoclave c
   set statut = 'echec', test_biologique = false,
       commentaire = 'Indicateur biologique non conforme après incubation.'
  from (
    -- Among the last 300 cycles, however old: the seeded history ends in
    -- September, and a "last 60 days" window found nothing from November on.
    -- Counting the exposed patients of every cycle ever times out.
    select c2.id
      from (select id, debut from public.cycles_autoclave order by debut desc limit 300) c2
     where (select count(*) from public.patients_exposes_au_cycle(c2.id)) between 3 and 10
     order by c2.debut desc
     limit 1
  ) pick
 where c.id = pick.id;

-- 6. Stocks and equipment (2.0): levels a demo can show, one item under its threshold.
update public.consommables c
   set stock = v.stock, seuil_alerte = v.seuil, prix_unitaire = v.prix
  from (values ('CMP-10', 400, 100, 0.150), ('CMP-40', 120, 40, 0.900), ('CHP-STD', 60, 20, 2.500),
               ('CHP-FEN', 15, 20, 3.200), ('AIG-SUT', 300, 80, 1.100), ('LAM-11', 150, 50, 0.350),
               ('LAM-15', 150, 50, 0.350), ('LAM-23', 90, 30, 0.400)) v(code, stock, seuil, prix)
 where c.code = v.code;
insert into public.materiels (code, libelle, categorie, numero_serie) values
  ('END-GAS-01', 'Gastroscope', 'endoscope', 'GIF-H190-2210'),
  ('END-COL-01', 'Coloscope', 'endoscope', 'CF-H190-1187'),
  ('COE-COL-01', 'Colonne de cœlioscopie', 'coelioscopie', 'IMG-S1-0042'),
  ('COE-OPT-01', 'Optique 30° 10 mm', 'coelioscopie', 'OPT-30-0519'),
  ('ELC-01', 'Bistouri électrique', 'electrochirurgie', 'ESU-300-0311'),
  ('ASP-01', 'Aspiration chirurgicale', 'aspiration', 'ASP-80-0077')
on conflict (code) do update set statut = 'disponible', motif_hors_service = null;

-- 7. Organisation and steering (2.1 to 2.2), so each new screen has something to show.
--
-- 2.5.0 first used dddddddd-… then eeeeeeee-… here, ids that the bypass, intraop and
-- recall suites insert, which then failed on a duplicate key: remove those demo rows.
-- 0d0d0d0d- is used by nothing else (grep before reusing a prefix).
delete from public.interventions
 where id in ('eeeeeeee-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000002',
              'eeeeeeee-0000-0000-0000-000000000003',
              'dddddddd-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000002',
              'dddddddd-0000-0000-0000-000000000003') and is_synthetic and statut = 'planifiee';

-- Tomorrow: three cases on procedures that have tray needs, so « Préparation de
-- demain » (agent's dashboard) and the 18:00 alert are not empty.
insert into public.interventions (id, patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id, panseur_id,
                                  date_prevue, statut, is_synthetic)
select v.id::uuid,
       (select id from public.patients order by mrn offset v.n limit 1),
       (select id from public.actes where code = v.acte),
       (select id from public.salles order by code offset v.n limit 1),
       (select id from public.profiles where matricule = v.chir),
       (select id from public.profiles where matricule = 'BN-10004'),
       (select id from public.profiles where matricule = 'BN-10005'),
       (now() at time zone 'Africa/Tunis')::date + 1 + v.heure, 'planifiee', true
  from (values ('0d0d0d0d-0000-0000-0000-000000000001', 0, 'VIS-CHO', 'BN-10003', time '08:30'),
               ('0d0d0d0d-0000-0000-0000-000000000002', 1, 'ORT-PTH', 'BN-10007', time '09:00'),
               ('0d0d0d0d-0000-0000-0000-000000000003', 2, 'GYN-HYS', 'BN-10008', time '11:00')) v(id, n, acte, chir, heure)
on conflict (id) do update
   set date_prevue = excluded.date_prevue, statut = 'planifiee', heure_debut = null, heure_fin = null,
       motif_retard = null, retard_commentaire = null;

-- Duty for the next seven days: a day nurse, a night nurse and a surgeon on call.
delete from public.gardes where jour >= (now() at time zone 'Africa/Tunis')::date;
insert into public.gardes (jour, profile_id, type, created_by)
select (now() at time zone 'Africa/Tunis')::date + d, p.id, g.type, (select id from public.profiles where matricule = 'BN-10002')
  from generate_series(0, 6) d
 cross join (values ('jour', array['BN-10004', 'BN-10010', 'BN-10005', 'BN-10011', 'BN-10012']),
                    ('nuit', array['BN-10011', 'BN-10012', 'BN-10010', 'BN-10005', 'BN-10004']),
                    ('astreinte', array['BN-10007', 'BN-10008', 'BN-10009', 'BN-10003'])) g(type, rota)
  join public.profiles p on p.matricule = g.rota[1 + d % array_length(g.rota, 1)]
 where not exists (select 1 from public.absences_personnel a where a.profile_id = p.id and a.jour = (now() at time zone 'Africa/Tunis')::date + d)
on conflict do nothing;

-- One tray reserved for today's first case, so its page shows the reservation card in use.
delete from public.reservations_boite where intervention_id::text like 'cccccccc-%' or intervention_id::text like '0d0d0d0d-%';
insert into public.reservations_boite (intervention_id, boite_id, reserve_par)
select 'cccccccc-0000-0000-0000-000000000001', b.id, (select id from public.profiles where matricule = 'BN-10004')
  from public.boites b
 where b.statut = 'sterile' and b.date_expiration > now()
 order by b.code limit 1;

-- Delay causes on the synthetic history (late starts only), so the Pilote's delay
-- statistics have causes to group. Only rows the seed generated, never a real case.
update public.interventions
   set motif_retard = (array['materiel_indisponible', 'preparation_tardive', 'salle_non_prete', 'equipe_incomplete',
                             'patient_non_pret', 'urgence', 'consommable_manquant'])[1 + abs(hashtext(id::text)) % 7]
 where is_synthetic and motif_retard is null
   and heure_debut > date_prevue + interval '15 minutes'
   and id::text not like 'cccccccc-%' and id::text not like '0d0d0d0d-%';

select 'trays sterile'   as item, count(*)::text from public.boites where statut = 'sterile'
union all select 'trays awaiting', count(*)::text from public.boites where statut = 'a_steriliser'
union all select 'cases today',    count(*)::text from public.interventions
    where (date_prevue at time zone 'Africa/Tunis')::date = (now() at time zone 'Africa/Tunis')::date
union all select 'case 4 opened / added during the case',
    (select sum(quantite_initiale)::text from public.intervention_consommables
      where intervention_id = 'cccccccc-0000-0000-0000-000000000004') || ' / ' ||
    (select sum(quantite)::text from public.intervention_consommations
      where intervention_id = 'cccccccc-0000-0000-0000-000000000004')
union all select 'case 4 WHO moments done', count(*)::text from public.checklist_oms
    where intervention_id = 'cccccccc-0000-0000-0000-000000000004' and complete
union all select 'open alerts',    count(*)::text from public.alertes where acquittee_at is null
union all select 'cases tomorrow', count(*)::text from public.interventions
    where (date_prevue at time zone 'Africa/Tunis')::date = (now() at time zone 'Africa/Tunis')::date + 1
union all select 'duty shifts, 7 days', count(*)::text from public.gardes where jour between (now() at time zone 'Africa/Tunis')::date and (now() at time zone 'Africa/Tunis')::date + 6
union all select 'failed cycle exposes', coalesce((select cas_exposes::text from public.cycles_non_conformes() limit 1), '0');
