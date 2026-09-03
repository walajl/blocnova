-- ============================================================================
-- BlocNova — live clinical telemetry
--
-- One round trip for the whole board. Six separate queries from a screen that
-- refreshes constantly would be six times the latency on hospital wifi, and
-- they could disagree with each other mid-render.
-- ============================================================================

create or replace function public.tableau_de_bord()
returns table (
  interventions_jour     integer,
  interventions_en_cours integer,
  interventions_terminees integer,
  interventions_annulees integer,
  salles_occupees        integer,
  salles_total           integer,
  cycles_en_cours        integer,
  boites_steriles        integer,
  boites_perimees        integer,
  alertes_ouvertes       integer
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
  )
  select
    (select count(*) from jour)::integer,
    (select count(*) from jour where statut = 'en_cours')::integer,
    (select count(*) from jour where statut = 'terminee')::integer,
    (select count(*) from jour where statut = 'annulee')::integer,
    -- Occupancy is derived from cases actually running, not from a stored
    -- flag that drifts out of step with them.
    (select count(distinct salle_id) from jour where statut = 'en_cours' and salle_id is not null)::integer,
    (select count(*) from public.salles)::integer,
    (select count(*) from public.cycles_autoclave where statut = 'en_cours')::integer,
    (select count(*) from public.boites
      where statut = 'sterile' and (date_expiration is null or date_expiration > now()))::integer,
    -- Expired trays are counted separately: they are still labelled sterile in
    -- the column but are not usable, and that gap is what staff need to see.
    (select count(*) from public.boites
      where statut = 'sterile' and date_expiration is not null and date_expiration <= now())::integer,
    (select count(*) from public.alertes where acquittee_at is null)::integer;
$fn$;

/** Autoclave cycles that failed a release check, newest first. */
create or replace function public.cycles_non_conformes()
returns table (
  cycle_id      uuid,
  autoclave     text,
  debut         timestamptz,
  physico       boolean,
  biologique    boolean,
  boites        integer,
  cas_exposes   integer
)
language sql
stable
security invoker
set search_path = ''
as $fn$
  select
    c.id, a.code, c.debut,
    c.validation_physico_chimique, c.test_biologique,
    (select count(*)::integer from public.cycle_boites cb where cb.cycle_id = c.id),
    (select count(*)::integer from public.patients_exposes_au_cycle(c.id))
  from public.cycles_autoclave c
  join public.autoclaves a on a.id = c.autoclave_id
  where c.statut = 'echec'
     or c.validation_physico_chimique is false
     or c.test_biologique is false
  order by c.debut desc
  limit 20;
$fn$;

grant execute on function public.tableau_de_bord() to authenticated;
grant execute on function public.cycles_non_conformes() to authenticated;
