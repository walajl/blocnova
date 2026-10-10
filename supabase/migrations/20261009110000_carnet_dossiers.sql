-- ============================================================================
-- BlocNova — carnet du 09/10 : compte rendu opératoire, dossier patient,
-- tracé d'autoclave
--
-- 1. « Interface chirurgien : une partie compte rendu, à part du compte rendu du
--    bloc, où il écrit ce qui s'est passé pendant l'opération, exactement, et le
--    signe de son nom. » Le compte rendu du bloc reste assemblé du dossier ;
--    celui-ci est le récit du chirurgien, signé, puis intangible.
-- 2. « Programme opératoire, chef de service et surveillante : un bouton pour
--    ajouter les patients et leur dossier, et une partie où l'on photographie
--    le dossier : analyses et imagerie. »
-- 3. « Après chaque cycle d'autoclave, on met le tracé de stérilisation dans
--    l'application. »
--
-- Les photos vivent dans la base, pas dans un service de fichiers : le serveur
-- de l'hôpital n'en a pas, et la base porte déjà les règles d'accès (RLS) et la
-- sauvegarde. Elles arrivent compressées par l'appareil (JPEG, 1 600 px), au
-- plus 2 Mo ; un PDF passe tel quel sous la même limite. Ajout seul : une
-- pièce versée au dossier ne se remplace pas, on en ajoute une autre.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Le compte rendu opératoire du chirurgien
-- ----------------------------------------------------------------------------
create table if not exists public.comptes_rendus_operatoires (
  intervention_id uuid primary key references public.interventions(id) on delete cascade,
  texte           text not null check (length(btrim(texte)) between 20 and 20000),
  chirurgien_id   uuid not null references public.profiles(id),
  signe_at        timestamptz not null default now()
);
create index if not exists idx_cro_chirurgien on public.comptes_rendus_operatoires (chirurgien_id);

alter table public.comptes_rendus_operatoires enable row level security;
alter table public.comptes_rendus_operatoires force row level security;
drop policy if exists cro_select on public.comptes_rendus_operatoires;
create policy cro_select on public.comptes_rendus_operatoires
  for select to authenticated using (public.is_care_team());

create or replace function public.signer_compte_rendu_operatoire(p_intervention_id uuid, p_texte text)
returns public.comptes_rendus_operatoires
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_auteur uuid := (select auth.uid());
  v_texte  text := btrim(coalesce(p_texte, ''));
  v_row    public.comptes_rendus_operatoires;
begin
  if not public.has_role('chirurgien') then
    raise exception 'Seul le chirurgien de l''intervention rédige son compte rendu opératoire.'
      using errcode = '42501';
  end if;
  if not exists (select 1 from public.interventions
                  where id = p_intervention_id and chirurgien_id = v_auteur) then
    raise exception 'Ce compte rendu porte sur l''acte d''un autre chirurgien.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.interventions
                  where id = p_intervention_id and statut in ('en_cours', 'terminee')) then
    raise exception 'L''intervention n''a pas commencé : rien à rapporter encore.' using errcode = 'P0001';
  end if;
  if length(v_texte) < 20 then
    raise exception 'Le compte rendu est trop court : décrivez le déroulement de l''intervention.'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from public.comptes_rendus_operatoires where intervention_id = p_intervention_id) then
    raise exception 'Compte rendu opératoire déjà signé : il ne se réécrit pas.' using errcode = 'P0001';
  end if;

  insert into public.comptes_rendus_operatoires (intervention_id, texte, chirurgien_id)
  values (p_intervention_id, v_texte, v_auteur)
  returning * into v_row;
  return v_row;
