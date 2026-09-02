-- ============================================================================
-- BlocNova — server-side role claims
--
-- The role a user holds is injected into the signed JWT by GoTrue at token
-- issue time, then read back from the verified token inside RLS policies. The
-- client never asserts its own role: it presents a signature it cannot forge.
-- ============================================================================

-- GoTrue calls this while minting an access token.
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  claims    jsonb;
  user_role public.app_role;
begin
  -- Deactivated staff resolve to NULL, which denies everything downstream.
  -- Revoking access is therefore a single boolean, effective at next refresh.
  select p.role
    into user_role
    from public.profiles p
   where p.id = (event->>'user_id')::uuid
     and p.actif;

  claims := event->'claims';

  if user_role is null then
    claims := jsonb_set(claims, '{user_role}', 'null'::jsonb);
  else
    claims := jsonb_set(claims, '{user_role}', to_jsonb(user_role::text));
  end if;

  return jsonb_set(event, '{claims}', claims);
end;
$$;

-- Only the auth service may run the hook or read roles through it.
grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;
grant select on public.profiles to supabase_auth_admin;

-- ----------------------------------------------------------------------------
-- Policy helpers used by every table.
-- ----------------------------------------------------------------------------

/**
 * The caller's role, taken from the verified JWT.
 *
 * Returns NULL when the claim is absent or the account is deactivated. It never
 * falls back to a default role: an unrecognised token must get no access at
 * all, not the access of the least-privileged role.
 */
create or replace function public.auth_role()
returns public.app_role
language sql
stable
set search_path = ''
as $$
  select nullif(
    current_setting('request.jwt.claims', true)::jsonb ->> 'user_role',
    ''
  )::public.app_role;
$$;

/**
 * True when the caller holds any of the given roles.
 *
 * With a NULL role the comparison yields NULL, which a policy treats as false —
 * so the failure direction is always "deny".
 */
create or replace function public.has_role(variadic roles public.app_role[])
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.auth_role() = any(roles);
$$;

grant execute on function public.auth_role() to authenticated;
grant execute on function public.has_role(public.app_role[]) to authenticated;
