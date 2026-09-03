-- ============================================================================
-- BlocNova — the role gate failed open for anonymous callers
--
-- Every privileged RPC opens the same way:
--
--     if not public.has_role('agent_sterilisation', ...) then
--       raise exception 'Rôle non autorisé...' using errcode = '42501';
--     end if;
--
-- has_role() was `select public.auth_role() = any(roles)`. For a caller with no
-- session auth_role() returns NULL, so the comparison is NULL — not false. Then
-- `not NULL` is NULL, and PL/pgSQL does not take an IF branch on NULL. The
-- guard did nothing at all, and execution continued into the function body.
--
-- This is the three-valued-logic trap, and it is invisible precisely where it
-- matters. In an RLS USING clause a NULL is treated as false and the row is
-- filtered, which is why every table check passed and why the policy tests kept
-- reporting the boundary as sound. In an IF NOT it fails open.
--
-- Postgres grants EXECUTE on new functions to PUBLIC by default, so `anon`
-- could reach all ten of them with nothing but the publishable key that ships
-- in the JavaScript bundle. Confirmed against the live project: an
-- unauthenticated POST to /rest/v1/rpc/creer_boite created a real tray, with a
-- real QR hash, in the production database.
--
-- Two independent fixes, because either alone would have prevented this and
-- neither should be the only thing standing there.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The gate itself fails closed.
--
-- coalesce(..., false) turns "unknown role" into "not this role" at the single
-- place every caller depends on, which repairs all ten call sites at once
-- rather than asking eleven future authors to remember the trap.
-- ----------------------------------------------------------------------------
create or replace function public.has_role(variadic roles public.app_role[])
returns boolean
language sql
stable
set search_path = ''
as $fn$
  select coalesce(public.auth_role() = any(roles), false);
$fn$;

-- ----------------------------------------------------------------------------
-- 2. Anonymous callers cannot reach the functions at all.
--
-- Nothing in this application is meant to be callable without a session: the
-- sign-in exchange happens in GoTrue under /auth/v1, never through a function
-- in this schema. So the whole surface is withdrawn from PUBLIC and anon, and
-- granted back only to authenticated.
--
-- PUBLIC has to be named explicitly. Revoking from anon alone leaves the
-- default PUBLIC grant in place, and anon inherits it.
-- ----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;

-- The same default that created this hole would recreate it for the next
-- function anyone writes, so change the default too.
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema public grant execute on functions to authenticated;
