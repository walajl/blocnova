-- ============================================================================
-- BlocNova — sanitary recall and realtime
-- ============================================================================

/**
 * Every patient exposed to the trays processed in a given autoclave cycle.
 *
 * Biological indicators need incubation, so a cycle can be declared failed hours
 * after its trays have already been used. This is the query that answers "who
 * was exposed?" — the capability commercial CSSD suites are bought for, which
 * here costs one join path because the schema already records the chain
 * cycle -> boite -> intervention -> patient.
 *
 * Deliberately SECURITY INVOKER: the caller's RLS applies, so an
 * agent_sterilisation invoking it receives nothing. A recall is a clinical
 * matter, and the function must not become a way around the patient boundary.
 */
create or replace function public.patients_exposes_au_cycle(p_cycle_id uuid)
returns table (
  patient_id      uuid,
  mrn             text,
  nom             text,
  prenom          text,
  intervention_id uuid,
  date_intervention timestamptz,
  boite_code      text
)
language sql
stable
set search_path = ''
as $fn$
  select distinct
    p.id, p.mrn, p.nom, p.prenom,
    i.id, i.date_prevue, b.code
  from public.cycle_boites cb
  join public.boites b               on b.id  = cb.boite_id
  join public.intervention_boites ib on ib.boite_id = b.id
  join public.interventions i        on i.id  = ib.intervention_id
  join public.patients p             on p.id  = i.patient_id
  join public.cycles_autoclave cy    on cy.id = cb.cycle_id
  where cb.cycle_id = p_cycle_id
    -- Only interventions that used the tray after this cycle processed it.
    -- Conservative: a later reprocessing of the same tray may widen the set,
    -- which is the correct direction to err for a recall.
    and ib.scanne_at >= cy.debut
  order by i.date_prevue desc;
$fn$;

grant execute on function public.patients_exposes_au_cycle(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Realtime: tables the app subscribes to for live updates.
-- alertes drives the surgeon's red overlay; the rest keep the supervision grid
-- current without polling, which matters on a congested hospital WiFi.
-- ----------------------------------------------------------------------------
do $mig$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['alertes', 'interventions', 'salles', 'boites', 'intervention_consommations']
    loop
      if not exists (
        select 1 from pg_publication_tables
         where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$mig$;
