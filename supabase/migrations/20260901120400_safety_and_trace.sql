-- ============================================================================
-- BlocNova — alerts, operative reports, audit trail, AI accountability
-- ============================================================================

-- Raised by the panseur, delivered to the surgeon over Realtime.
create table public.alertes (
  id               uuid primary key default gen_random_uuid(),
  intervention_id  uuid references public.interventions(id) on delete cascade,
  emetteur_id      uuid not null references public.profiles(id),
  destinataire_role public.app_role,
  severite         public.alert_severity not null default 'info',
  message          text not null,
  acquittee_at     timestamptz,
  acquittee_par    uuid references public.profiles(id),
  created_at       timestamptz not null default now()
);

-- Open critical alerts are what the surgeon's red overlay subscribes to.
create index alertes_ouvertes_idx on public.alertes (created_at desc)
  where acquittee_at is null;

create table public.comptes_rendus (
  id              uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references public.interventions(id) on delete cascade unique,
  -- Structured payload the deterministic PDF renderer consumes. Kept as data
  -- rather than prose so the document can be regenerated identically at any
  -- time — an operative report is a legal record, not a rendering artefact.
  contenu         jsonb not null default '{}'::jsonb,
  pdf_path        text,
  genere_par      uuid references public.profiles(id),
  genere_at       timestamptz,
  -- A report exists only once a surgeon has signed it. Generation is assistance;
  -- validation is a clinical act and stays with a named human.
  valide_par      uuid references public.profiles(id),
  valide_at       timestamptz,
  created_at      timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Traçabilité: an append-only record of every mutation, written by trigger so
-- application code cannot forget to log and cannot choose what to omit.
-- ----------------------------------------------------------------------------
create table public.audit_logs (
  id          bigserial primary key,
  actor_id    uuid,                       -- null for system/seed operations
  action      text not null,              -- INSERT | UPDATE | DELETE
  table_name  text not null,
  record_id   text,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);

create index audit_logs_table_idx on public.audit_logs (table_name, created_at desc);
create index audit_logs_record_idx on public.audit_logs (record_id);

-- ----------------------------------------------------------------------------
-- Every AI suggestion, and what the human decided about it.
--
-- Two jobs at once: the accountability trail a regulator would expect of
-- clinical decision-support, and the evaluation dataset for the mémoire —
-- acceptance rate per module becomes a measured result rather than a claim.
-- ----------------------------------------------------------------------------
create table public.ai_suggestions (
  id              uuid primary key default gen_random_uuid(),
  module          text not null check (module in ('scheduling', 'count_safety')),
  intervention_id uuid references public.interventions(id) on delete cascade,
  model_name      text not null,
  model_version   text not null,
  -- De-identified. Nothing here should let a reader reconstruct a patient.
  input_summary   jsonb not null,
  output          jsonb not null,
  accepted        boolean,                -- null = not yet acted upon
  accepted_by     uuid references public.profiles(id),
  latency_ms      integer check (latency_ms >= 0),
  created_at      timestamptz not null default now()
);

create index ai_suggestions_module_idx on public.ai_suggestions (module, created_at desc);