end;
$fn$;
revoke execute on function public.signer_compte_rendu_operatoire(uuid, text) from public, anon;
grant execute on function public.signer_compte_rendu_operatoire(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Ajouter un patient, et son dossier en photos
-- ----------------------------------------------------------------------------
create or replace function public.creer_patient(
  p_mrn            text,
  p_nom            text,
  p_prenom         text,
  p_date_naissance date,
  p_sexe           text,
  p_allergies      text[] default '{}'
)
returns public.patients
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_row public.patients;
begin
  if not public.has_role('chef_service', 'surveillant') then
    raise exception 'Seuls le chef de service et la surveillante ajoutent un patient.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_mrn, '')) = '' or btrim(coalesce(p_nom, '')) = '' or btrim(coalesce(p_prenom, '')) = '' then
    raise exception 'Le numéro de dossier, le nom et le prénom sont obligatoires.' using errcode = 'P0001';
  end if;
  if p_sexe is not null and p_sexe not in ('M', 'F') then
    raise exception 'Sexe : M ou F.' using errcode = 'P0001';
  end if;
  if p_date_naissance is not null and (p_date_naissance > current_date or p_date_naissance < date '1900-01-01') then
    raise exception 'Date de naissance impossible.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.patients where mrn = btrim(p_mrn)) then
    raise exception 'Un patient porte déjà le numéro de dossier %.', btrim(p_mrn) using errcode = '23505';
  end if;

  insert into public.patients (mrn, nom, prenom, date_naissance, sexe, allergies)
  values (btrim(p_mrn), upper(btrim(p_nom)), btrim(p_prenom), p_date_naissance, p_sexe,
          coalesce((select array_agg(btrim(a)) from unnest(p_allergies) a where btrim(a) <> ''), '{}'))
  returning * into v_row;
  return v_row;
end;
$fn$;
revoke execute on function public.creer_patient(text, text, text, date, text, text[]) from public, anon;
grant execute on function public.creer_patient(text, text, text, date, text, text[]) to authenticated;

create table if not exists public.documents_patient (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null references public.patients(id) on delete cascade,
  type        text not null check (type in ('analyse', 'imagerie', 'autre')),
  libelle     text check (length(libelle) <= 200),
  mime        text not null check (mime in ('image/jpeg', 'image/png', 'application/pdf')),
  contenu     text not null check (length(contenu) <= 2800000), -- base64, 2 Mo
  taille      integer not null,
  created_by  uuid not null references public.profiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists idx_documents_patient on public.documents_patient (patient_id, created_at desc);
create index if not exists idx_documents_patient_auteur on public.documents_patient (created_by);

alter table public.documents_patient enable row level security;
alter table public.documents_patient force row level security;
drop policy if exists documents_patient_select on public.documents_patient;
create policy documents_patient_select on public.documents_patient
  for select to authenticated using (public.is_care_team());

create or replace function public.ajouter_document_patient(
  p_patient_id uuid,
  p_type       text,
  p_libelle    text,
  p_mime       text,
  p_contenu    text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_id uuid;
begin
  if not public.has_role('chef_service', 'surveillant') then
    raise exception 'Seuls le chef de service et la surveillante versent une pièce au dossier.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.patients where id = p_patient_id) then
    raise exception 'Patient introuvable.' using errcode = 'P0002';
  end if;
  if p_contenu is null or length(p_contenu) = 0 then
    raise exception 'Pièce vide.' using errcode = 'P0001';
  end if;
  if length(p_contenu) > 2800000 then
    raise exception 'Pièce trop lourde (2 Mo au plus).' using errcode = 'P0001';
  end if;

  insert into public.documents_patient (patient_id, type, libelle, mime, contenu, taille, created_by)
  values (p_patient_id, p_type, nullif(btrim(coalesce(p_libelle, '')), ''), p_mime, p_contenu,
          (length(p_contenu) * 3) / 4, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$fn$;
revoke execute on function public.ajouter_document_patient(uuid, text, text, text, text) from public, anon;
grant execute on function public.ajouter_document_patient(uuid, text, text, text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Le tracé d'un cycle d'autoclave
-- ----------------------------------------------------------------------------
create table if not exists public.traces_cycle (
  id          uuid primary key default gen_random_uuid(),
  cycle_id    uuid not null references public.cycles_autoclave(id) on delete cascade,
  mime        text not null check (mime in ('image/jpeg', 'image/png', 'application/pdf')),
  contenu     text not null check (length(contenu) <= 2800000),
  taille      integer not null,
  created_by  uuid not null references public.profiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists idx_traces_cycle on public.traces_cycle (cycle_id);
create index if not exists idx_traces_cycle_auteur on public.traces_cycle (created_by);

alter table public.traces_cycle enable row level security;
alter table public.traces_cycle force row level security;
drop policy if exists traces_cycle_select on public.traces_cycle;
create policy traces_cycle_select on public.traces_cycle
  for select to authenticated using (public.auth_role() is not null);

create or replace function public.joindre_trace_cycle(p_cycle_id uuid, p_mime text, p_contenu text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_id uuid;
begin
  if not public.has_role('agent_sterilisation', 'surveillant') then
    raise exception 'Seuls ceux qui conduisent les cycles en joignent le tracé.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.cycles_autoclave where id = p_cycle_id) then
    raise exception 'Cycle introuvable.' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.cycles_autoclave where id = p_cycle_id and statut = 'en_cours') then
    raise exception 'Le cycle tourne encore : le tracé se joint une fois le cycle clos.' using errcode = 'P0001';
  end if;
  if p_contenu is null or length(p_contenu) = 0 or length(p_contenu) > 2800000 then
    raise exception 'Tracé vide ou trop lourd (2 Mo au plus).' using errcode = 'P0001';
  end if;

  insert into public.traces_cycle (cycle_id, mime, contenu, taille, created_by)
  values (p_cycle_id, p_mime, p_contenu, (length(p_contenu) * 3) / 4, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$fn$;
revoke execute on function public.joindre_trace_cycle(uuid, text, text) from public, anon;
grant execute on function public.joindre_trace_cycle(uuid, text, text) to authenticated;
