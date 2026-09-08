-- ============================================================================
-- Local verification shim — NOT part of the deployed schema.
--
-- The migrations target a Supabase stack, which supplies an auth schema, a set
-- of roles, and pgcrypto under an `extensions` schema. This file recreates just
-- enough of that surface for a stock PostgreSQL instance to run the migrations
-- and exercise the policies.
--
-- It exists because the real stack is Docker-based and Docker is unavailable on
-- this machine. Verifying the schema against stock Postgres is worth doing on
-- its own terms though: it proves the migrations depend on documented Postgres
-- behaviour rather than anything Supabase-specific and undeclared.
-- ============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Roles referenced by GRANT and policy TO clauses.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    create role supabase_auth_admin nologin noinherit;
  end if;
end;
$$;

-- Lets the verifying superuser assume each role to test policies from its seat.
--
-- Chaque appartenance est accordée séparément et l'échec est toléré. Sur une
-- instance Supabase hébergée — où ce script sert aussi, faute de Docker —
-- `supabase_auth_admin` est un rôle réservé : le `grant` groupé échouait avec
-- « role memberships are reserved », et emportait tout le shim avec lui alors
-- que les trois autres appartenances étaient parfaitement accordables.
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role', 'supabase_auth_admin'] loop
    begin
      execute format('grant %I to %I', r, current_user);
    exception when others then
      raise notice 'shim : appartenance à % non accordée (%), on continue', r, sqlerrm;
    end;
  end loop;
end;
$$;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Minimal auth schema. Only the columns the migrations and seed actually touch.
-- ---------------------------------------------------------------------------
create schema if not exists auth;

create table if not exists auth.users (
  instance_id        uuid,
  id                 uuid primary key,
  aud                text,
  role               text,
  email              text unique,
  encrypted_password text,
  email_confirmed_at timestamptz,
  created_at         timestamptz default now(),
  updated_at         timestamptz default now(),
  raw_app_meta_data  jsonb,
  raw_user_meta_data jsonb,
  -- GoTrue déclare ces colonnes NOT NULL avec une chaîne vide par défaut, et
  -- `seed.sql` les renseigne explicitement pour que les comptes de démonstration
  -- se connectent réellement. Elles manquaient ici, si bien que le shim laissait
  -- passer toutes les migrations puis faisait échouer le seed sur
  -- « column "confirmation_token" of relation "users" does not exist ».
  confirmation_token         text default '',
  recovery_token             text default '',
  email_change               text default '',
  email_change_token_new     text default '',
  email_change_token_current text default '',
  phone_change               text default '',
  phone_change_token         text default '',
  reauthentication_token     text default ''
);

create table if not exists auth.identities (
  id              uuid primary key,
  user_id         uuid not null references auth.users(id) on delete cascade,
  provider_id     text not null,
  identity_data   jsonb not null,
  provider        text not null,
  last_sign_in_at timestamptz,
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

/**
 * The caller's user id, read from the verified JWT claims.
 *
 * Matches Supabase's implementation: returns NULL outside a request context,
 * which is what lets the audit trigger record seed work with a null actor
 * instead of failing.
 */
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  -- `nullif` AVANT le cast, pas après : une chaîne vide n'est pas du JSON, et
  -- `''::jsonb` lève « invalid input syntax for type json ». Le vrai `auth.uid()`
  -- de Supabase s'en garde, celui-ci ne s'en gardait pas — si bien que le shim
  -- était plus fragile que ce qu'il imite, et faisait échouer ici des suites qui
  -- passent en production. C'est le même défaut que celui corrigé dans
  -- `auth_role()` par 20260904140000_auth_role_blank_claims.sql.
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid;
$$;

grant usage on schema auth to authenticated, anon, service_role, supabase_auth_admin;
grant execute on function auth.uid() to authenticated, anon, service_role;

-- Realtime publication. The migration adds tables to it only if it exists, so
-- creating it here keeps that path exercised rather than silently skipped.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end;
$$;
