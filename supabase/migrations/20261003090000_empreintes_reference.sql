-- ============================================================================
-- BlocNova — empreintes de référence : des instruments connus d'office
--
-- Sans photo de l'hôpital, la reconnaissance ne proposait rien. Pour les
-- instruments qu'un jeu de photos public couvre, des empreintes de référence
-- sont chargées d'avance : l'IA les reconnaît dès l'installation, et les
-- photos de l'hôpital viennent ensuite s'ajouter.
--
-- Elles sont marquées comme telles et tenues à part :
--   • la précision affichée reste mesurée sur les seules photos de l'hôpital ;
--   • « oublier » ne retire que les photos de l'hôpital ;
--   • la borne de trente photos ne compte que les photos de l'hôpital.
-- ============================================================================

alter table public.instrument_empreintes
  add column if not exists origine text not null default 'hopital'
    check (origine in ('hopital', 'reference')),
  -- D'où viennent les empreintes de référence, et sous quelle licence.
  add column if not exists source text check (source is null or length(source) <= 300);

alter table public.instrument_empreintes alter column created_by drop not null;
alter table public.instrument_empreintes drop constraint if exists instrument_empreintes_auteur;
alter table public.instrument_empreintes add constraint instrument_empreintes_auteur
  check (origine = 'reference' or created_by is not null);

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
  -- Borne sur les photos de l'hôpital ; les références ne comptent pas.
  if (select count(*) from public.instrument_empreintes
       where instrument_id = p_instrument_id and modele = v_modele and origine = 'hopital') >= 30 then
    raise exception 'Trente photos au plus par instrument : oubliez les anciennes pour en apprendre d''autres.'
      using errcode = 'P0001';
  end if;

  insert into public.instrument_empreintes (instrument_id, vecteur, modele, created_by)
  values (p_instrument_id, p_vecteur, v_modele, (select auth.uid()))
  returning id into v_id;

  return v_id;
end;
$fn$;

-- Oublier ne retire que les photos de l'hôpital : les références restent, elles
-- se rechargent avec le script de référence et ne trompent pas sur ce site-ci.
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

  delete from public.instrument_empreintes
   where instrument_id = p_instrument_id and origine = 'hopital';
  get diagnostics v_n = row_count;
  return v_n;
end;
$fn$;
