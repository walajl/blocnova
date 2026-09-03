-- ============================================================================
-- BlocNova — two writes that had no business being client-reachable
--
-- Found by scripts/verify/bypass.sql, which attacks each invariant from the
-- position of a clinician holding a valid token rather than from the UI.
--
-- Both holes share a shape: an RLS policy grants a row, and the row contains a
-- column that decides something the policy never meant to delegate. RLS is
-- row-granular and cannot see the previous value, so "which columns may change,
-- and into what" is not expressible as a policy. It needs a trigger.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Privilege escalation through profiles_update_self
--
-- The policy is `USING (id = auth.uid()) WITH CHECK (id = auth.uid())` so that
-- staff can correct their own name. It also permitted:
--
--     PATCH /rest/v1/profiles?id=eq.<self>   {"role": "chef_service"}
--
-- auth_role() resolves the role from this table whenever the access-token hook
-- is not enabled — the documented default here — so the promotion took effect
-- on the caller's very next query, and every policy in the database keys off
-- that function. Any of the six roles could become an administrator.
--
-- Identity stays administrator-assigned; only the cosmetic fields are the
-- user's own. Left self-editable: nom, prenom.
-- ----------------------------------------------------------------------------
create or replace function public.guard_profile_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  -- An administrator changing someone's role is the legitimate path, and is
  -- already gated by profiles_admin_write.
  if public.is_admin() then
    return new;
  end if;

  if new.role       is distinct from old.role
  or new.matricule  is distinct from old.matricule
  or new.service_id is distinct from old.service_id
  or new.actif      is distinct from old.actif
  or new.id         is distinct from old.id then
    raise exception 'Rôle, matricule, service et activation sont attribués par l''administration.'
      using errcode = '42501';
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_guard_profile_identity on public.profiles;
create trigger trg_guard_profile_identity
  before update on public.profiles
  for each row
  execute function public.guard_profile_identity();

-- ----------------------------------------------------------------------------
-- 2. Signature forgery through comptes_rendus_write
--
-- The policy grants chirurgien, surveillant and chef_service full write on the
-- table, which includes valide_par — the field that makes the operative report
-- a signed legal document. A surgeon could therefore attribute a signature to a
-- colleague who never gave it, or sign a case that was never closed, without
-- valider_compte_rendu() running.
--
-- Rather than trying to force callers through the function, the invariant it
-- establishes is enforced on the table: a signature names the person placing it,
-- and only a closed intervention can carry one. Any route now yields a
-- defensible signature or an error, and valider_compte_rendu() satisfies this
-- by construction.
-- ----------------------------------------------------------------------------
create or replace function public.guard_signature_compte_rendu()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.valide_par is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.valide_par is not distinct from old.valide_par
                      and new.valide_at  is not distinct from old.valide_at then
    return new;  -- untouched signature; the edit is elsewhere in the row
  end if;

  if new.valide_par is distinct from (select auth.uid()) then
    raise exception 'Un compte-rendu ne peut être signé qu''en son propre nom.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.interventions
     where id = new.intervention_id and statut = 'terminee'
  ) then
    raise exception 'Intervention non clôturée : compte-rendu impossible.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_guard_signature on public.comptes_rendus;
create trigger trg_guard_signature
  before insert or update on public.comptes_rendus
  for each row
  execute function public.guard_signature_compte_rendu();
