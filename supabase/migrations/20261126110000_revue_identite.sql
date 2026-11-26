-- Code review of 26/11/2026, identity: a surveillante could make herself administrateur.

-- 1. Profiles are created and deleted by the account function (service role) or an
-- administrateur, never by a direct write from the chef/surveillante policy.
--
-- profiles_admin_write was FOR ALL for is_admin() (chef de service, surveillante),
-- and guard_profile_identity only runs on UPDATE: a surveillante could delete her
-- profile and insert it again as administrateur, or delete a chef's profile and
-- lock them out. The app only updates profiles directly (the team, from Personnel).
drop policy if exists profiles_admin_write on public.profiles;
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 2. A management account (chef de service, administrateur) is deactivated or
-- moved only by a chef de service or an administrateur. Before, the role was
-- protected but a surveillante could set actif = false on the chef directly.
create or replace function public.guard_profile_identity()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if new.role is distinct from old.role
     and (old.role in ('chef_service', 'administrateur') or new.role in ('chef_service', 'administrateur'))
     and not public.has_role('chef_service', 'administrateur') then
    raise exception 'Seuls le chef de service et l''administrateur attribuent les rôles de direction.'
      using errcode = '42501';
  end if;

  if old.role in ('chef_service', 'administrateur')
     and not public.has_role('chef_service', 'administrateur')
     and (new.actif      is distinct from old.actif
       or new.matricule  is distinct from old.matricule
       or new.service_id is distinct from old.service_id
       or new.id         is distinct from old.id) then
    raise exception 'Un compte de direction n''est géré que par le chef de service ou l''administrateur.'
      using errcode = '42501';
  end if;

  if new.id = (select auth.uid()) and new.role is distinct from old.role then
    raise exception 'Personne ne change son propre rôle.' using errcode = '42501';
  end if;

  if public.is_admin() or public.has_role('administrateur') then
    return new;
  end if;

  if new.role       is distinct from old.role
  or new.matricule  is distinct from old.matricule
  or new.service_id is distinct from old.service_id
  or new.actif      is distinct from old.actif
  or new.equipe_id  is distinct from old.equipe_id
  or new.id         is distinct from old.id then
    raise exception 'Rôle, matricule, service et activation sont attribués par l''administration.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

-- 3. The WHO safety checklist is written only through its function, which checks the
-- role, signs with the session and alerts the surgeon. The FOR ALL policy let a
-- surgeon insert an « après intervention » row signed by someone else (satisfying
-- the closure check), or anyone rewrite « problème » after the case was closed.
-- The app never writes this table directly.
drop policy if exists checklists_write on public.checklists_securite;
revoke insert, update, delete, truncate on public.checklists_securite from anon, authenticated;
