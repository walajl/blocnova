-- ============================================================================
-- BlocNova 1.8 — priority 1 of the Recommandations (24/11/2026)
--
-- 1. Instruments, needles and blades are counted, and a gap blocks closure
--    until it is resolved.
-- 2. A tray coming back goes through return → prédésinfection → lavage →
--    contrôle → conditionnement before it may be sterilised again.
-- 3. Non-conforming material is « indisponible » until put back in service,
--    which sends it through reprocessing again.
-- 4. Non-conformities are assigned, followed and closed with a corrective action.
-- 5. A cycle can close with its biological indicator still being read: its
--    trays wait in « en attente de libération », never « stérile ».
-- 6. What each acte needs, and the day's preparation against it.
--
-- Every new table: RLS, then `revoke all … from anon, authenticated` (Supabase's
-- default privileges grant everything, TRUNCATE included) and only the read.
-- Every write goes through a function that raises.
-- ============================================================================

-- 0 -- Needles and blades, counted by the existing reconciliation -----------
insert into public.consommables (code, libelle, type, unite) values
  ('AIG-SUT', 'Aiguilles serties de suture', 'aiguille', 'unité'),
  ('LAM-11',  'Lame de bistouri n° 11',      'lame',     'unité'),
  ('LAM-15',  'Lame de bistouri n° 15',      'lame',     'unité'),
  ('LAM-23',  'Lame de bistouri n° 23',      'lame',     'unité')
on conflict (code) do nothing;

-- 1 -- Anomalies become non-conformities ------------------------------------
alter table public.anomalies alter column intervention_id drop not null;
alter table public.anomalies
  add column if not exists boite_id         uuid references public.boites(id) on delete set null,
  add column if not exists cycle_id         uuid references public.cycles_autoclave(id) on delete set null,
  add column if not exists gravite          public.alert_severity not null default 'warning',
  add column if not exists assigne_a        uuid references public.profiles(id),
  add column if not exists echeance         date,
  add column if not exists action_corrective text
    check (action_corrective is null or length(btrim(action_corrective)) between 1 and 1000);

alter table public.anomalies drop constraint if exists anomalies_objet;
alter table public.anomalies add constraint anomalies_objet
  check (intervention_id is not null or boite_id is not null or cycle_id is not null);

create index if not exists idx_anomalies_boite on public.anomalies (boite_id);
create index if not exists idx_anomalies_cycle on public.anomalies (cycle_id);
create index if not exists idx_anomalies_assigne on public.anomalies (assigne_a);

-- The sterilisation agent reads the non-conformities about trays and cycles,
-- never those tied to a case (clinical record).
drop policy if exists anomalies_select_sterilisation on public.anomalies;
create policy anomalies_select_sterilisation on public.anomalies
  for select to authenticated
  using (intervention_id is null and public.has_role('agent_sterilisation'));

/** A non-conformity outside a case: a tray, a cycle. Everyone but the résident. */
create or replace function public.signaler_non_conformite(
  p_categorie   text,
  p_description text,
  p_gravite     public.alert_severity default 'warning',
  p_boite_id    uuid default null,
  p_cycle_id    uuid default null
)
returns public.anomalies
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.anomalies;
begin
  if not public.has_role('chef_service', 'surveillant', 'chirurgien', 'instrumentiste', 'panseur', 'agent_sterilisation') then
    raise exception 'Rôle non autorisé à signaler une non-conformité.' using errcode = '42501';
  end if;
  if p_boite_id is null and p_cycle_id is null then
    raise exception 'Précisez la boîte ou le cycle concerné.' using errcode = '22023';
  end if;
  insert into public.anomalies (categorie, description, declaree_par, gravite, boite_id, cycle_id)
  values (p_categorie, btrim(p_description), (select auth.uid()), p_gravite, p_boite_id, p_cycle_id)
  returning * into v;
  return v;
end;
$fn$;

