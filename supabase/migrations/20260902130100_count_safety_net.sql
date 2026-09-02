-- ============================================================================
-- BlocNova — filet de sécurité comptage
--
-- Compares a case's consumable usage against what that procedure normally
-- takes, and asks for a recount when it looks unusual. Decision support only:
-- it never blocks closure and never overrides the physical count. The
-- deterministic check in close_intervention() is the control; this is the
-- second, statistical opinion that catches a total which is internally
-- consistent but still abnormal for the procedure.
--
-- Precedent: adjunct counting technology is mandated in several US states to
-- reduce retained-foreign-body never-events.
-- ============================================================================

/**
 * Normal consumable usage per procedure.
 *
 * A plain view rather than a materialized one, deliberately. A materialized
 * view would need a refresh job that will eventually be forgotten, leaving the
 * safety net quietly reasoning from stale history. The aggregate is cheap at
 * hospital volumes, and always-correct beats slightly-faster here.
 *
 * Robust statistics — median and interquartile range — rather than mean and
 * standard deviation, because a single 40-compress case would drag a mean
 * upward and blind the check for everyone after it.
 */
create or replace view public.consommation_baseline
with (security_invoker = true) as
select
  i.acte_id,
  ic.consommable_id,
  count(*)::integer                                                          as observations,
  percentile_cont(0.5)  within group (order by ic.quantite_utilisee)         as mediane,
  percentile_cont(0.25) within group (order by ic.quantite_utilisee)         as q1,
  percentile_cont(0.75) within group (order by ic.quantite_utilisee)         as q3
from public.intervention_consommables ic
join public.interventions i on i.id = ic.intervention_id
where ic.quantite_utilisee is not null
  and i.statut = 'terminee'
group by i.acte_id, ic.consommable_id
-- Below five past cases the spread is noise. The system says nothing rather
-- than inventing an opinion it cannot support — a false alarm on a first-ever
-- procedure would teach staff to dismiss the warning.
having count(*) >= 5;

/**
 * Assess one intervention's counts against the baseline.
 *
 * Returns the numbers, not just a verdict, so the interface can explain itself:
 * "18 used, typical is 10 for this procedure". A flag with no reasoning is not
 * something a clinician can act on, and would not survive a jury asking why.
 */
create or replace function public.evaluer_comptage(p_intervention_id uuid)
returns table (
  consommable_id uuid,
  libelle        text,
  utilise        integer,
  mediane        numeric,
  borne_haute    numeric,
  observations   integer,
  anormal        boolean
)
language sql
stable
security invoker
set search_path = ''
as $fn$
  select
    ic.consommable_id,
    c.libelle,
    ic.quantite_utilisee,
    b.mediane,
    -- Tukey's upper fence. A standard, explainable outlier rule rather than a
    -- tuned threshold nobody can justify afterwards.
    (b.q3 + 1.5 * (b.q3 - b.q1)) as borne_haute,
    b.observations,
    (b.mediane is not null
      and ic.quantite_utilisee > (b.q3 + 1.5 * (b.q3 - b.q1))) as anormal
  from public.intervention_consommables ic
  join public.consommables c on c.id = ic.consommable_id
  join public.interventions i on i.id = ic.intervention_id
  left join public.consommation_baseline b
    on b.acte_id = i.acte_id and b.consommable_id = ic.consommable_id
  where ic.intervention_id = p_intervention_id
    and ic.quantite_utilisee is not null
  order by anormal desc nulls last, c.libelle;
$fn$;

/**
 * Record what the system suggested and what the human decided.
 *
 * Two jobs: the accountability trail expected of clinical decision support,
 * and the evaluation dataset for the mémoire — acceptance rate per module
 * becomes a measured result rather than a claim.
 */
create or replace function public.journaliser_suggestion(
  p_intervention_id uuid,
  p_module          text,
  p_input           jsonb,
  p_output          jsonb,
  p_accepted        boolean default null
)
returns public.ai_suggestions
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_row public.ai_suggestions;
begin
  if not public.is_care_team() then
    raise exception 'Rôle non autorisé.' using errcode = '42501';
  end if;

  insert into public.ai_suggestions
    (module, intervention_id, model_name, model_version, input_summary, output, accepted, accepted_by)
  values (
    p_module, p_intervention_id,
    'tukey_fence', '1.0',
    p_input, p_output, p_accepted,
    case when p_accepted is null then null else (select auth.uid()) end
  )
  returning * into v_row;

  return v_row;
end;
$fn$;

grant select on public.consommation_baseline to authenticated;
grant execute on function public.evaluer_comptage(uuid) to authenticated;
grant execute on function public.journaliser_suggestion(uuid, text, jsonb, jsonb, boolean) to authenticated;
