-- Code review of 26/11/2026, three holes in the operating-room invariants.

-- 1. The total opened can no longer go down once the case has started.
--
-- quantite_initiale is the running total opened (start quantity + every packet
-- opened during the case, added by cumuler_ouverture). Nothing stopped it being
-- written again: declarer_consommables replayed with the start figure, or a
-- direct PATCH, brought 15 opened back to 10, and a final count of 8 + 2 then
-- balanced and closed the case with five compresses unaccounted for. Going up
-- stays possible (that is cumuler_ouverture); going down after « planifiee » is
-- refused. A wrong rise only blocks closure, which is the safe direction.
create or replace function public.guard_total_ouvert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_statut public.intervention_status;
begin
  -- A decrease through the journal stays allowed: « Annuler » on an opening logs
  -- -1 in intervention_consommations, signed, and cumuler_ouverture (a trigger,
  -- hence depth > 1) applies it. Only a direct rewrite of the total is refused.
  if (select auth.uid()) is null or new.quantite_initiale >= old.quantite_initiale
     or pg_trigger_depth() > 1 then
    return new;
  end if;
  select statut into v_statut from public.interventions where id = new.intervention_id;
  if v_statut is distinct from 'planifiee' then
    raise exception 'Le total ouvert ne peut pas diminuer une fois l''intervention commencée (% → %).',
      old.quantite_initiale, new.quantite_initiale
      using errcode = '42501';
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_guard_total_ouvert on public.intervention_consommables;
create trigger trg_guard_total_ouvert
  before update of quantite_initiale on public.intervention_consommables
  for each row
  execute function public.guard_total_ouvert();

-- 2. A count or journal write can no longer slip in while the case is being closed.
--
-- The guard read the case's status without a lock: a write racing
-- close_intervention saw « en_cours », and both committed. FOR SHARE waits for the
-- closing transaction's FOR UPDATE, then sees « terminee » and refuses.
create or replace function public.guard_dossier_clos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_id     uuid;
  v_statut public.intervention_status;
begin
  -- The API surface only: the seed writes to closed cases outside a session.
  if (select auth.uid()) is null then
    return coalesce(new, old);
  end if;

  v_id := coalesce(new.intervention_id, old.intervention_id);
  select statut into v_statut from public.interventions where id = v_id for share;

  -- Cascade from a deleted parent: nothing to protect.
  if v_statut is null then
    return coalesce(new, old);
  end if;

  -- « terminee » only: a cancelled case must still record what was opened
  -- (see 20260909100000_dossier_clos_immuable.sql).
  if v_statut = 'terminee' then
    raise exception
      'Le dossier est clôturé : son comptage ne peut plus être modifié.'
      using errcode = '42501';
  end if;

  return coalesce(new, old);
end;
$fn$;

-- 3. Alerts: no deleting someone else's call, no acknowledging in someone else's name.
--
-- alertes_write was FOR ALL, so any care-team member could DELETE a named
-- « patient prêt » call before its recipient saw it. Alerts are created by
-- functions and triggers and acknowledged through alertes_acquittement: the
-- clinician policy only needs INSERT. Deleting is left to the owner (demo reset).
drop policy if exists alertes_write on public.alertes;
drop policy if exists alertes_insert on public.alertes;
create policy alertes_insert on public.alertes
  for insert
  with check (public.is_care_team() and public.auth_role() <> 'resident');
revoke delete, truncate on public.alertes from anon, authenticated;

-- The acknowledger is whoever is signed in, whatever the request says.
create or replace function public.alertes_acquitteur()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if (select auth.uid()) is not null and new.acquittee_at is not null and old.acquittee_at is null then
    new.acquittee_par := (select auth.uid());
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_alertes_acquitteur on public.alertes;
create trigger trg_alertes_acquitteur
  before update on public.alertes
  for each row
  execute function public.alertes_acquitteur();
