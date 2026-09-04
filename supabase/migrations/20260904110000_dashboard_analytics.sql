-- ============================================================================
-- BlocNova — the measured results, on the screen that claims them
--
-- The board showed nine counters and nothing else. Counters answer "what is
-- happening right now", which a surveillant needs, but the chef de service and
-- anyone evaluating the project are asking a different question: is the block
-- running well, and does the duration model actually work.
--
-- Those numbers already existed in the data and were only ever quoted in the
-- report. A claim a jury can read on the screen it describes is worth more than
-- the same claim in a document, so the board now computes them.
--
-- security invoker like the rest of the board: the figures a role may see are
-- decided by that role's policies, not by this function.
-- ============================================================================

create or replace function public.statistiques_bloc(p_jours integer default 14)
returns table (
  activite            jsonb,
  prediction_ecart_min numeric,
  prediction_n        integer,
  duree_mediane_min   numeric,
  taux_occupation     numeric
)
language sql
stable
security invoker
set search_path = ''
as $fn$
  with bornes as (
    select (current_date - (greatest(p_jours, 1) - 1))::date as depuis
  ),
  -- Every day in the window, including the ones with no operating at all. A
  -- series that silently omits empty days draws a flat line over a closed
  -- weekend and reads as steady activity.
  jours as (
    select generate_series((select depuis from bornes), current_date, interval '1 day')::date as jour
  ),
  compte as (
    select i.date_prevue::date as jour,
           count(*)::integer as cas,
           count(*) filter (where i.statut = 'terminee')::integer as terminees
      from public.interventions i
     where i.date_prevue::date >= (select depuis from bornes)
       and i.date_prevue::date <= current_date
     group by 1
  ),
  -- The model's error, measured against what actually happened rather than
  -- against a held-out split, because the figure a clinician should be shown is
  -- how wrong it has been on this block's real cases.
  ecart as (
    select percentile_cont(0.5) within group (
             order by abs(
               extract(epoch from (i.heure_fin - i.heure_debut)) / 60 - i.duree_prevue_min
             )
           ) as erreur,
           count(*)::integer as n,
           percentile_cont(0.5) within group (
             order by extract(epoch from (i.heure_fin - i.heure_debut)) / 60
           ) as duree
      from public.interventions i
     where i.statut = 'terminee'
       and i.heure_debut is not null
       and i.heure_fin is not null
       and i.duree_prevue_min is not null
  )
  select
    (select coalesce(jsonb_agg(jsonb_build_object(
              'jour', j.jour,
              'cas', coalesce(c.cas, 0),
              'terminees', coalesce(c.terminees, 0)
            ) order by j.jour), '[]'::jsonb)
       from jours j left join compte c on c.jour = j.jour),
    round((select erreur from ecart)::numeric, 0),
    (select n from ecart),
    round((select duree from ecart)::numeric, 0),
    -- Rooms carrying at least one case today, over the rooms that exist.
    (select case when count(*) = 0 then 0
                 else round(
                   (select count(distinct i.salle_id)::numeric
                      from public.interventions i
                     where i.date_prevue::date = current_date and i.salle_id is not null)
                   / count(*)::numeric * 100, 0)
            end
       from public.salles);
$fn$;

grant execute on function public.statistiques_bloc(integer) to authenticated;
