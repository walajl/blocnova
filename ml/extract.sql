-- Training set for the operative-duration model.
--
-- Only completed cases with both a start and an end, which is what
-- duree_reelle_min is generated from. Cancelled cases carry no duration and
-- must not be learned from as if they were zero-length operations.
copy (
  select
    i.id,
    a.code                as acte_code,
    a.duree_estimee_min   as baseline_min,      -- the human estimate, our benchmark
    i.chirurgien_id::text as surgeon_id,
    coalesce(i.score_asa, 2) as score_asa,
    case when i.urgence then 1 else 0 end as urgence,
    i.duree_reelle_min    as duration_min,
    i.date_prevue
  from public.interventions i
  join public.actes a on a.id = i.acte_id
  where i.statut = 'terminee'
    and i.duree_reelle_min is not null
    and i.duree_reelle_min between 10 and 600   -- drop impossible records
    and i.chirurgien_id is not null
  order by i.date_prevue
) to stdout with (format csv, header true);
