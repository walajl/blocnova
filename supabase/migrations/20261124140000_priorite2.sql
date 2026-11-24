-- ============================================================================
-- BlocNova 2.0 — priority 2 and 3 of the Recommandations (24/11/2026)
--
-- 1. Stocks: entries with lot and expiry, inventory, consumption per case
--    deducted automatically, alert under the threshold.
-- 2. Equipment tracked one by one (endoscopes, cœlioscopie, electrosurgery,
--    suction, out-of-box instruments): checklists, leak test, out of service on
--    failure, back in service on validation; its controls are its life sheet.
-- 3. Implants and 4. specimens, on the case.
-- 5. On-call planning.
-- ============================================================================

-- 1 -- Stocks --------------------------------------------------------------------
-- No CHECK (stock >= 0): a stock never blocks care. A negative figure means
-- entries were not recorded and shows « à régulariser ».
alter table public.consommables
  add column if not exists stock         integer not null default 0,
  add column if not exists seuil_alerte  integer not null default 0 check (seuil_alerte >= 0),
  add column if not exists prix_unitaire numeric(10, 3) check (prix_unitaire is null or prix_unitaire >= 0);

create table if not exists public.stock_mouvements (
  id              uuid primary key default gen_random_uuid(),
  consommable_id  uuid not null references public.consommables(id) on delete cascade,
  sens            text not null check (sens in ('entree', 'sortie', 'inventaire')),
  quantite        integer not null check (quantite >= 0),
  lot             text check (lot is null or length(btrim(lot)) between 1 and 60),
  peremption      date,
  intervention_id uuid references public.interventions(id) on delete set null,
  commentaire     text check (commentaire is null or length(btrim(commentaire)) <= 500),
  fait_par        uuid references public.profiles(id),
  fait_at         timestamptz not null default now()
);
create index if not exists idx_stock_mouvements on public.stock_mouvements (consommable_id, fait_at desc);

alter table public.stock_mouvements enable row level security;
drop policy if exists stock_mouvements_select on public.stock_mouvements;
create policy stock_mouvements_select on public.stock_mouvements
  for select to authenticated using (public.has_role('chef_service', 'surveillant'));
revoke all on public.stock_mouvements from anon, authenticated;
grant select on public.stock_mouvements to authenticated;

/** Opening consumables in a case takes them out of the stock, once, from the opened total. */
create or replace function public.stock_apres_ouverture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_delta integer := coalesce(new.quantite_initiale, 0) - coalesce(case when tg_op = 'UPDATE' then old.quantite_initiale end, 0);
  v_c     public.consommables;
begin
  if v_delta = 0 then
    return new;
  end if;
  update public.consommables set stock = stock - v_delta where id = new.consommable_id returning * into v_c;
  insert into public.stock_mouvements (consommable_id, sens, quantite, intervention_id, fait_par)
  values (new.consommable_id, case when v_delta > 0 then 'sortie' else 'entree' end, abs(v_delta), new.intervention_id, (select auth.uid()));
  -- Une alerte au franchissement du seuil, pas à chaque ouverture.
  if v_c.seuil_alerte > 0 and v_c.stock < v_c.seuil_alerte and v_c.stock + v_delta >= v_c.seuil_alerte then
    insert into public.alertes (emetteur_id, destinataire_role, severite, message)
    values ((select auth.uid()), 'surveillant', 'warning',
            format('Stock bas : %s (%s restant(s), seuil %s).', v_c.libelle, v_c.stock, v_c.seuil_alerte));
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_stock_apres_ouverture on public.intervention_consommables;
create trigger trg_stock_apres_ouverture
  after insert or update of quantite_initiale on public.intervention_consommables
  for each row execute function public.stock_apres_ouverture();

/** A delivery: quantity, lot, expiry. Surveillante and chef de service. */
create or replace function public.entree_stock(
  p_consommable_id uuid,
  p_quantite       integer,
  p_lot            text default null,
  p_peremption     date default null,
  p_commentaire    text default null
)
returns public.consommables
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.consommables;
begin
  if not public.has_role('chef_service', 'surveillant') then
    raise exception 'Rôle non autorisé à gérer le stock.' using errcode = '42501';
  end if;
  if coalesce(p_quantite, 0) <= 0 then
    raise exception 'La quantité reçue doit être positive.' using errcode = '22023';
  end if;
  if p_peremption is not null and p_peremption < current_date then
    raise exception 'Lot déjà périmé (%) : ne pas le mettre en stock.', p_peremption using errcode = 'P0001';
  end if;
  update public.consommables set stock = stock + p_quantite where id = p_consommable_id returning * into v;
  if v.id is null then
    raise exception 'Consommable introuvable.' using errcode = 'P0002';
  end if;
  insert into public.stock_mouvements (consommable_id, sens, quantite, lot, peremption, commentaire, fait_par)
  values (p_consommable_id, 'entree', p_quantite, nullif(btrim(coalesce(p_lot, '')), ''), p_peremption,
          nullif(btrim(coalesce(p_commentaire, '')), ''), (select auth.uid()));
  return v;
