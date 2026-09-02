-- ============================================================================
-- BlocNova — make the role resolvable without the access-token hook
--
-- auth_role() previously read `user_role` from the JWT and nothing else. That
-- works, but it makes every policy in the database depend on a setting that
-- lives in the hosted dashboard rather than in this repository: enable the hook
-- and the system works, forget it and every query returns zero rows for every
-- user. On a self-hosted stack the setting is a line in a config file, but on a
-- hosted project it cannot be version-controlled at all.
--
-- The function now falls back to reading the role from `profiles`. The JWT claim
-- is still preferred when present, because it costs no query, so enabling the
-- hook remains a worthwhile optimisation — it is simply no longer load-bearing.
-- ============================================================================

create or replace function public.auth_role()
returns public.app_role
language sql
stable
-- SECURITY DEFINER for two reasons: it must read `profiles` regardless of the
-- caller's own policies, and it breaks what would otherwise be infinite
-- recursion — the policies on `profiles` call this function.
security definer
set search_path = ''
as $$
  select coalesce(
    -- Fast path: the signed token already carries the claim.
    nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'user_role', '')::public.app_role,
    -- Fallback: resolve it from the staff record behind the session.
    (
      select p.role
        from public.profiles p
       where p.id = (select auth.uid())
         and p.actif
    )
  );
$$;

comment on function public.auth_role() is
  'Role of the current caller. Prefers the signed JWT claim, falls back to the '
  'profiles table. Returns NULL when there is no session or the account is '
  'deactivated, so access fails closed rather than defaulting to a role.';

-- Unchanged in effect, restated so the grant survives a function replacement.
grant execute on function public.auth_role() to authenticated;
