-- ============================================================================
-- BlocNova — interventions and consumable accounting
-- ============================================================================

create table public.interventions (
  id                uuid primary key default gen_random_uuid(),
  patient_id        uuid not null references public.patients(id) on delete restrict,
  acte_id           uuid not null references public.actes(id) on delete restrict,
  salle_id          uuid references public.salles(id) on delete set null,

  chirurgien_id     uuid references public.profiles(id) on delete set null,
  instrumentiste_id uuid references public.profiles(id) on delete set null,
  panseur_id        uuid references public.profiles(id) on delete set null,
  anesthesiste      text,

  date_prevue       timestamptz not null,
  heure_debut       timestamptz,
  heure_fin         timestamptz,
  statut            public.intervention_status not null default 'planifiee',

  position_patient  text,
  instruments_supplementaires text[] not null default '{}',

  -- ---- Predictors for the duration model (AI module: planification) --------
  -- These exist from the first migration on purpose. Retrofitting predictor
  -- columns later would mean every historical row is missing them, leaving the
  -- model nothing to learn from for months.
  urgence           boolean not null default false,
  score_asa         smallint check (score_asa between 1 and 5),  -- ASA physical status
  duree_prevue_min  integer check (duree_prevue_min > 0),        -- human baseline
  duree_predite_min integer check (duree_predite_min > 0),       -- model output

  -- Ground truth for training, computed rather than reported.
  duree_reelle_min  integer generated always as (
    case
      when heure_debut is not null and heure_fin is not null
      then (extract(epoch from (heure_fin - heure_debut)) / 60)::integer
    end
  ) stored,

  -- A new deployment has no history, so the seed generates realistic past
  -- interventions to train and demo against. Flagging them keeps the jury
  -- honestly informed and lets real data be isolated with one predicate.
  is_synthetic      boolean not null default false,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint fin_apres_debut check (heure_fin is null or heure_debut is null or heure_fin >= heure_debut)
);

create index interventions_date_idx on public.interventions (date_prevue desc);
create index interventions_statut_idx on public.interventions (statut, date_prevue);
create index interventions_salle_idx on public.interventions (salle_id, date_prevue);
create index interventions_training_idx on public.interventions (acte_id, chirurgien_id)
  where duree_reelle_min is not null;

-- Trays issued to an intervention. Also the recall chain's middle link.
create table public.intervention_boites (
  intervention_id      uuid not null references public.interventions(id) on delete cascade,
  boite_id             uuid not null references public.boites(id) on delete restrict,
  scanne_at            timestamptz,
  scanne_par           uuid references public.profiles(id),
  sterilite_confirmee  boolean not null default false,
  primary key (intervention_id, boite_id)
);

create index intervention_boites_boite_idx on public.intervention_boites (boite_id);

create table public.consommables (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  libelle    text not null,
  type       public.consommable_type not null,
  unite      text not null default 'unité',
  created_at timestamptz not null default now()
);

-- Declared counts: the paquet initial opened, and what remained at closure.
-- Written at two defined moments by one person, so a mutable row is safe here.
create table public.intervention_consommables (
  id                uuid primary key default gen_random_uuid(),
  intervention_id   uuid not null references public.interventions(id) on delete cascade,
  consommable_id    uuid not null references public.consommables(id) on delete restrict,
  quantite_initiale integer not null check (quantite_initiale >= 0),
  quantite_restante integer check (quantite_restante >= 0),

  -- The manual's rule, made structural. Postgres computes it, so
  -- "Paquet Initial − Restant = Utilisé" cannot drift or be mis-entered.
  quantite_utilisee integer generated always as (quantite_initiale - quantite_restante) stored,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (intervention_id, consommable_id),
  constraint restant_lte_initial check (quantite_restante is null or quantite_restante <= quantite_initiale)
);

-- ----------------------------------------------------------------------------
-- Append-only intra-operative log.
--
-- Counters are where naive offline sync loses data. If this were a mutable
-- quantity, two phones that each logged compresses while WiFi was down would
-- replay as overwrites and one count would silently vanish — the exact error
-- path to a retained foreign body. Appends commute, so replay order is
-- irrelevant and nothing is ever overwritten.
-- ----------------------------------------------------------------------------
create table public.intervention_consommations (
  id              uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references public.interventions(id) on delete cascade,
  consommable_id  uuid not null references public.consommables(id) on delete restrict,
  quantite        integer not null check (quantite <> 0),  -- negative corrects a mistake
  enregistre_par  uuid not null references public.profiles(id),
  enregistre_at   timestamptz not null default now(),

  -- Idempotency key generated on the handset. When a phone cannot tell whether
  -- its write landed, it retries with the same UUID and this constraint absorbs
  -- the duplicate. Without it, an uncertain retry double-counts.
  client_event_id uuid not null unique
);

create index intervention_consommations_idx
  on public.intervention_consommations (intervention_id, consommable_id);

-- Safety checklist, one row per phase of the intervention.
create table public.checklists_securite (
  id                  uuid primary key default gen_random_uuid(),
  intervention_id     uuid not null references public.interventions(id) on delete cascade,
  phase               public.verif_phase not null,
  salle_prete         boolean not null default false,
  instrumentiste_prete boolean not null default false,
  probleme            boolean not null default false,
  alerte_chirurgien   boolean not null default false,
  acte_annule         boolean not null default false,
  rien_a_signaler     boolean not null default false,
  commentaire         text,
  created_by          uuid not null references public.profiles(id),
  created_at          timestamptz not null default now(),
  unique (intervention_id, phase)
);

create trigger interventions_updated_at before update on public.interventions
  for each row execute function public.set_updated_at();
create trigger intervention_consommables_updated_at before update on public.intervention_consommables
  for each row execute function public.set_updated_at();
