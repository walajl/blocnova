-- ============================================================================
-- BlocNova — keep a Free Supabase project awake
--
-- Supabase pauses a Free project after a week of low database activity, and a
-- paused project fails every screen at once: sign-in, scans, the lot. A Vercel
-- Cron calls this once a day (api/keepalive.js). It reads no table and returns
-- the server's clock, so anon may call it. Drop both on a paid plan, which is
-- never paused, or on the hospital's own server.
-- ============================================================================

create or replace function public.ping()
returns timestamptz
language sql
stable
set search_path = ''
as $$ select now() $$;

revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
