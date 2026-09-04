-- ============================================================================
-- BlocNova — the counters the manual asks for, in the words it asks for them
--
-- Section 8 of the manuel d'utilisation lists what the global board must show.
-- Three lines of it were not on screen:
--
--   « boîtes en cours de stérilisation »  — the board showed running *cycles*,
--     which is a different number: one cycle carries several trays, and a tray
--     can be waiting between cycles.
--   « boîtes utilisées »                  — absent entirely.
--   « Alertes : problème signalé ; alerte chirurgien ; acte annulé »
--                                         — one combined count of open alerts,
--     where the manual asks for the three signals separately.
--
-- The three alert figures come from the safety checklist rather than from the
-- alertes table, because that is where the manual's three signals are actually
-- recorded: alertes holds what was escalated to a person, the checklist holds
-- what the panseur reported. Counting escalations would silently under-report a
-- problem that was noted but not escalated.
--
-- tableau_de_bord() gains columns, so it has to be dropped rather than replaced:
-- PostgreSQL will not change a function's return type in place.
-- ============================================================================

drop function if exists public.tableau_de_bord();

create function public.tableau_de_bord()
returns table (
  interventions_jour      integer,
  interventions_en_cours  integer,
  interventions_terminees integer,
  interventions_annulees  integer,
  salles_occupees         integer,
  salles_total            integer,
  cycles_en_cours         integer,
  boites_steriles         integer,
  boites_perimees         integer,
  boites_en_sterilisation integer,
  boites_utilisees        integer,
  alertes_ouvertes        integer,
  signal_probleme         integer,
  signal_alerte_chirurgien integer,
  signal_acte_annule      integer
)
language sql
stable
-- Runs as the caller, so each role sees only the figures its policies permit.
-- An agent de stérilisation gets tray and cycle counts with zeros for the
-- clinical columns rather than a privileged view of the theatre.
security invoker
set search_path = ''
as $fn$
  with jour as (
    select * from public.interventions
     where date_prevue >= date_trunc('day', now())
       and date_prevue <  date_trunc('day', now()) + interval '1 day'
  ),
  -- Only today's checklists: the board is a live picture of the day, and a
  -- running total since the system was installed would never come back down.
  signaux as (
    select k.probleme, k.alerte_chirurgien, k.acte_annule
      from public.checklists_securite k
      join jour i on i.id = k.intervention_id
  )
  select
    (select count(*) from jour)::integer,
    (select count(*) from jour where statut = 'en_cours')::integer,
    (select count(*) from jour where statut = 'terminee')::integer,
    (select count(*) from jour where statut = 'annulee')::integer,
    (select count(distinct salle_id) from jour where statut = 'en_cours' and salle_id is not null)::integer,
    (select count(*) from public.salles)::integer,
    (select count(*) from public.cycles_autoclave where statut = 'en_cours')::integer,
    (select count(*) from public.boites
      where statut = 'sterile'
        and (date_expiration is null or date_expiration > now()))::integer,
    (select count(*) from public.boites
      where statut = 'sterile' and date_expiration is not null and date_expiration <= now())::integer,
    (select count(*) from public.boites where statut = 'en_cours_sterilisation')::integer,
    (select count(*) from public.boites where statut = 'en_utilisation')::integer,
    (select count(*) from public.alertes where acquittee_at is null)::integer,
    (select count(*) filter (where probleme) from signaux)::integer,
    (select count(*) filter (where alerte_chirurgien) from signaux)::integer,
    (select count(*) filter (where acte_annule) from signaux)::integer;
$fn$;

grant execute on function public.tableau_de_bord() to authenticated;