/** The surveillante or the chef assigns the follow-up, with a deadline. */
create or replace function public.assigner_anomalie(
  p_anomalie_id uuid,
  p_assigne_a   uuid,
  p_echeance    date default null
)
returns public.anomalies
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.anomalies;
begin
  if not public.has_role('chef_service', 'surveillant') then
    raise exception 'Seuls le chef de service et la surveillante assignent le suivi.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_assigne_a and actif) then
    raise exception 'Personne inconnue ou inactive.' using errcode = '22023';
  end if;
  update public.anomalies
     set assigne_a = p_assigne_a, echeance = p_echeance
   where id = p_anomalie_id and resolue_at is null
  returning * into v;
  if v.id is null then
    raise exception 'Non-conformité introuvable ou déjà clôturée.' using errcode = 'P0002';
  end if;
  return v;
end;
$fn$;

/** Closed only with the corrective action taken, by management or the assignee. */
create or replace function public.cloturer_anomalie(
  p_anomalie_id     uuid,
  p_action_corrective text
)
returns public.anomalies
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.anomalies;
  v_moi uuid := (select auth.uid());
begin
  select * into v from public.anomalies where id = p_anomalie_id for update;
  if v.id is null or v.resolue_at is not null then
    raise exception 'Non-conformité introuvable ou déjà clôturée.' using errcode = 'P0002';
  end if;
  if not (public.has_role('chef_service', 'surveillant') or v.assigne_a = v_moi) then
    raise exception 'Seuls la personne chargée du suivi, la surveillante et le chef de service clôturent.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_action_corrective, ''))) = 0 then
    raise exception 'Décrivez l''action corrective avant de clôturer.' using errcode = '22023';
  end if;
  update public.anomalies
     set action_corrective = btrim(p_action_corrective),
         resolution = btrim(p_action_corrective),
         resolue_par = v_moi,
         resolue_at = now()
   where id = p_anomalie_id
  returning * into v;
  return v;
end;
$fn$;

-- 2 -- Instrument counts ------------------------------------------------------
create table if not exists public.comptages_instruments (
  id              uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references public.interventions(id) on delete cascade,
  boite_id        uuid not null references public.boites(id) on delete restrict,
  moment          text not null check (moment in ('initial', 'intermediaire', 'final')),
  instrument_id   uuid not null references public.instruments(id) on delete restrict,
  attendu         integer not null check (attendu >= 0),
  compte          integer not null check (compte >= 0),
  compte_par      uuid not null references public.profiles(id),
  compte_at       timestamptz not null default now()
);
create index if not exists idx_comptages_cas on public.comptages_instruments (intervention_id, boite_id, moment, compte_at);

alter table public.comptages_instruments enable row level security;
drop policy if exists comptages_select on public.comptages_instruments;
create policy comptages_select on public.comptages_instruments
  for select to authenticated using (public.is_care_team());
revoke all on public.comptages_instruments from anon, authenticated;
grant select on public.comptages_instruments to authenticated;

drop trigger if exists audit_comptages_instruments on public.comptages_instruments;
create trigger audit_comptages_instruments
  after insert or update or delete on public.comptages_instruments
  for each row execute function public.audit_trigger();

/**
 * Count one tray's instruments at a moment of the case. Every line of the
 * tray's composition must be counted (an omitted line is not a match). At the
 * final count a gap opens a non-conformity « comptage » that blocks closure;
 * a later final count without gap closes it as « recompte conforme ».
 * Returns the number of lines that do not match.
 */
create or replace function public.compter_boite(
  p_intervention_id uuid,
  p_boite_id        uuid,
  p_moment          text,
  p_lignes          jsonb   -- [{"instrument_id": uuid, "compte": int}]
)
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_moi    uuid := (select auth.uid());
  v_statut public.intervention_status;
  v_ecarts text;
  v_n      integer;
  v_code   text;
