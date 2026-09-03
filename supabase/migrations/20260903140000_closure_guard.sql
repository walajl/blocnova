-- ============================================================================
-- BlocNova — the closure gate becomes structural
--
-- close_intervention() checked the count before closing, and its header claimed
-- the gate could not be bypassed "by any route". That was not true. The RLS
-- policy interventions_update_team lets any chirurgien, instrumentiste or
-- panseur update an intervention row, with no restriction on which column or
-- which status transition — so a direct
--
--     PATCH /rest/v1/interventions?id=eq.<id>   {"statut": "terminee"}
--
-- closed a case whose consumables did not reconcile, without the function ever
-- running. The person best placed to do it is the clinician on the case, who
-- holds a valid token and passes every care-team check.
--
-- The checks now live in verifier_cloture(), called from two places: the RPC,
-- which keeps giving a precise error to the person clicking the button, and a
-- BEFORE UPDATE trigger, which enforces the same invariant no matter how the
-- write arrives. A guard that depends on callers choosing the guarded entry
-- point is a convention; this one is a property of the table.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- The preconditions for closing, in one place.
--
-- SECURITY DEFINER because the trigger must see every consumable line and the
-- closing checklist regardless of the caller's own visibility: a check that can
-- be weakened by restricting what the attacker can read is not a check.
-- ----------------------------------------------------------------------------
create or replace function public.verifier_cloture(p_intervention_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_missing integer;
  v_row     record;
begin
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
end;
$fn$;

-- Not granted to authenticated: this is an internal invariant, not an endpoint.
-- Exposing it would let a client probe closure readiness without the role check
-- that close_intervention() performs first.
revoke all on function public.verifier_cloture(uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- The trigger. Fires only on the transition into 'terminee', so ordinary status
-- moves along the path (planifiee → patient_pret → en_cours) pay nothing.
--
-- Historical rows arrive already terminee by INSERT, which this does not touch:
-- the seed's synthetic cases and any future data import stay unaffected.
-- ----------------------------------------------------------------------------
create or replace function public.guard_cloture_intervention()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  perform public.verifier_cloture(new.id);
  return new;
end;
$fn$;

drop trigger if exists trg_guard_cloture on public.interventions;
create trigger trg_guard_cloture
  before update on public.interventions
  for each row
  when (new.statut = 'terminee' and old.statut is distinct from 'terminee')
  execute function public.guard_cloture_intervention();

-- ----------------------------------------------------------------------------
-- close_intervention() now delegates the checks. It keeps the role check, the
-- row lock and the idempotent early return, all of which belong to the call and
-- not to the invariant.
-- ----------------------------------------------------------------------------
create or replace function public.close_intervention(p_intervention_id uuid)
returns public.interventions
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_intervention public.interventions;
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

  -- Raises with the specific reason, so the panseur is told which consumable
  -- disagrees rather than that closure "failed". The trigger below re-runs these
  -- same checks when the UPDATE fires; that redundancy is the point.
  perform public.verifier_cloture(p_intervention_id);

  update public.interventions
     set statut    = 'terminee',
         heure_fin = coalesce(heure_fin, now())
   where id = p_intervention_id
  returning * into v_intervention;

  return v_intervention;
end;
$fn$;

grant execute on function public.close_intervention(uuid) to authenticated;
