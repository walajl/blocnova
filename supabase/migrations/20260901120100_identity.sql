-- ============================================================================
-- BlocNova — people, places and the procedure catalogue
-- ============================================================================

create table public.services (
  id          uuid primary key default gen_random_uuid(),
  nom         text not null unique,
  created_at  timestamptz not null default now()
);

-- Mirrors auth.users. Authentication lives in GoTrue; identity, role and
-- assignment live here, so a role change never requires touching auth schema.
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  matricule   text not null unique,
  nom         text not null,
  prenom      text not null,
  role        public.app_role not null,
  service_id  uuid references public.services(id) on delete set null,
  actif       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index profiles_role_idx on public.profiles (role) where actif;
create index profiles_service_idx on public.profiles (service_id);

-- Added after profiles exists: services and profiles reference each other.
alter table public.services
  add column chef_id uuid references public.profiles(id) on delete set null;

create table public.salles (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,          -- e.g. 'Salle 4' ; le bloc est le service
  nom         text,
  statut      public.room_status not null default 'libre',
  service_id  uuid references public.services(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.patients (
  id             uuid primary key default gen_random_uuid(),
  mrn            text not null unique,       -- medical record number
  nom            text not null,
  prenom         text not null,
  date_naissance date,
  sexe           char(1) check (sexe in ('M', 'F')),
  -- Free text rather than a lookup: an allergy the catalogue does not know
  -- must still be recordable, and losing it is a patient-safety failure.
  allergies      text[] not null default '{}',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index patients_nom_idx on public.patients (nom, prenom);

-- Catalogue of surgical procedures. duree_estimee_min is the human baseline the
-- ML duration model is later measured against.
create table public.actes (
  id                 uuid primary key default gen_random_uuid(),
  code               text not null unique,
  libelle            text not null,
  specialite         text,
  duree_estimee_min  integer check (duree_estimee_min > 0),
  created_at         timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger salles_updated_at before update on public.salles
  for each row execute function public.set_updated_at();
create trigger patients_updated_at before update on public.patients
  for each row execute function public.set_updated_at();