end;
$fn$;

/** The count made on the shelf replaces the computed stock; the gap stays in the history. */
create or replace function public.inventaire_stock(p_consommable_id uuid, p_quantite integer, p_commentaire text default null)
returns public.consommables
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.consommables;
begin
  if not public.has_role('chef_service', 'surveillant') then
    raise exception 'Rôle non autorisé à gérer le stock.' using errcode = '42501';
  end if;
  if coalesce(p_quantite, -1) < 0 then
    raise exception 'La quantité comptée ne peut pas être négative.' using errcode = '22023';
  end if;
  update public.consommables set stock = p_quantite where id = p_consommable_id returning * into v;
  if v.id is null then
    raise exception 'Consommable introuvable.' using errcode = 'P0002';
  end if;
  insert into public.stock_mouvements (consommable_id, sens, quantite, commentaire, fait_par)
  values (p_consommable_id, 'inventaire', p_quantite, nullif(btrim(coalesce(p_commentaire, '')), ''), (select auth.uid()));
  return v;
end;
$fn$;

/** The threshold that triggers the alert. */
create or replace function public.seuil_stock(p_consommable_id uuid, p_seuil integer)
returns public.consommables
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.consommables;
begin
  if not public.has_role('chef_service', 'surveillant') then
    raise exception 'Rôle non autorisé à gérer le stock.' using errcode = '42501';
  end if;
  update public.consommables set seuil_alerte = greatest(0, coalesce(p_seuil, 0)) where id = p_consommable_id returning * into v;
  return v;
end;
$fn$;

-- 2 -- Equipment tracked one by one ---------------------------------------------------
create table if not exists public.materiels (
  id                 uuid primary key default gen_random_uuid(),
  code               text not null unique check (length(btrim(code)) between 1 and 40),
  libelle            text not null check (length(btrim(libelle)) between 1 and 160),
  categorie          text not null check (categorie in ('endoscope', 'coelioscopie', 'electrochirurgie', 'aspiration', 'instrument', 'autre')),
  numero_serie       text,
  salle_id           uuid references public.salles(id) on delete set null,
  statut             text not null default 'disponible' check (statut in ('disponible', 'hors_service')),
  motif_hors_service text,
  created_at         timestamptz not null default now()
);

create table if not exists public.controles_materiel (
  id              uuid primary key default gen_random_uuid(),
  materiel_id     uuid not null references public.materiels(id) on delete cascade,
  moment          text not null check (moment in ('avant_utilisation', 'apres_utilisation', 'retraitement', 'maintenance')),
  items           jsonb not null,
  etancheite      boolean,
  conforme        boolean not null,
  commentaire     text check (commentaire is null or length(btrim(commentaire)) <= 1000),
  intervention_id uuid references public.interventions(id) on delete set null,
  fait_par        uuid not null references public.profiles(id),
  fait_at         timestamptz not null default now()
);
create index if not exists idx_controles_materiel on public.controles_materiel (materiel_id, fait_at desc);

alter table public.materiels enable row level security;
alter table public.controles_materiel enable row level security;
drop policy if exists materiels_select on public.materiels;
create policy materiels_select on public.materiels for select to authenticated using (public.auth_role() is not null);
drop policy if exists controles_materiel_select on public.controles_materiel;
create policy controles_materiel_select on public.controles_materiel for select to authenticated using (public.auth_role() is not null);
revoke all on public.materiels from anon, authenticated;
revoke all on public.controles_materiel from anon, authenticated;
grant select on public.materiels to authenticated;
grant select on public.controles_materiel to authenticated;

drop trigger if exists audit_materiels on public.materiels;
create trigger audit_materiels after insert or update or delete on public.materiels
  for each row execute function public.audit_trigger();
drop trigger if exists audit_controles_materiel on public.controles_materiel;
create trigger audit_controles_materiel after insert or update or delete on public.controles_materiel
  for each row execute function public.audit_trigger();

-- A non-conformity may be about a piece of equipment.
alter table public.anomalies add column if not exists materiel_id uuid references public.materiels(id) on delete set null;
alter table public.anomalies drop constraint if exists anomalies_objet;
alter table public.anomalies add constraint anomalies_objet
  check (intervention_id is not null or boite_id is not null or cycle_id is not null or materiel_id is not null);
