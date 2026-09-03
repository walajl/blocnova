-- ============================================================================
-- BlocNova — bound the recall to the real exposure window
--
-- The first version returned every case that used the load's trays at any time
-- after the cycle. That is safe in direction but useless in practice: trays are
-- reprocessed constantly, so a single failed cycle resolved to 484 patients,
-- most of whom were exposed to a later, perfectly valid sterilisation.
--
-- A tray's exposure ends the moment it is sterilised again. Bounding each tray
-- by its own next cycle turns a hospital-wide alarm into a list a team can
-- actually act on — which is the difference between a recall and a panic.
-- ============================================================================

create or replace function public.patients_exposes_au_cycle(p_cycle_id uuid)
returns table (
  patient_id        uuid,
  mrn               text,
  nom               text,
  prenom            text,
  intervention_id   uuid,
  date_intervention timestamptz,
  boite_code        text
)
language sql
stable
-- SECURITY INVOKER: the caller's RLS applies, so an agent de stérilisation
-- invoking this receives nothing. A recall is a clinical matter and must not
-- become a way around the patient boundary.
security invoker
set search_path = ''
as $fn$
  with cycle as (
    select debut from public.cycles_autoclave where id = p_cycle_id
  ),
  -- For each tray in this load, when was it next sterilised? Until then it
  -- carried whatever this cycle left on it.
  trays as (
    select
      cb.boite_id,
      (
        select min(c2.debut)
          from public.cycle_boites cb2
          join public.cycles_autoclave c2 on c2.id = cb2.cycle_id
         where cb2.boite_id = cb.boite_id
           and c2.debut > (select debut from cycle)
      ) as reprocessed_at
    from public.cycle_boites cb
    where cb.cycle_id = p_cycle_id
  )
  select distinct
    p.id, p.mrn, p.nom, p.prenom,
    i.id, i.date_prevue, b.code
  from trays t
  join public.boites b               on b.id  = t.boite_id
  join public.intervention_boites ib on ib.boite_id = t.boite_id
  join public.interventions i        on i.id  = ib.intervention_id
  join public.patients p             on p.id  = i.patient_id
  where ib.scanne_at >= (select debut from cycle)
    -- Still in the window when the tray has not been reprocessed since.
    and (t.reprocessed_at is null or ib.scanne_at < t.reprocessed_at)
  order by i.date_prevue desc;
$fn$;

grant execute on function public.patients_exposes_au_cycle(uuid) to authenticated;
