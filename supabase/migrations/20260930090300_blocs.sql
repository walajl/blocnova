-- ============================================================================
-- BlocNova — un bloc est composé de salles
--
-- Carnet du 19/09 : « Bloc A → Salle A ». Un hôpital compte souvent plusieurs
-- blocs opératoires, chacun avec ses salles. Le modèle n'en connaissait qu'un,
-- implicite : le service. Le bloc devient une ligne de la base, et chaque salle
-- appartient à un bloc. Les codes de salle restent uniques dans l'hôpital, pour
-- que rien de ce qui les cite (programme, alertes, traçabilité) ne change.
-- ============================================================================
create table if not exists public.blocs (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (length(btrim(code)) between 1 and 40),
  nom        text,
  created_at timestamptz not null default now()
);

alter table public.blocs enable row level security;
alter table public.blocs force row level security;

drop policy if exists blocs_select on public.blocs;
create policy blocs_select on public.blocs
  for select to authenticated using (public.auth_role() is not null);

drop policy if exists blocs_write on public.blocs;
create policy blocs_write on public.blocs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop trigger if exists audit_blocs on public.blocs;
create trigger audit_blocs
  after insert or update or delete on public.blocs
  for each row execute function public.audit_trigger();

-- Une salle appartient à un bloc ; un bloc qui a encore des salles ne se
-- supprime pas.
alter table public.salles
  add column if not exists bloc_id uuid references public.blocs(id) on delete restrict;
create index if not exists idx_salles_bloc_id on public.salles (bloc_id);

comment on column public.salles.bloc_id is
  'Le bloc opératoire qui contient la salle (carnet du 19/09 : « Bloc A → Salle A »).';