drop policy if exists anomalies_select_sterilisation on public.anomalies;
create policy anomalies_select_sterilisation on public.anomalies
  for select to authenticated
  using (intervention_id is null and public.has_role('agent_sterilisation'));

create or replace function public.creer_materiel(
  p_code text, p_libelle text, p_categorie text, p_numero_serie text default null, p_salle_id uuid default null
)
returns public.materiels
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.materiels;
begin
  if not public.has_role('chef_service', 'surveillant') then
    raise exception 'Rôle non autorisé à enregistrer un matériel.' using errcode = '42501';
  end if;
  insert into public.materiels (code, libelle, categorie, numero_serie, salle_id)
  values (upper(btrim(p_code)), btrim(p_libelle), p_categorie, nullif(btrim(coalesce(p_numero_serie, '')), ''), p_salle_id)
  returning * into v;
  return v;
end;
$fn$;

/**
 * One check of one piece of equipment. Every item must be ticked; an
 * endoscope after use or in reprocessing also needs its leak test. A failed
 * check takes it out of service and opens a non-conformity: it cannot be
 * declared available again without remettre_materiel_en_service().
 */
create or replace function public.controler_materiel(
  p_materiel_id     uuid,
  p_moment          text,
  p_items           jsonb,
  p_etancheite      boolean default null,
  p_commentaire     text default null,
  p_intervention_id uuid default null
)
returns public.controles_materiel
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_m       public.materiels;
  v_c       public.controles_materiel;
  v_conforme boolean;
begin
  if not public.has_role('instrumentiste', 'panseur', 'agent_sterilisation', 'surveillant') then
    raise exception 'Rôle non autorisé à contrôler un matériel.' using errcode = '42501';
  end if;
  select * into v_m from public.materiels where id = p_materiel_id for update;
  if v_m.id is null then
    raise exception 'Matériel introuvable.' using errcode = 'P0002';
  end if;
  if v_m.statut = 'hors_service' then
    raise exception 'Matériel % hors service : remise en service validée requise avant tout contrôle.', v_m.code using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_items) <> 'object' or (select count(*) from jsonb_object_keys(p_items)) = 0 then
    raise exception 'La checklist est vide.' using errcode = '22023';
  end if;
  if v_m.categorie = 'endoscope' and p_moment in ('apres_utilisation', 'retraitement') and p_etancheite is null then
    raise exception 'Endoscope : le test d''étanchéité est obligatoire à cette étape.' using errcode = 'P0001';
  end if;

  v_conforme := not exists (select 1 from jsonb_each_text(p_items) e where e.value is distinct from 'true')
                and coalesce(p_etancheite, true);
  if not v_conforme and length(btrim(coalesce(p_commentaire, ''))) = 0 then
    raise exception 'Décrivez le défaut constaté.' using errcode = '22023';
  end if;

  insert into public.controles_materiel (materiel_id, moment, items, etancheite, conforme, commentaire, intervention_id, fait_par)
  values (p_materiel_id, p_moment, p_items, p_etancheite, v_conforme, nullif(btrim(coalesce(p_commentaire, '')), ''),
          p_intervention_id, (select auth.uid()))
  returning * into v_c;

  if not v_conforme then
    update public.materiels set statut = 'hors_service', motif_hors_service = btrim(p_commentaire) where id = p_materiel_id;
    insert into public.anomalies (materiel_id, categorie, description, declaree_par, gravite)
    values (p_materiel_id, 'materiel',
            format('%s (%s) retiré du service : %s', v_m.libelle, v_m.code, btrim(p_commentaire)),
            (select auth.uid()), case when p_etancheite is false then 'critique' else 'warning' end::public.alert_severity);
  end if;
  return v_c;
end;
$fn$;

create or replace function public.remettre_materiel_en_service(p_materiel_id uuid, p_commentaire text)
returns public.materiels
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.materiels;
begin
  if not public.has_role('chef_service', 'surveillant', 'agent_sterilisation') then
    raise exception 'Rôle non autorisé à remettre un matériel en service.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_commentaire, ''))) = 0 then
    raise exception 'Notez ce qui a été fait (réparation, test refait…).' using errcode = '22023';
  end if;
  update public.materiels set statut = 'disponible', motif_hors_service = null
   where id = p_materiel_id and statut = 'hors_service'
  returning * into v;
  if v.id is null then
    raise exception 'Seul un matériel hors service se remet en service.' using errcode = 'P0001';
  end if;
  update public.anomalies
     set resolution = btrim(p_commentaire), action_corrective = btrim(p_commentaire),
         resolue_par = (select auth.uid()), resolue_at = now()
   where materiel_id = p_materiel_id and resolue_at is null;
  return v;
