-- ============================================================================
-- BlocNova — intervention closure
--
-- Closure is a safety gate, so it lives in the database rather than the client.
-- A phone can be modified, an API can be called directly, a screen can be
-- skipped; this function cannot be bypassed by any of those routes.
-- ============================================================================

create or replace function public.close_intervention(p_intervention_id uuid)
returns public.interventions
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_intervention public.interventions;
  v_missing      integer;
  v_row          record;
begin
  if not public.has_role('panseur', 'chirurgien', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à clôturer une intervention.'
      using errcode = '42501';
  end if;

  select * into v_intervention
    from public.interventions
   where id = p_intervention_id
   for update;

  if not found then
    raise exception 'Intervention introuvable.' using errcode = 'P0002';
  end if;

  -- Idempotent: a retry from a phone that lost its connection mid-call must not
  -- fail, or staff will assume closure did not happen and attempt to force it.
  if v_intervention.statut = 'terminee' then
    return v_intervention;
  end if;

  if v_intervention.statut = 'annulee' then
    raise exception 'Intervention annulée : clôture impossible.' using errcode = 'P0001';
  end if;

  -- (1) Every consumable must have a final count recorded.
  select count(*) into v_missing
    from public.intervention_consommables ic
   where ic.intervention_id = p_intervention_id
     and ic.quantite_restante is null;

  if v_missing > 0 then
    raise exception 'Comptage incomplet : % consommable(s) sans quantité restante.', v_missing
      using errcode = 'P0001';
  end if;

  -- (2) The two independent measurements must agree.
  --
  -- quantite_utilisee is derived from the declared packet count; the sum below is
  -- what was actually logged during the operation. A divergence means something
  -- was used but never logged, or logged but never counted — which is exactly the
  -- condition that precedes a retained foreign body. Closure stops here.
  for v_row in
    select c.libelle,
           ic.quantite_utilisee as declare_utilise,
           coalesce((
             select sum(icons.quantite)
               from public.intervention_consommations icons
              where icons.intervention_id = ic.intervention_id
                and icons.consommable_id  = ic.consommable_id
           ), 0) as journalise
      from public.intervention_consommables ic
      join public.consommables c on c.id = ic.consommable_id
     where ic.intervention_id = p_intervention_id
  loop
    if v_row.declare_utilise is distinct from v_row.journalise then
      raise exception
        'Écart de comptage sur % : % déclaré(s) utilisé(s), % journalisé(s). Recomptage requis.',
        v_row.libelle, v_row.declare_utilise, v_row.journalise
        using errcode = 'P0001';
    end if;
  end loop;

  -- (3) The closing safety checklist must exist.
  if not exists (
    select 1 from public.checklists_securite
     where intervention_id = p_intervention_id
       and phase = 'apres_intervention'
  ) then
    raise exception 'Checklist de fin d''intervention manquante.' using errcode = 'P0001';
  end if;

  update public.interventions
     set statut    = 'terminee',
         heure_fin = coalesce(heure_fin, now())
   where id = p_intervention_id
  returning * into v_intervention;

  return v_intervention;
end;
$fn$;

grant execute on function public.close_intervention(uuid) to authenticated;