begin
  if not public.has_role('instrumentiste', 'panseur', 'surveillant') then
    raise exception 'Rôle non autorisé à compter les instruments.' using errcode = '42501';
  end if;
  if p_moment not in ('initial', 'intermediaire', 'final') then
    raise exception 'Moment de comptage inconnu.' using errcode = '22023';
  end if;
  select statut into v_statut from public.interventions where id = p_intervention_id;
  if v_statut is null then
    raise exception 'Intervention introuvable.' using errcode = 'P0002';
  end if;
  if v_statut in ('terminee', 'annulee') then
    raise exception 'Intervention close : comptage impossible.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.intervention_boites
                  where intervention_id = p_intervention_id and boite_id = p_boite_id) then
    raise exception 'Cette boîte n''est pas associée à l''intervention.' using errcode = 'P0001';
  end if;

  -- Compared against the composition, not the payload: leaving a line out
  -- cannot pass as a clean count.
  select string_agg(i.libelle, ', ' order by i.libelle) into v_ecarts
    from public.boite_instruments bi
    join public.instruments i on i.id = bi.instrument_id
   where bi.boite_id = p_boite_id
     and not exists (select 1 from jsonb_array_elements(coalesce(p_lignes, '[]'::jsonb)) l
                      where (l->>'instrument_id')::uuid = bi.instrument_id
                        and (l->>'compte') is not null);
  if v_ecarts is not null then
    raise exception 'Comptage incomplet, instruments non comptés : %', v_ecarts using errcode = 'P0001';
  end if;

  insert into public.comptages_instruments (intervention_id, boite_id, moment, instrument_id, attendu, compte, compte_par)
  select p_intervention_id, p_boite_id, p_moment, bi.instrument_id, bi.quantite_attendue,
         greatest(0, (l->>'compte')::integer), v_moi
    from public.boite_instruments bi
    join jsonb_array_elements(p_lignes) l on (l->>'instrument_id')::uuid = bi.instrument_id
   where bi.boite_id = p_boite_id;

  select count(*), string_agg(format('%s : attendu %s, compté %s', i.libelle, bi.quantite_attendue,
                                     greatest(0, (l->>'compte')::integer)), ' ; ' order by i.libelle)
    into v_n, v_ecarts
    from public.boite_instruments bi
    join public.instruments i on i.id = bi.instrument_id
    join jsonb_array_elements(p_lignes) l on (l->>'instrument_id')::uuid = bi.instrument_id
   where bi.boite_id = p_boite_id
     and greatest(0, (l->>'compte')::integer) <> bi.quantite_attendue;

  if p_moment = 'final' then
    select code into v_code from public.boites where id = p_boite_id;
    if v_n > 0 then
      insert into public.anomalies (intervention_id, boite_id, categorie, description, declaree_par, gravite)
      values (p_intervention_id, p_boite_id, 'comptage',
              format('Écart au comptage final de la boîte %s — %s', v_code, v_ecarts), v_moi, 'critique');
    else
      update public.anomalies
         set resolution = 'Recompte final conforme.', action_corrective = 'Recompte final conforme.',
             resolue_par = v_moi, resolue_at = now()
       where intervention_id = p_intervention_id and boite_id = p_boite_id
         and categorie = 'comptage' and resolue_at is null;
    end if;
  end if;
  return v_n;
end;
$fn$;

/**
 * Closure gate, extended: every tray of the case has a final count, and no
 * count discrepancy is left open (resolved by a clean recount, or closed with
 * the measures taken: search, X-ray…).
 */
