-- ============================================================================
-- BlocNova — reconnaissance d'instruments par photo, hors ligne (carnet, point 5)
--
-- « Scanner la boîte, l'IA détecte les instruments », gratuit et sans internet.
-- Le modèle (MobileNetV3-Small, Apache-2.0) tourne dans le navigateur et
-- transforme une photo en 1 024 nombres : son « empreinte ». La base ne garde
-- que ces nombres, jamais la photo. Reconnaître, c'est chercher l'empreinte
-- apprise la plus proche ; l'hôpital enseigne donc ses propres instruments,
-- trois à cinq photos chacun.
--
-- Portée, dite telle quelle à l'écran : un instrument par photo, l'IA propose,
-- l'agent confirme. Rien n'entre dans la composition d'une boîte sans ce geste.
-- ============================================================================

create table if not exists public.instrument_empreintes (
  id            uuid primary key default gen_random_uuid(),
  instrument_id uuid not null references public.instruments(id) on delete cascade,
  -- Sortie du modèle nommé à côté ; deux modèles ne se comparent pas.
  vecteur       real[] not null check (array_ndims(vecteur) = 1 and array_length(vecteur, 1) = 1024),
  modele        text not null check (length(btrim(modele)) between 1 and 80),
  created_by    uuid not null references public.profiles(id),
  created_at    timestamptz not null default now()
);

create index if not exists idx_instrument_empreintes_instrument on public.instrument_empreintes (instrument_id);
create index if not exists idx_instrument_empreintes_created_by on public.instrument_empreintes (created_by);

alter table public.instrument_empreintes enable row level security;
alter table public.instrument_empreintes force row level security;

-- Lecture par tout le personnel connecté, comme le catalogue des instruments ;
-- aucune écriture directe : tout passe par les fonctions ci-dessous. Pas de
-- déclencheur d'audit : il recopierait 1 024 nombres par ligne dans le journal,
-- et `created_by` dit déjà qui a appris quoi.
drop policy if exists instrument_empreintes_select on public.instrument_empreintes;
create policy instrument_empreintes_select on public.instrument_empreintes
  for select to authenticated using (public.auth_role() is not null);

-- ----------------------------------------------------------------------------
-- 1. Apprendre : une photo de plus pour un instrument.
-- ----------------------------------------------------------------------------
create or replace function public.enregistrer_empreinte(
  p_instrument_id uuid,
  p_vecteur       real[],
  p_modele        text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_modele text := btrim(coalesce(p_modele, ''));
  v_id     uuid;
begin
  if not public.has_role('agent_sterilisation', 'surveillant') then
    raise exception 'Apprendre un instrument revient à la stérilisation.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.instruments where id = p_instrument_id) then
    raise exception 'Instrument introuvable.' using errcode = 'P0002';
  end if;
  if v_modele = '' or length(v_modele) > 80 then
    raise exception 'Modèle non précisé.' using errcode = 'P0001';
  end if;
  -- Une empreinte abîmée fausserait toutes les comparaisons suivantes.
  if p_vecteur is null
     or array_ndims(p_vecteur) is distinct from 1
     or array_length(p_vecteur, 1) is distinct from 1024
     or array_position(p_vecteur, null::real) is not null
     or 'NaN'::real = any (p_vecteur)
     or 'Infinity'::real = any (p_vecteur)
     or '-Infinity'::real = any (p_vecteur) then
    raise exception 'Empreinte invalide : 1 024 nombres attendus.' using errcode = 'P0001';
  end if;
  -- Borne : au-delà, les photos n'apprennent plus rien et la liste, que chaque
  -- poste télécharge en entier, ne fait que grossir.
  if (select count(*) from public.instrument_empreintes
       where instrument_id = p_instrument_id and modele = v_modele) >= 30 then
    raise exception 'Trente photos au plus par instrument : oubliez les anciennes pour en apprendre d''autres.'
      using errcode = 'P0001';
  end if;

  insert into public.instrument_empreintes (instrument_id, vecteur, modele, created_by)
  values (p_instrument_id, p_vecteur, v_modele, (select auth.uid()))
  returning id into v_id;

  return v_id;
end;
$fn$;

revoke execute on function public.enregistrer_empreinte(uuid, real[], text) from public, anon;
grant execute on function public.enregistrer_empreinte(uuid, real[], text) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Oublier : une photo mal prise, ou prise pour le mauvais instrument,
--    tromperait la reconnaissance tant qu'elle reste. On repart de zéro pour
--    cet instrument.
-- ----------------------------------------------------------------------------
create or replace function public.oublier_empreintes(p_instrument_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_n integer;
begin
  if not public.has_role('agent_sterilisation', 'surveillant') then
    raise exception 'Apprendre un instrument revient à la stérilisation.' using errcode = '42501';
  end if;

  delete from public.instrument_empreintes where instrument_id = p_instrument_id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$fn$;

revoke execute on function public.oublier_empreintes(uuid) from public, anon;
grant execute on function public.oublier_empreintes(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Journal : ce que l'IA a proposé, et ce que l'agent en a fait. C'est ce
--    journal qui dira, sur la durée, si la reconnaissance mérite sa place.
--    `p_instrument_id` est l'instrument confirmé ; nul si l'agent a écarté
--    toutes les propositions.
-- ----------------------------------------------------------------------------
create or replace function public.journaliser_reconnaissance(
  p_modele        text,
  p_propositions  jsonb,
  p_instrument_id uuid default null,
  p_latency_ms    integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_modele text := btrim(coalesce(p_modele, ''));
begin
  if not public.has_role('agent_sterilisation', 'surveillant') then
    raise exception 'Rôle non autorisé.' using errcode = '42501';
  end if;

  if v_modele = '' or length(v_modele) > 80 then
    raise exception 'Modèle non précisé.' using errcode = 'P0001';
  end if;
  if p_propositions is null or jsonb_typeof(p_propositions) <> 'array'
     or jsonb_array_length(p_propositions) > 5 or length(p_propositions::text) > 2000 then
    raise exception 'Propositions invalides.' using errcode = 'P0001';
  end if;
  if p_instrument_id is not null
     and not exists (select 1 from public.instruments where id = p_instrument_id) then
    raise exception 'Instrument introuvable.' using errcode = 'P0002';
  end if;

  insert into public.ai_suggestions
    (module, model_name, model_version, input_summary, output, accepted, accepted_by, latency_ms)
  values (
    'instrument_recognition', v_modele, 'knn-1',
    -- Ce que le modèle avait appris à cet instant ; aucune image, aucun patient.
    (select jsonb_build_object('photos_apprises', count(*), 'instruments_appris', count(distinct instrument_id))
       from public.instrument_empreintes where modele = v_modele),
    jsonb_build_object('propositions', p_propositions, 'retenu', p_instrument_id),
    p_instrument_id is not null,
    (select auth.uid()),
    greatest(p_latency_ms, 0)
  );
end;
$fn$;

revoke execute on function public.journaliser_reconnaissance(text, jsonb, uuid, integer) from public, anon;
grant execute on function public.journaliser_reconnaissance(text, jsonb, uuid, integer) to authenticated;
