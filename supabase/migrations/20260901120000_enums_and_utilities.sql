-- ============================================================================
-- BlocNova — enumerated domains and shared utilities
--
-- Every workflow state in the surgical block is modelled as a Postgres enum
-- rather than free text. A tray whose status is a string can be set to
-- 'sterilise' or 'Sterile' or 'STERILE'; a tray whose status is an enum cannot
-- be set to anything the workflow does not define.
-- ============================================================================

-- The six staff profiles from the manuel d'utilisation.
create type public.app_role as enum (
  'chef_service',
  'surveillant',
  'chirurgien',
  'instrumentiste',
  'panseur',
  'agent_sterilisation'
);

-- Lifecycle of an instrument tray. Ordered as the tray physically travels.
create type public.box_status as enum (
  'en_composition',           -- being assembled in the CSSD
  'a_steriliser',             -- assembled, awaiting an autoclave cycle
  'en_cours_sterilisation',   -- inside a running cycle
  'sterile',                  -- cycle passed, in the réserve stérile
  'en_utilisation',           -- issued to an intervention
  'contamine',                -- opened or compromised, must be reprocessed
  'perime'                    -- passed its expiry date without being used
);

create type public.room_status as enum ('libre', 'occupee', 'nettoyage', 'maintenance');

create type public.intervention_status as enum (
  'planifiee',
  'patient_pret',
  'en_cours',
  'terminee',
  'annulee'
);

create type public.cycle_status as enum ('en_cours', 'termine', 'echec');

create type public.alert_severity as enum ('info', 'warning', 'critique');

-- Instrument checks happen at three distinct moments, and the distinction
-- matters: a discrepancy found before sterilisation is a stock problem, the
-- same discrepancy found after an intervention is a retained-instrument alert.
create type public.verif_phase as enum (
  'avant_sterilisation',
  'avant_intervention',
  'apres_intervention'
);

create type public.consommable_type as enum ('compresse', 'champ', 'prothese', 'autre');

-- ----------------------------------------------------------------------------
-- Shared trigger: maintain updated_at without trusting clients to send it.
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