create or replace function public.verifier_cloture(p_intervention_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_sans text;
begin
  perform public.verifier_comptage_reconcilie(p_intervention_id);

  if not exists (
    select 1 from public.checklist_oms
     where intervention_id = p_intervention_id
       and moment = 'sign_out'
       and complete
  ) then
    raise exception 'Checklist OMS de sortie (Sign Out) incomplète : clôture impossible.'
      using errcode = 'P0001';
  end if;

  select string_agg(b.code, ', ' order by b.code) into v_sans
    from public.intervention_boites ib
    join public.boites b on b.id = ib.boite_id
   where ib.intervention_id = p_intervention_id
     and not exists (select 1 from public.comptages_instruments c
                      where c.intervention_id = p_intervention_id and c.boite_id = ib.boite_id
                        and c.moment = 'final');
  if v_sans is not null then
    raise exception 'Comptage final des instruments manquant pour : %. Clôture impossible.', v_sans
      using errcode = 'P0001';
  end if;

  if exists (select 1 from public.anomalies
              where intervention_id = p_intervention_id and categorie = 'comptage' and resolue_at is null) then
    raise exception 'Une discordance de comptage reste ouverte : recomptez ou notez les mesures prises avant de clôturer.'
      using errcode = 'P0001';
  end if;
end;
$fn$;

-- 3 -- Reprocessing and unavailable material --------------------------------
alter table public.boites
  add column if not exists etape_retraitement text
    check (etape_retraitement in ('retour', 'predesinfection', 'lavage', 'controle')),
  add column if not exists motif_indisponibilite text;

create table if not exists public.boite_retraitements (
  id          uuid primary key default gen_random_uuid(),
  boite_id    uuid not null references public.boites(id) on delete cascade,
  etape       text not null check (etape in ('retour', 'predesinfection', 'lavage', 'controle', 'conditionnement')),
  conforme    boolean not null,
  commentaire text check (commentaire is null or length(btrim(commentaire)) <= 1000),
  fait_par    uuid not null references public.profiles(id),
  fait_le     timestamptz not null default now()
);
create index if not exists idx_retraitements_boite on public.boite_retraitements (boite_id, fait_le desc);

alter table public.boite_retraitements enable row level security;
drop policy if exists retraitements_select on public.boite_retraitements;
create policy retraitements_select on public.boite_retraitements
  for select to authenticated using (public.auth_role() is not null);
revoke all on public.boite_retraitements from anon, authenticated;
grant select on public.boite_retraitements to authenticated;

drop trigger if exists audit_boite_retraitements on public.boite_retraitements;
create trigger audit_boite_retraitements
  after insert or update or delete on public.boite_retraitements
  for each row execute function public.audit_trigger();

/**
 * A used tray goes back to « à stériliser » only through the reprocessing
 * steps (etape_retraitement() sets the flag). Maintenance as the database
 * owner (no session user: the demo reset) is not blocked.
 */
create or replace function public.boites_retraitement_requis()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if (select auth.uid()) is not null
     and coalesce(current_setting('blocnova.retraitement', true), '') <> 'ok' then
    raise exception 'Boîte % : retraitement incomplet (prédésinfection, lavage, contrôle, conditionnement) avant la stérilisation.', old.code
      using errcode = 'P0001';
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_boites_retraitement_requis on public.boites;
create trigger trg_boites_retraitement_requis
  before update of statut on public.boites
  for each row
  when (old.statut in ('contamine', 'indisponible') and new.statut = 'a_steriliser')
  execute function public.boites_retraitement_requis();

/**
 * One reprocessing step, in order: retour, prédésinfection, lavage, contrôle,
 * conditionnement. A non-conforming step (missing or damaged instrument, failed
 * wash…) takes the tray out of service and opens a non-conformity. The last
 * step releases it to the autoclave queue.
 */
create or replace function public.etape_retraitement(
  p_boite_id    uuid,
  p_etape       text,
  p_conforme    boolean,
  p_commentaire text default null
)
returns public.boites
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_boite    public.boites;
  v_attendue text;
  v_ordre    constant text[] := array['retour', 'predesinfection', 'lavage', 'controle', 'conditionnement'];
begin
  if p_etape = 'retour' then
    if not public.has_role('agent_sterilisation', 'instrumentiste', 'panseur', 'surveillant') then
      raise exception 'Rôle non autorisé à enregistrer le retour d''une boîte.' using errcode = '42501';
    end if;
  elsif not public.has_role('agent_sterilisation', 'surveillant') then
    raise exception 'Rôle non autorisé à tracer le retraitement.' using errcode = '42501';
  end if;
  if p_etape <> all (v_ordre) then
    raise exception 'Étape inconnue.' using errcode = '22023';
  end if;
  if not p_conforme and length(btrim(coalesce(p_commentaire, ''))) = 0 then
    raise exception 'Décrivez ce qui n''est pas conforme (instrument manquant, endommagé…).' using errcode = '22023';
  end if;

  select * into v_boite from public.boites where id = p_boite_id for update;
  if v_boite.id is null then
    raise exception 'Boîte introuvable.' using errcode = 'P0002';
  end if;
  if v_boite.statut <> 'contamine' then
    raise exception 'Boîte % : le retraitement concerne une boîte revenue d''intervention (statut : %).', v_boite.code, v_boite.statut
      using errcode = 'P0001';
  end if;

  v_attendue := case when v_boite.etape_retraitement is null then 'retour'
                     else v_ordre[array_position(v_ordre, v_boite.etape_retraitement) + 1] end;
  if p_etape <> v_attendue then
    raise exception 'Boîte % : étape attendue « % », pas « % ».', v_boite.code, v_attendue, p_etape
      using errcode = 'P0001';
  end if;

  insert into public.boite_retraitements (boite_id, etape, conforme, commentaire, fait_par)
  values (p_boite_id, p_etape, p_conforme, nullif(btrim(coalesce(p_commentaire, '')), ''), (select auth.uid()));

  if not p_conforme then
    update public.boites
       set statut = 'indisponible', etape_retraitement = null,
           motif_indisponibilite = format('Étape « %s » non conforme : %s', p_etape, btrim(p_commentaire))
     where id = p_boite_id
    returning * into v_boite;
    insert into public.anomalies (boite_id, categorie, description, declaree_par, gravite)
    values (p_boite_id, 'materiel', format('Boîte %s, étape « %s » : %s', v_boite.code, p_etape, btrim(p_commentaire)),
            (select auth.uid()), 'warning');
  elsif p_etape = 'conditionnement' then
    perform set_config('blocnova.retraitement', 'ok', true);
    update public.boites set statut = 'a_steriliser', etape_retraitement = null
     where id = p_boite_id
    returning * into v_boite;
    perform set_config('blocnova.retraitement', '', true);
  else
    update public.boites set etape_retraitement = p_etape where id = p_boite_id returning * into v_boite;
  end if;
  return v_boite;
end;
$fn$;

/** Take a tray out of service, with its reason; opens a non-conformity. */
create or replace function public.bloquer_boite(p_boite_id uuid, p_motif text)
returns public.boites
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.boites;
begin
  if not public.has_role('agent_sterilisation', 'instrumentiste', 'panseur', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à bloquer une boîte.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motif, ''))) = 0 then
    raise exception 'Le motif est obligatoire.' using errcode = '22023';
  end if;
  update public.boites
     set statut = 'indisponible', etape_retraitement = null, motif_indisponibilite = btrim(p_motif)
   where id = p_boite_id and statut not in ('en_cours_sterilisation', 'indisponible')
  returning * into v;
  if v.id is null then
    raise exception 'Boîte introuvable, déjà indisponible, ou dans un cycle en cours.' using errcode = 'P0001';
  end if;
  insert into public.anomalies (boite_id, categorie, description, declaree_par, gravite)
  values (p_boite_id, 'materiel', format('Boîte %s mise hors service : %s', v.code, btrim(p_motif)), (select auth.uid()), 'warning');
  return v;