end;
$fn$;

-- 3 -- Implants ---------------------------------------------------------------------
create table if not exists public.intervention_implants (
  id              uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references public.interventions(id) on delete cascade,
  designation     text not null check (length(btrim(designation)) between 1 and 160),
  reference       text not null check (length(btrim(reference)) between 1 and 80),
  lot             text not null check (length(btrim(lot)) between 1 and 80),
  peremption      date,
  taille          text,
  statut          text not null check (statut in ('pose', 'ouvert_non_utilise')),
  enregistre_par  uuid not null references public.profiles(id),
  enregistre_at   timestamptz not null default now()
);
create index if not exists idx_implants_cas on public.intervention_implants (intervention_id);
alter table public.intervention_implants enable row level security;
drop policy if exists implants_select on public.intervention_implants;
create policy implants_select on public.intervention_implants for select to authenticated using (public.is_care_team());
revoke all on public.intervention_implants from anon, authenticated;
grant select on public.intervention_implants to authenticated;
drop trigger if exists audit_intervention_implants on public.intervention_implants;
create trigger audit_intervention_implants after insert or update or delete on public.intervention_implants
  for each row execute function public.audit_trigger();

/** Reference and lot are the traceability; an expired implant is refused. */
create or replace function public.enregistrer_implant(
  p_intervention_id uuid, p_designation text, p_reference text, p_lot text,
  p_peremption date default null, p_taille text default null, p_statut text default 'pose'
)
returns public.intervention_implants
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.intervention_implants;
begin
  if not public.has_role('chirurgien', 'instrumentiste', 'panseur', 'surveillant') then
    raise exception 'Rôle non autorisé à tracer un implant.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.interventions where id = p_intervention_id and statut <> 'annulee') then
    raise exception 'Intervention introuvable ou annulée.' using errcode = 'P0002';
  end if;
  if length(btrim(coalesce(p_reference, ''))) = 0 or length(btrim(coalesce(p_lot, ''))) = 0 then
    raise exception 'La référence et le numéro de lot sont obligatoires.' using errcode = '22023';
  end if;
  if p_peremption is not null and p_peremption < current_date then
    raise exception 'Implant périmé le % : ne pas le poser.', p_peremption using errcode = 'P0001';
  end if;
  insert into public.intervention_implants (intervention_id, designation, reference, lot, peremption, taille, statut, enregistre_par)
  values (p_intervention_id, btrim(p_designation), btrim(p_reference), btrim(p_lot), p_peremption,
          nullif(btrim(coalesce(p_taille, '')), ''), p_statut, (select auth.uid()))
  returning * into v;
  return v;
end;
$fn$;

-- 4 -- Specimens ---------------------------------------------------------------------
create table if not exists public.intervention_prelevements (
  id              uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references public.interventions(id) on delete cascade,
  nature          text not null check (length(btrim(nature)) between 1 and 160),
  site            text not null check (length(btrim(site)) between 1 and 160),
  contenant       text not null check (length(btrim(contenant)) between 1 and 120),
  conservation    text check (conservation is null or length(btrim(conservation)) <= 120),
  transmis_a      text not null check (length(btrim(transmis_a)) between 1 and 120),
  transmis_at     timestamptz not null default now(),
  enregistre_par  uuid not null references public.profiles(id)
);
create index if not exists idx_prelevements_cas on public.intervention_prelevements (intervention_id);
alter table public.intervention_prelevements enable row level security;
drop policy if exists prelevements_select on public.intervention_prelevements;
create policy prelevements_select on public.intervention_prelevements for select to authenticated using (public.is_care_team());
revoke all on public.intervention_prelevements from anon, authenticated;
grant select on public.intervention_prelevements to authenticated;
drop trigger if exists audit_intervention_prelevements on public.intervention_prelevements;
create trigger audit_intervention_prelevements after insert or update or delete on public.intervention_prelevements
  for each row execute function public.audit_trigger();

