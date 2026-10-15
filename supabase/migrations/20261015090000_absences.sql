-- ============================================================================
-- BlocNova — absences du personnel
--
-- Carnet : « la surveillante peut marquer les absences du personnel ».
-- Une absence est un jour, une personne, un motif. Elle ne sert pas qu'à être
-- lue : une personne absente ne peut pas être mise sur un acte ce jour-là, et
-- c'est la base qui le refuse, quel que soit l'écran.
-- ============================================================================

create table if not exists public.absences_personnel (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  jour        date not null,
  motif       text not null check (motif in ('maladie', 'conge', 'formation', 'autre')),
  commentaire text check (length(commentaire) <= 300),
  created_by  uuid not null references public.profiles(id),
  created_at  timestamptz not null default now(),
  unique (profile_id, jour)
);
create index if not exists idx_absences_jour on public.absences_personnel (jour);
create index if not exists idx_absences_auteur on public.absences_personnel (created_by);

alter table public.absences_personnel enable row level security;
alter table public.absences_personnel force row level security;
-- Ceux qui composent le programme les voient ; chacun voit les siennes.
drop policy if exists absences_select on public.absences_personnel;
create policy absences_select on public.absences_personnel
  for select to authenticated
  using (public.has_role('chef_service', 'surveillant') or profile_id = (select auth.uid()));

create or replace function public.marquer_absence(
  p_profile_id  uuid,
  p_jour        date,
  p_motif       text,
  p_commentaire text default null
)
returns public.absences_personnel
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_row public.absences_personnel;
begin
  if not public.has_role('surveillant') then
    raise exception 'Seule la surveillante marque les absences.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_profile_id) then
    raise exception 'Membre du personnel introuvable.' using errcode = 'P0002';
  end if;
  if p_jour is null or p_jour < current_date - 31 or p_jour > current_date + 366 then
    raise exception 'Date d''absence hors limites.' using errcode = 'P0001';
  end if;
  if p_motif not in ('maladie', 'conge', 'formation', 'autre') then
    raise exception 'Motif inconnu : %.', p_motif using errcode = 'P0001';
  end if;

  insert into public.absences_personnel (profile_id, jour, motif, commentaire, created_by)
  values (p_profile_id, p_jour, p_motif, nullif(btrim(coalesce(p_commentaire, '')), ''), (select auth.uid()))
  on conflict (profile_id, jour) do update
    set motif = excluded.motif, commentaire = excluded.commentaire,
        created_by = excluded.created_by, created_at = now()
  returning * into v_row;
  return v_row;
end;
$fn$;
revoke execute on function public.marquer_absence(uuid, date, text, text) from public, anon;
grant execute on function public.marquer_absence(uuid, date, text, text) to authenticated;

create or replace function public.annuler_absence(p_profile_id uuid, p_jour date)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not public.has_role('surveillant') then
    raise exception 'Seule la surveillante marque les absences.' using errcode = '42501';
  end if;
  delete from public.absences_personnel where profile_id = p_profile_id and jour = p_jour;
end;
$fn$;
revoke execute on function public.annuler_absence(uuid, date) from public, anon;
grant execute on function public.annuler_absence(uuid, date) to authenticated;

-- Un absent ne se met pas sur un acte ce jour-là (heure de Tunis).
create or replace function public.refuser_personnel_absent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_nom text;
begin
  if (select auth.uid()) is null then
    return new; -- écriture d'administration (semis, migration)
  end if;
  select p.prenom || ' ' || upper(p.nom) into v_nom
    from public.absences_personnel a
    join public.profiles p on p.id = a.profile_id
   where a.jour = (new.date_prevue at time zone 'Africa/Tunis')::date
     and a.profile_id in (new.chirurgien_id, new.instrumentiste_id, new.panseur_id)
     and (tg_op = 'INSERT'
          or a.profile_id is distinct from old.chirurgien_id and a.profile_id = new.chirurgien_id
          or a.profile_id is distinct from old.instrumentiste_id and a.profile_id = new.instrumentiste_id
          or a.profile_id is distinct from old.panseur_id and a.profile_id = new.panseur_id
          or new.date_prevue is distinct from old.date_prevue)
   limit 1;
  if v_nom is not null then
    raise exception '% est absent(e) ce jour-là : choisissez une autre personne.', v_nom using errcode = 'P0001';
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_refuser_personnel_absent on public.interventions;
create trigger trg_refuser_personnel_absent
  before insert or update of chirurgien_id, instrumentiste_id, panseur_id, date_prevue on public.interventions
  for each row execute function public.refuser_personnel_absent();