end;
$fn$;

/**
 * Back in service after repair or replacement: the tray restarts the whole
 * reprocessing circuit (it never jumps to sterile), and its open material
 * non-conformities are closed with what was done.
 */
create or replace function public.remettre_en_service(p_boite_id uuid, p_commentaire text)
returns public.boites
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.boites;
begin
  if not public.has_role('agent_sterilisation', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à remettre une boîte en service.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_commentaire, ''))) = 0 then
    raise exception 'Notez ce qui a été fait (réparation, remplacement…).' using errcode = '22023';
  end if;
  update public.boites
     set statut = 'contamine', etape_retraitement = null, motif_indisponibilite = null
   where id = p_boite_id and statut = 'indisponible'
  returning * into v;
  if v.id is null then
    raise exception 'Seule une boîte indisponible se remet en service.' using errcode = 'P0001';
  end if;
  update public.anomalies
     set resolution = btrim(p_commentaire), action_corrective = btrim(p_commentaire),
         resolue_par = (select auth.uid()), resolue_at = now()
   where boite_id = p_boite_id and categorie = 'materiel' and resolue_at is null and intervention_id is null;
  return v;
end;
$fn$;

-- 4 -- Biological indicator read later ---------------------------------------
alter table public.cycles_autoclave
  add column if not exists bi_statut text check (bi_statut in ('en_attente', 'conforme', 'non_conforme'));

