-- ============================================================================
-- BlocNova — during the intervention
--
-- The panseur adds consumables at speed while the operation runs, so these
-- writes must be cheap, safe to retry, and impossible to lose. They are also
-- the data the closing reconciliation is checked against.
-- ============================================================================

/**
 * Log one consumption event.
 *
 * Append-only by design. A mutable running total would be corrupted by offline
 * replay: two phones each adding compresses would overwrite one another and a
 * compress would silently vanish from the count — the error that ends in a
 * retained object. Appends commute, so replay order cannot matter.
 *
 * p_client_event_id is generated on the handset. When a phone cannot tell
 * whether its write landed it retries with the same value, and the unique
 * constraint absorbs the duplicate. Without it an uncertain retry would
 * double-count, which is the opposite error and equally dangerous.
 */
create or replace function public.enregistrer_consommation(
  p_intervention_id uuid,
  p_consommable_id  uuid,
  p_quantite        integer,
  p_client_event_id uuid
)
returns integer          -- running total for this consumable
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_author uuid;
  v_total  integer;
begin
  if not public.has_role('panseur', 'instrumentiste', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à enregistrer une consommation.' using errcode = '42501';
  end if;

  v_author := (select auth.uid());
  if v_author is null then
    raise exception 'Session requise.' using errcode = '42501';
  end if;

  if p_quantite = 0 then
    raise exception 'Quantité nulle.' using errcode = 'P0001';
  end if;

  insert into public.intervention_consommations
    (intervention_id, consommable_id, quantite, enregistre_par, client_event_id)
  values (p_intervention_id, p_consommable_id, p_quantite, v_author, p_client_event_id)
  on conflict (client_event_id) do nothing;

  select coalesce(sum(quantite), 0) into v_total
    from public.intervention_consommations
   where intervention_id = p_intervention_id
     and consommable_id = p_consommable_id;

  return v_total;
end;
$fn$;

/**
 * Record the final remaining counts.
 *
 * Separate from closure so the panseur can count, correct, and count again
 * before anyone attempts to close. close_intervention() is what actually
 * validates the arithmetic.
 */
create or replace function public.enregistrer_comptage_final(
  p_intervention_id uuid,
  p_lignes          jsonb   -- [{"consommable_id": uuid, "quantite_restante": int}, ...]
)
returns setof public.intervention_consommables
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not public.has_role('panseur', 'instrumentiste', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à enregistrer le comptage final.' using errcode = '42501';
  end if;

  return query
  update public.intervention_consommables ic
     set quantite_restante = (l->>'quantite_restante')::integer
    from jsonb_array_elements(p_lignes) l
   where ic.intervention_id = p_intervention_id
     and ic.consommable_id = (l->>'consommable_id')::uuid
  returning ic.*;
end;
$fn$;

grant execute on function public.enregistrer_consommation(uuid, uuid, integer, uuid) to authenticated;
grant execute on function public.enregistrer_comptage_final(uuid, jsonb) to authenticated;
