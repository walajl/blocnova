-- ============================================================================
-- BlocNova — row level security
--
-- The clinical confidentiality boundary is enforced here, not in the UI.
-- Hiding a navigation link is a courtesy; this is the control. An
-- agent_sterilisation holds no SELECT policy on patients, interventions or
-- comptes_rendus, so those tables return zero rows for them even when queried
-- directly through the REST API with a valid token.
-- ============================================================================

/** The five profiles involved in patient care. Excludes agent_sterilisation. */
create or replace function public.is_care_team()
returns boolean language sql stable set search_path = ''
as $fn$
  select public.has_role(
    'chef_service', 'surveillant', 'chirurgien', 'instrumentiste', 'panseur'
  );
$fn$;

/** Staff who may administer the service. */
create or replace function public.is_admin()
returns boolean language sql stable set search_path = ''
as $fn$
  select public.has_role('chef_service', 'surveillant');
$fn$;

grant execute on function public.is_care_team() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- There is no public sign-up: staff accounts are provisioned by an
-- administrator, so the anonymous role needs no reach into clinical data.
revoke all on all tables in schema public from anon;

-- ----------------------------------------------------------------------------
-- Enable and FORCE on every table. FORCE matters: without it the table owner
-- silently bypasses every policy below, which would let the pgTAP isolation
-- tests pass while a privileged connection still read everything.
-- ----------------------------------------------------------------------------
do $mig$
declare t text;
begin
  foreach t in array array[
    'services', 'profiles', 'salles', 'patients', 'actes',
    'instruments', 'boites', 'boite_instruments', 'boite_verifications',
    'boite_verification_lignes', 'autoclaves', 'cycles_autoclave', 'cycle_boites',
    'interventions', 'intervention_boites', 'consommables',
    'intervention_consommables', 'intervention_consommations', 'checklists_securite',
    'alertes', 'comptes_rendus', 'ai_suggestions'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force  row level security', t);
  end loop;
end;
$mig$;

-- audit_logs is deliberately ENABLE without FORCE: the append-only trigger runs
-- SECURITY DEFINER as the table owner and must be able to write, while no
-- user-facing INSERT policy exists, so staff can never forge an audit entry.
alter table public.audit_logs enable row level security;

-- ============================ Identity & structure ==========================

-- Staff directory is readable by all authenticated users: rotas, assignments and
-- alert routing all need to resolve a name to a person.
create policy profiles_select on public.profiles
  for select to authenticated using (public.auth_role() is not null);
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy profiles_admin_write on public.profiles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- GoTrue reads roles through the access-token hook.
create policy profiles_auth_admin_read on public.profiles
  for select to supabase_auth_admin using (true);

create policy services_select on public.services
  for select to authenticated using (public.auth_role() is not null);
create policy services_write on public.services
  for all to authenticated
  using (public.has_role('chef_service')) with check (public.has_role('chef_service'));

create policy salles_select on public.salles
  for select to authenticated using (public.auth_role() is not null);
create policy salles_write on public.salles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------- PATIENTS -----------------------------------
-- The boundary the specification names explicitly.
create policy patients_select_care_team on public.patients
  for select to authenticated using (public.is_care_team());
create policy patients_write_admin on public.patients
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Procedure catalogue carries no patient data; the CSSD needs it to know which
-- trays a given acte requires.
create policy actes_select on public.actes
  for select to authenticated using (public.auth_role() is not null);
create policy actes_write on public.actes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ============================== Sterilisation ===============================
-- The tray world is fully available to agent_sterilisation, and readable by
-- clinical staff who must confirm sterility before opening a tray.

create policy instruments_select on public.instruments
  for select to authenticated using (public.auth_role() is not null);
create policy instruments_write on public.instruments
  for all to authenticated
  using (public.has_role('agent_sterilisation', 'surveillant', 'chef_service'))
  with check (public.has_role('agent_sterilisation', 'surveillant', 'chef_service'));

create policy boites_select on public.boites
  for select to authenticated using (public.auth_role() is not null);
create policy boites_write on public.boites
  for all to authenticated
  using (public.has_role('agent_sterilisation', 'surveillant', 'chef_service'))
  with check (public.has_role('agent_sterilisation', 'surveillant', 'chef_service'));

create policy boite_instruments_select on public.boite_instruments
  for select to authenticated using (public.auth_role() is not null);
create policy boite_instruments_write on public.boite_instruments
  for all to authenticated
  using (public.has_role('agent_sterilisation', 'surveillant', 'chef_service'))
  with check (public.has_role('agent_sterilisation', 'surveillant', 'chef_service'));

-- Instrumentistes verify trays before and after an intervention, so they write
-- here too: the verification matrix is shared between CSSD and theatre.
create policy boite_verifications_select on public.boite_verifications
  for select to authenticated using (public.auth_role() is not null);
create policy boite_verifications_write on public.boite_verifications
  for all to authenticated
  using (public.has_role('agent_sterilisation', 'instrumentiste', 'surveillant', 'chef_service'))
  with check (public.has_role('agent_sterilisation', 'instrumentiste', 'surveillant', 'chef_service'));

create policy boite_verification_lignes_select on public.boite_verification_lignes
  for select to authenticated using (public.auth_role() is not null);
create policy boite_verification_lignes_write on public.boite_verification_lignes
  for all to authenticated
  using (public.has_role('agent_sterilisation', 'instrumentiste', 'surveillant', 'chef_service'))
  with check (public.has_role('agent_sterilisation', 'instrumentiste', 'surveillant', 'chef_service'));

create policy autoclaves_select on public.autoclaves
  for select to authenticated using (public.auth_role() is not null);
create policy autoclaves_write on public.autoclaves
  for all to authenticated
  using (public.has_role('agent_sterilisation', 'surveillant', 'chef_service'))
  with check (public.has_role('agent_sterilisation', 'surveillant', 'chef_service'));

create policy cycles_select on public.cycles_autoclave
  for select to authenticated using (public.auth_role() is not null);
create policy cycles_write on public.cycles_autoclave
  for all to authenticated
  using (public.has_role('agent_sterilisation', 'surveillant', 'chef_service'))
  with check (public.has_role('agent_sterilisation', 'surveillant', 'chef_service'));

create policy cycle_boites_select on public.cycle_boites
  for select to authenticated using (public.auth_role() is not null);
create policy cycle_boites_write on public.cycle_boites
  for all to authenticated
  using (public.has_role('agent_sterilisation', 'surveillant', 'chef_service'))
  with check (public.has_role('agent_sterilisation', 'surveillant', 'chef_service'));

-- ============================== Operative data ==============================
-- Everything below is care-team only. An agent_sterilisation learns that a tray
-- is 'en_utilisation' from boites.statut, and never which patient it was used on.

create policy interventions_select on public.interventions
  for select to authenticated using (public.is_care_team());
create policy interventions_write_admin on public.interventions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy interventions_update_team on public.interventions
  for update to authenticated
  using (public.has_role('chirurgien', 'instrumentiste', 'panseur'))
  with check (public.has_role('chirurgien', 'instrumentiste', 'panseur'));

create policy intervention_boites_select on public.intervention_boites
  for select to authenticated using (public.is_care_team());
create policy intervention_boites_write on public.intervention_boites
  for all to authenticated
  using (public.has_role('instrumentiste', 'surveillant', 'chef_service'))
  with check (public.has_role('instrumentiste', 'surveillant', 'chef_service'));

create policy consommables_select on public.consommables
  for select to authenticated using (public.auth_role() is not null);
create policy consommables_write on public.consommables
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy intervention_consommables_select on public.intervention_consommables
  for select to authenticated using (public.is_care_team());
create policy intervention_consommables_write on public.intervention_consommables
  for all to authenticated
  using (public.has_role('panseur', 'instrumentiste', 'surveillant', 'chef_service'))
  with check (public.has_role('panseur', 'instrumentiste', 'surveillant', 'chef_service'));

-- Append-only by policy as well as by design: no UPDATE or DELETE policy exists,
-- so a logged consumption cannot be rewritten or quietly removed.
create policy intervention_consommations_select on public.intervention_consommations
  for select to authenticated using (public.is_care_team());
create policy intervention_consommations_insert on public.intervention_consommations
  for insert to authenticated
  with check (public.has_role('panseur', 'instrumentiste', 'surveillant', 'chef_service'));

create policy checklists_select on public.checklists_securite
  for select to authenticated using (public.is_care_team());
create policy checklists_write on public.checklists_securite
  for all to authenticated using (public.is_care_team()) with check (public.is_care_team());

create policy alertes_select on public.alertes
  for select to authenticated using (public.is_care_team());
create policy alertes_write on public.alertes
  for all to authenticated using (public.is_care_team()) with check (public.is_care_team());

create policy comptes_rendus_select on public.comptes_rendus
  for select to authenticated using (public.is_care_team());
create policy comptes_rendus_write on public.comptes_rendus
  for all to authenticated
  using (public.has_role('chirurgien', 'surveillant', 'chef_service'))
  with check (public.has_role('chirurgien', 'surveillant', 'chef_service'));

create policy ai_suggestions_select on public.ai_suggestions
  for select to authenticated using (public.is_care_team());
create policy ai_suggestions_write on public.ai_suggestions
  for all to authenticated using (public.is_care_team()) with check (public.is_care_team());

-- Traçabilité is reviewed by management, never edited by anyone.
create policy audit_logs_select on public.audit_logs
  for select to authenticated using (public.is_admin());