/**
 * Close a cycle whose biological indicator is still incubating. Physico-
 * chimique not conforming: the cycle fails as before. Conforming: the trays
 * wait « en attente de libération »; they are not sterile, cannot be scanned
 * into a case, and get their expiry only when the indicator is read.
 */
create or replace function public.cloturer_cycle_attente_bi(
  p_cycle_id    uuid,
  p_physico     boolean,
  p_temperature numeric default null,
  p_pression    numeric default null,
  p_commentaire text default null
)
returns public.cycles_autoclave
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.cycles_autoclave;
begin
  if not public.has_role('agent_sterilisation', 'surveillant') then
    raise exception 'Rôle non autorisé à clôturer un cycle.' using errcode = '42501';
  end if;
  select * into v from public.cycles_autoclave where id = p_cycle_id for update;
  if v.id is null then
    raise exception 'Cycle introuvable.' using errcode = 'P0002';
  end if;
  if v.statut <> 'en_cours' then
    return v;
  end if;

  update public.cycles_autoclave
     set fin = now(),
         statut = case when coalesce(p_physico, false) then 'termine' else 'echec' end::public.cycle_status,
         validation_physico_chimique = p_physico,
         test_biologique = null,
         bi_statut = case when coalesce(p_physico, false) then 'en_attente' end,
         temperature_c = p_temperature, pression_bar = p_pression, commentaire = p_commentaire
   where id = p_cycle_id
  returning * into v;

  if coalesce(p_physico, false) then
    update public.boites b
       set statut = 'en_attente_liberation', date_sterilisation = now(), date_expiration = null,
           cycle_count = b.cycle_count + 1
     where b.id in (select cb.boite_id from public.cycle_boites cb where cb.cycle_id = p_cycle_id);
  else
    update public.boites set statut = 'contamine'
     where id in (select cb.boite_id from public.cycle_boites cb where cb.cycle_id = p_cycle_id);
  end if;
  return v;
end;
$fn$;

/**
 * Read the indicator. Conforming: the cycle's waiting trays become sterile,
 * expiry counted from the end of the cycle. Not conforming: the cycle fails,
 * its trays go back to reprocessing, a critical non-conformity is opened and
 * the surveillante is alerted. No tray was released, so no patient was exposed.
 */
create or replace function public.lire_indicateur_biologique(
  p_cycle_id    uuid,
  p_conforme    boolean,
  p_commentaire text default null
)
returns public.cycles_autoclave
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.cycles_autoclave;
  v_code text;
