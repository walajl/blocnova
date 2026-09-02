-- ============================================================================
-- BlocNova — row level security isolation tests
--
-- These assert the confidentiality boundary as executable checks rather than
-- prose. The negative tests below would also pass if a fixture were simply
-- empty, so each is paired with a positive control proving the same role can
-- still read what it is entitled to.
-- ============================================================================
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

-- ---------------------------------------------------------------------------
-- 1. Every table is protected.
-- ---------------------------------------------------------------------------
select is_empty(
  $q$ select tablename from pg_tables
       where schemaname = 'public' and rowsecurity = false $q$,
  'Every table in the public schema has row level security enabled'
);

-- FORCE matters separately: without it the table owner bypasses every policy,
-- so the tests below would pass while a privileged connection read everything.
select is_empty(
  $q$ select c.relname
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public'
         and c.relkind = 'r'
         and c.relrowsecurity
         and not c.relforcerowsecurity
         and c.relname <> 'audit_logs' $q$,
  'Row level security is FORCEd on every table except the append-only audit log'
);

-- ---------------------------------------------------------------------------
-- 2. Sanity: the seed actually produced data. Without this, every "is_empty"
--    below could pass simply because the database is empty.
-- ---------------------------------------------------------------------------
select isnt_empty($q$ select 1 from public.patients      $q$, 'Seed created patients');
select isnt_empty($q$ select 1 from public.interventions $q$, 'Seed created interventions');
select isnt_empty($q$ select 1 from public.boites        $q$, 'Seed created instrument trays');

-- ---------------------------------------------------------------------------
-- 3. The agent de stérilisation boundary.
--    The specification requires that this role never reads patient identity or
--    operative notes, while retaining full access to the tray world.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000aa","role":"authenticated","user_role":"agent_sterilisation"}';

select is_empty(
  $q$ select 1 from public.patients $q$,
  'agent_sterilisation cannot read patient identities'
);
select is_empty(
  $q$ select 1 from public.interventions $q$,
  'agent_sterilisation cannot read interventions'
);
select is_empty(
  $q$ select 1 from public.comptes_rendus $q$,
  'agent_sterilisation cannot read operative reports'
);

-- Positive control: the same role, same session, still sees its own domain.
-- This is what proves the three assertions above are a policy result and not a
-- broken connection or an empty table.
select isnt_empty(
  $q$ select 1 from public.boites $q$,
  'POSITIVE CONTROL: agent_sterilisation can still read instrument trays'
);

-- ---------------------------------------------------------------------------
-- 4. A member of the care team reads what the sterilisation agent cannot.
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000bb","role":"authenticated","user_role":"chirurgien"}';

select isnt_empty(
  $q$ select 1 from public.patients $q$,
  'A surgeon can read patient identities'
);

-- ---------------------------------------------------------------------------
-- 5. A token carrying no role claim gets nothing at all.
--    auth_role() returns NULL rather than defaulting to the weakest role, so a
--    malformed or stripped token must fail closed.
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000cc","role":"authenticated"}';

select is_empty(
  $q$ select 1 from public.boites $q$,
  'A token with no role claim is denied even public catalogue data'
);

select * from finish();
rollback;