/** A specimen leaves only identified, matched to its request, with its container and recipient. */
create or replace function public.enregistrer_prelevement(
  p_intervention_id uuid, p_nature text, p_site text, p_contenant text,
  p_conservation text, p_demande_concordante boolean, p_transmis_a text
)
returns public.intervention_prelevements
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.intervention_prelevements;
begin
  if not public.has_role('chirurgien', 'instrumentiste', 'panseur', 'surveillant') then
    raise exception 'Rôle non autorisé à tracer un prélèvement.' using errcode = '42501';
  end if;
  if not coalesce(p_demande_concordante, false) then
    raise exception 'La demande d''analyse ne concorde pas : corrigez-la avant l''envoi.' using errcode = 'P0001';
  end if;
  if length(btrim(coalesce(p_nature, ''))) = 0 or length(btrim(coalesce(p_site, ''))) = 0
     or length(btrim(coalesce(p_contenant, ''))) = 0 or length(btrim(coalesce(p_transmis_a, ''))) = 0 then
    raise exception 'Nature, site, contenant et destinataire sont obligatoires avant l''envoi.' using errcode = '22023';
  end if;
  insert into public.intervention_prelevements (intervention_id, nature, site, contenant, conservation, transmis_a, enregistre_par)
  values (p_intervention_id, btrim(p_nature), btrim(p_site), btrim(p_contenant),
          nullif(btrim(coalesce(p_conservation, '')), ''), btrim(p_transmis_a), (select auth.uid()))
  returning * into v;
  return v;
end;
$fn$;

-- 5 -- On-call planning ------------------------------------------------------------------
create table if not exists public.gardes (
  id         uuid primary key default gen_random_uuid(),
  jour       date not null,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  type       text not null check (type in ('jour', 'nuit', 'astreinte')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (jour, profile_id, type)
);
create index if not exists idx_gardes_jour on public.gardes (jour);
alter table public.gardes enable row level security;
drop policy if exists gardes_select on public.gardes;
create policy gardes_select on public.gardes for select to authenticated using (public.auth_role() is not null);
revoke all on public.gardes from anon, authenticated;
grant select on public.gardes to authenticated;
drop trigger if exists audit_gardes on public.gardes;
create trigger audit_gardes after insert or update or delete on public.gardes
  for each row execute function public.audit_trigger();

/** The surveillante puts someone on call; never someone marked absent that day. */
create or replace function public.planifier_garde(p_profile_id uuid, p_jour date, p_type text)
returns public.gardes
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.gardes;
begin
  if not public.has_role('surveillant') then
    raise exception 'Seule la surveillante planifie les gardes.' using errcode = '42501';
  end if;
  if exists (select 1 from public.absences_personnel where profile_id = p_profile_id and jour = p_jour) then
    raise exception 'Cette personne est absente ce jour-là.' using errcode = 'P0001';
  end if;
  insert into public.gardes (jour, profile_id, type, created_by)
  values (p_jour, p_profile_id, p_type, (select auth.uid()))
  on conflict (jour, profile_id, type) do update set created_by = excluded.created_by
  returning * into v;
  return v;
end;
$fn$;

create or replace function public.annuler_garde(p_garde_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not public.has_role('surveillant') then
    raise exception 'Seule la surveillante planifie les gardes.' using errcode = '42501';
  end if;
  delete from public.gardes where id = p_garde_id;
end;
$fn$;

-- 6 -- Grants ------------------------------------------------------------------------------
revoke execute on function public.entree_stock(uuid, integer, text, date, text) from public, anon;
revoke execute on function public.inventaire_stock(uuid, integer, text) from public, anon;
revoke execute on function public.seuil_stock(uuid, integer) from public, anon;
revoke execute on function public.creer_materiel(text, text, text, text, uuid) from public, anon;
revoke execute on function public.controler_materiel(uuid, text, jsonb, boolean, text, uuid) from public, anon;
revoke execute on function public.remettre_materiel_en_service(uuid, text) from public, anon;
revoke execute on function public.enregistrer_implant(uuid, text, text, text, date, text, text) from public, anon;
revoke execute on function public.enregistrer_prelevement(uuid, text, text, text, text, boolean, text) from public, anon;
revoke execute on function public.planifier_garde(uuid, date, text) from public, anon;
revoke execute on function public.annuler_garde(uuid) from public, anon;
grant execute on function public.entree_stock(uuid, integer, text, date, text) to authenticated;
grant execute on function public.inventaire_stock(uuid, integer, text) to authenticated;
grant execute on function public.seuil_stock(uuid, integer) to authenticated;
grant execute on function public.creer_materiel(text, text, text, text, uuid) to authenticated;
grant execute on function public.controler_materiel(uuid, text, jsonb, boolean, text, uuid) to authenticated;
grant execute on function public.remettre_materiel_en_service(uuid, text) to authenticated;
grant execute on function public.enregistrer_implant(uuid, text, text, text, date, text, text) to authenticated;
grant execute on function public.enregistrer_prelevement(uuid, text, text, text, text, boolean, text) to authenticated;
grant execute on function public.planifier_garde(uuid, date, text) to authenticated;
grant execute on function public.annuler_garde(uuid) to authenticated;