begin
  if not public.has_role('agent_sterilisation', 'surveillant') then
    raise exception 'Rôle non autorisé à lire l''indicateur biologique.' using errcode = '42501';
  end if;
  select * into v from public.cycles_autoclave where id = p_cycle_id for update;
  if v.id is null or v.bi_statut is distinct from 'en_attente' then
    raise exception 'Aucun indicateur biologique en attente de lecture pour ce cycle.' using errcode = 'P0001';
  end if;

  if p_conforme then
    update public.cycles_autoclave set bi_statut = 'conforme', test_biologique = true
     where id = p_cycle_id returning * into v;
    update public.boites b
       set statut = 'sterile', date_expiration = v.fin + public.duree_validite_sterilisation()
     where b.statut = 'en_attente_liberation'
       and b.id in (select cb.boite_id from public.cycle_boites cb where cb.cycle_id = p_cycle_id);
  else
    update public.cycles_autoclave
       set bi_statut = 'non_conforme', test_biologique = false, statut = 'echec',
           commentaire = coalesce(nullif(btrim(coalesce(p_commentaire, '')), ''), 'Indicateur biologique non conforme.')
     where id = p_cycle_id returning * into v;
    update public.boites set statut = 'contamine', date_expiration = null
     where statut = 'en_attente_liberation'
       and id in (select cb.boite_id from public.cycle_boites cb where cb.cycle_id = p_cycle_id);
    select a.code into v_code from public.autoclaves a where a.id = v.autoclave_id;
    insert into public.anomalies (cycle_id, categorie, description, declaree_par, gravite)
    values (p_cycle_id, 'sterilite', format('Indicateur biologique non conforme, cycle C-%s (%s) : boîtes renvoyées au retraitement.', v.numero, v_code),
            (select auth.uid()), 'critique');
    insert into public.alertes (emetteur_id, destinataire_role, severite, message)
    values ((select auth.uid()), 'surveillant', 'critique',
            format('Cycle C-%s : indicateur biologique non conforme. Aucune boîte libérée, retraitement en cours.', v.numero));
  end if;
  return v;
end;
$fn$;

-- 5 -- What each acte needs, and the day's preparation -----------------------
create table if not exists public.acte_besoins (
  acte_id    uuid not null references public.actes(id) on delete cascade,
  type_boite text not null check (length(btrim(type_boite)) between 1 and 20),
  quantite   integer not null default 1 check (quantite between 1 and 10),
  primary key (acte_id, type_boite)
);
alter table public.acte_besoins enable row level security;
drop policy if exists acte_besoins_select on public.acte_besoins;
create policy acte_besoins_select on public.acte_besoins
  for select to authenticated using (public.auth_role() is not null);
drop policy if exists acte_besoins_write on public.acte_besoins;
create policy acte_besoins_write on public.acte_besoins
  for all to authenticated
  using (public.has_role('chef_service', 'surveillant'))
  with check (public.has_role('chef_service', 'surveillant'));
revoke all on public.acte_besoins from anon, authenticated;
grant select, insert, update, delete on public.acte_besoins to authenticated;

-- Pre-filled from what each acte actually used: the tray types scanned into
-- its past cases. The surveillante corrects it.
insert into public.acte_besoins (acte_id, type_boite, quantite)
select i.acte_id, b.type, 1
  from public.intervention_boites ib
  join public.interventions i on i.id = ib.intervention_id
  join public.boites b on b.id = ib.boite_id
 where b.type is not null
 group by i.acte_id, b.type
on conflict do nothing;

-- Actes never scanned: the tray type of their speciality.
insert into public.acte_besoins (acte_id, type_boite, quantite)
select a.id, t.type_boite, 1
  from public.actes a
  join (values ('Orthopédie', 'ORT'), ('Chirurgie viscérale', 'VIS'), ('Urologie', 'URO'),
               ('Chirurgie cardiaque', 'CAR'), ('Gynécologie', 'GYN'), ('Chirurgie générale', 'GEN')) t(specialite, type_boite)
    on t.specialite = a.specialite
 where not exists (select 1 from public.acte_besoins ab where ab.acte_id = a.id)
on conflict do nothing;

/**
 * The preparation of one day, case by case: the tray types its acte needs,
 * how many are already associated, how many sterile, unexpired ones of that
 * type wait in the réserve. Definer and without patient: the sterilisation
 * agent plans tomorrow's trays from it.
 */
