-- ============================================================================
-- BlocNova — drop the anon grant on the count baseline
--
-- consommation_baseline inherited the default privileges Postgres applies to
-- new objects in the public schema, which on a Supabase project include the
-- unauthenticated `anon` role. Nothing leaked: the view is security_invoker, so
-- reading it still requires privileges on intervention_consommables, which anon
-- does not have — a request with the public anon key returns 42501, verified.
--
-- It is removed anyway because the grant is one change away from mattering. The
-- view would become world-readable the moment someone granted anon select on
-- the base table or created the view without security_invoker, and the anon key
-- ships inside the web bundle by design. Defence in depth is worth having, but
-- it is not worth spending when the outer layer costs one line to restore.
-- ============================================================================

revoke all on public.consommation_baseline from anon;
