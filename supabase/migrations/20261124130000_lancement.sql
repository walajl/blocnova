-- ============================================================================
-- BlocNova 1.9 — before launch (24/11/2026)
--
-- 1. Room cleaning is a checklist with time, person and validation, not a
--    single « salle propre » (Recommandations, priorité 2).
-- 2. Where each tray is: its last place, set by scan, and the history of moves.
-- ============================================================================

-- 1 -- Room cleaning ------------------------------------------------------------
create table if not exists public.nettoyages_salle (
  id       uuid primary key default gen_random_uuid(),
  salle_id uuid not null references public.salles(id) on delete cascade,
  items    jsonb not null,
  fait_par uuid not null references public.profiles(id),
  fait_at  timestamptz not null default now()
);
create index if not exists idx_nettoyages_salle on public.nettoyages_salle (salle_id, fait_at desc);

alter table public.nettoyages_salle enable row level security;
drop policy if exists nettoyages_select on public.nettoyages_salle;
create policy nettoyages_select on public.nettoyages_salle
  for select to authenticated using (public.auth_role() is not null);
revoke all on public.nettoyages_salle from anon, authenticated;
grant select on public.nettoyages_salle to authenticated;

drop trigger if exists audit_nettoyages_salle on public.nettoyages_salle;
create trigger audit_nettoyages_salle
  after insert or update or delete on public.nettoyages_salle
  for each row execute function public.audit_trigger();

/**
 * The room becomes available only when every item of the cleaning checklist
 * is ticked: waste removed, surfaces and floor disinfected, equipment put
 * back, linen changed. Who and when are recorded with it.
 */
create or replace function public.valider_nettoyage(p_salle_id uuid, p_items jsonb)
returns public.salles
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_salle  public.salles;
  v_requis constant text[] := array['dechets', 'surfaces', 'sol', 'equipements', 'linge'];
  v_manque text;
begin
  if not public.has_role('panseur', 'instrumentiste', 'surveillant') then
    raise exception 'Rôle non autorisé à valider le nettoyage d''une salle.' using errcode = '42501';
  end if;
  select string_agg(r, ', ') into v_manque
    from unnest(v_requis) r
   where coalesce((p_items->>r)::boolean, false) is not true;
  if v_manque is not null then
    raise exception 'Checklist de nettoyage incomplète : %.', v_manque using errcode = 'P0001';
  end if;

  update public.salles set statut = 'libre'
   where id = p_salle_id and statut = 'nettoyage'
  returning * into v_salle;
  if v_salle.id is null then
    raise exception 'Cette salle n''est pas en nettoyage.' using errcode = 'P0001';
  end if;

  insert into public.nettoyages_salle (salle_id, items, fait_par)
  values (p_salle_id, p_items, (select auth.uid()));
  return v_salle;
end;
$fn$;

-- The single tap is gone: a room is declared clean only through its checklist.
create or replace function public.declarer_salle_propre(p_salle_id uuid)
returns public.salles
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not public.has_role('panseur', 'instrumentiste', 'surveillant') then
    raise exception 'Rôle non autorisé à déclarer une salle propre.' using errcode = '42501';
  end if;
  raise exception 'Le nettoyage se valide par sa checklist (valider_nettoyage).' using errcode = 'P0001';
end;
$fn$;

-- 2 -- Tray location -----------------------------------------------------------
alter table public.boites add column if not exists emplacement text
  check (emplacement is null or length(btrim(emplacement)) between 1 and 120);

create table if not exists public.boite_mouvements (
  id          uuid primary key default gen_random_uuid(),
  boite_id    uuid not null references public.boites(id) on delete cascade,
  emplacement text not null,
  fait_par    uuid not null references public.profiles(id),
  fait_le     timestamptz not null default now()
);
create index if not exists idx_mouvements_boite on public.boite_mouvements (boite_id, fait_le desc);

alter table public.boite_mouvements enable row level security;
drop policy if exists mouvements_select on public.boite_mouvements;
create policy mouvements_select on public.boite_mouvements
  for select to authenticated using (public.auth_role() is not null);
revoke all on public.boite_mouvements from anon, authenticated;
grant select on public.boite_mouvements to authenticated;

/** Record where a tray now is (réserve stérile, salle, lavage…), usually after a scan. */
create or replace function public.ranger_boite(p_boite_id uuid, p_emplacement text)
returns public.boites
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v public.boites;
begin
  if not public.has_role('agent_sterilisation', 'instrumentiste', 'panseur', 'surveillant') then
    raise exception 'Rôle non autorisé à déplacer une boîte.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_emplacement, ''))) = 0 then
    raise exception 'Précisez l''emplacement.' using errcode = '22023';
  end if;
  update public.boites set emplacement = btrim(p_emplacement) where id = p_boite_id returning * into v;
  if v.id is null then
    raise exception 'Boîte introuvable.' using errcode = 'P0002';
  end if;
  insert into public.boite_mouvements (boite_id, emplacement, fait_par)
  values (p_boite_id, btrim(p_emplacement), (select auth.uid()));
  return v;
end;
$fn$;

revoke execute on function public.valider_nettoyage(uuid, jsonb) from public, anon;
revoke execute on function public.ranger_boite(uuid, text) from public, anon;
grant execute on function public.valider_nettoyage(uuid, jsonb) to authenticated;
grant execute on function public.ranger_boite(uuid, text) to authenticated;