create or replace function public.preparation_jour(p_jour date)
returns table (
  intervention_id uuid,
  numero          bigint,
  debut           timestamptz,
  salle           text,
  acte            text,
  type_boite      text,
  quantite        integer,
  associees       integer,
  disponibles     integer
)
language sql
stable
security definer
set search_path = ''
as $fn$
  select i.id, i.numero, i.date_prevue, coalesce(s.nom, s.code), a.libelle,
         ab.type_boite, ab.quantite,
         (select count(*)::integer from public.intervention_boites ib
            join public.boites b on b.id = ib.boite_id
           where ib.intervention_id = i.id and b.type = ab.type_boite),
         (select count(*)::integer from public.boites b
           where b.type = ab.type_boite and b.statut = 'sterile'
             and (b.date_expiration is null or b.date_expiration > now()))
    from public.interventions i
    join public.actes a on a.id = i.acte_id
    join public.acte_besoins ab on ab.acte_id = i.acte_id
    left join public.salles s on s.id = i.salle_id
   where public.auth_role() is not null
     and (i.date_prevue at time zone 'Africa/Tunis')::date = p_jour
     and i.statut not in ('annulee', 'terminee')
   order by i.date_prevue, ab.type_boite
$fn$;

-- 6 -- Grants ------------------------------------------------------------------
revoke execute on function public.signaler_non_conformite(text, text, public.alert_severity, uuid, uuid) from public, anon;
revoke execute on function public.assigner_anomalie(uuid, uuid, date) from public, anon;
revoke execute on function public.cloturer_anomalie(uuid, text) from public, anon;
revoke execute on function public.compter_boite(uuid, uuid, text, jsonb) from public, anon;
revoke execute on function public.etape_retraitement(uuid, text, boolean, text) from public, anon;
revoke execute on function public.bloquer_boite(uuid, text) from public, anon;
revoke execute on function public.remettre_en_service(uuid, text) from public, anon;
revoke execute on function public.cloturer_cycle_attente_bi(uuid, boolean, numeric, numeric, text) from public, anon;
revoke execute on function public.lire_indicateur_biologique(uuid, boolean, text) from public, anon;
revoke execute on function public.preparation_jour(date) from public, anon;
grant execute on function public.signaler_non_conformite(text, text, public.alert_severity, uuid, uuid) to authenticated;
grant execute on function public.assigner_anomalie(uuid, uuid, date) to authenticated;
grant execute on function public.cloturer_anomalie(uuid, text) to authenticated;
grant execute on function public.compter_boite(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.etape_retraitement(uuid, text, boolean, text) to authenticated;
grant execute on function public.bloquer_boite(uuid, text) to authenticated;
grant execute on function public.remettre_en_service(uuid, text) to authenticated;
grant execute on function public.cloturer_cycle_attente_bi(uuid, boolean, numeric, numeric, text) to authenticated;
grant execute on function public.lire_indicateur_biologique(uuid, boolean, text) to authenticated;
grant execute on function public.preparation_jour(date) to authenticated;

-- 7 -- A closed cycle's verdict stays final, with one exception --------------
-- The biological indicator incubates for hours: a cycle closed « en attente »
-- gets its verdict once, when the indicator is read, and never again.
create or replace function public.guard_verdict_cycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if old.bi_statut = 'en_attente'
     and new.bi_statut in ('conforme', 'non_conforme')
     and old.test_biologique is null
     and new.validation_physico_chimique is not distinct from old.validation_physico_chimique then
    return new;
  end if;

  if old.statut in ('termine', 'echec')
     and (new.statut is distinct from old.statut
          or new.test_biologique is distinct from old.test_biologique
          or new.validation_physico_chimique is distinct from old.validation_physico_chimique
          or new.bi_statut is distinct from old.bi_statut) then
    raise exception
      'Le verdict d''un cycle clôturé (%) ne peut plus être modifié.', old.statut
      using errcode = '42501';
  end if;

  return new;
end;
$fn$;
