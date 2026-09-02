-- ============================================================================
-- BlocNova — sterilisation (CSSD)
--
-- This module carries the chain that makes a sanitary recall possible:
--   instrument → boite → cycle_autoclave → intervention → patient
-- If an autoclave cycle later fails its biological indicator, that chain is
-- what answers "which patients were exposed to these trays?" in one query.
-- ============================================================================

create table public.instruments (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  libelle    text not null,
  categorie  text,
  created_at timestamptz not null default now()
);

create table public.boites (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,          -- e.g. 'TRAY-8492-ORT'
  libelle             text not null,
  type                text,
  -- Printed on the tray label and scanned before every intervention.
  -- Hashed rather than sequential so a label cannot be guessed or forged, and
  -- unique so two trays can never resolve to the same contents.
  qr_hash             text not null unique,
  numero_lot          text,                          -- batch identifier, used for recall
  statut              public.box_status not null default 'en_composition',
  date_sterilisation  timestamptz,
  date_expiration     timestamptz,
  cycle_count         integer not null default 0 check (cycle_count >= 0),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index boites_statut_idx on public.boites (statut);
create index boites_expiration_idx on public.boites (date_expiration)
  where statut = 'sterile';

-- The composition template: what this tray is *supposed* to contain.
create table public.boite_instruments (
  boite_id           uuid not null references public.boites(id) on delete cascade,
  instrument_id      uuid not null references public.instruments(id) on delete restrict,
  quantite_attendue  integer not null check (quantite_attendue > 0),
  primary key (boite_id, instrument_id)
);

-- One verification pass over a tray, at one of the three workflow moments.
create table public.boite_verifications (
  id          uuid primary key default gen_random_uuid(),
  boite_id    uuid not null references public.boites(id) on delete cascade,
  phase       public.verif_phase not null,
  verifie_par uuid not null references public.profiles(id),
  -- Set only once every line has been checked; the RPC that flips this is what
  -- enforces the manual's "no validation until all instruments are confirmed".
  complete    boolean not null default false,
  commentaire text,
  created_at  timestamptz not null default now()
);

create index boite_verifications_boite_idx on public.boite_verifications (boite_id, created_at desc);

-- One row per instrument in the tray: the mandatory checkbox matrix.
create table public.boite_verification_lignes (
  verification_id     uuid not null references public.boite_verifications(id) on delete cascade,
  instrument_id       uuid not null references public.instruments(id) on delete restrict,
  present             boolean not null default false,
  quantite_constatee  integer not null default 0 check (quantite_constatee >= 0),
  primary key (verification_id, instrument_id)
);

create table public.autoclaves (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  modele     text,
  actif      boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.cycles_autoclave (
  id            uuid primary key default gen_random_uuid(),
  autoclave_id  uuid not null references public.autoclaves(id) on delete restrict,
  operateur_id  uuid not null references public.profiles(id),
  debut         timestamptz not null default now(),
  fin           timestamptz,
  temperature_c numeric(5, 2),
  pression_bar  numeric(5, 2),
  statut        public.cycle_status not null default 'en_cours',
  -- Real CSSD practice requires two independent releases. Physico-chemical
  -- indicators are read immediately; the biological indicator needs incubation,
  -- so it may land hours after the trays have already been used — which is
  -- precisely the case that triggers a retrospective recall.
  validation_physico_chimique boolean,
  test_biologique             boolean,
  commentaire   text,
  created_at    timestamptz not null default now(),
  constraint fin_apres_debut check (fin is null or fin >= debut)
);

create index cycles_autoclave_statut_idx on public.cycles_autoclave (statut, debut desc);

create table public.cycle_boites (
  cycle_id uuid not null references public.cycles_autoclave(id) on delete cascade,
  boite_id uuid not null references public.boites(id) on delete restrict,
  primary key (cycle_id, boite_id)
);

create index cycle_boites_boite_idx on public.cycle_boites (boite_id);

create trigger boites_updated_at before update on public.boites
  for each row execute function public.set_updated_at();
