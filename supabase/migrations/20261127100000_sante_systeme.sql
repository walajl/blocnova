-- The system's health, for a hospital server nobody maintains day to day: the
-- surveillante, the chef de service or the administrateur sees from a screen whether
-- the nightly backup ran, how large the base is and what grows. No patient data.

-- One row per nightly dump, written by deploy/scripts/backup.sh (as the owner).
create table if not exists public.sauvegardes (
  id            bigint generated always as identity primary key,
  fait_at       timestamptz not null default now(),
  fichier       text not null,
  taille_octets bigint,
  ok            boolean not null
);
alter table public.sauvegardes enable row level security;
revoke all on public.sauvegardes from anon, authenticated;

create or replace function public.sante_systeme()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone = 'Africa/Tunis'
as $$
declare
  v_derniere public.sauvegardes;
begin
  if not public.has_role('chef_service', 'surveillant', 'administrateur') then
    raise exception 'Réservé à la direction et à l''administration.' using errcode = '42501';
  end if;
  select * into v_derniere from public.sauvegardes where ok order by fait_at desc limit 1;
  return jsonb_build_object(
    'heure_serveur', now(),
    'version', current_setting('server_version'),
    'taille_base', pg_database_size(current_database()),
    'connexions', (select count(*) from pg_stat_activity where datname = current_database()),
    'derniere_sauvegarde', v_derniere.fait_at,
    'taille_sauvegarde', v_derniere.taille_octets,
    'sauvegardes_30j', (select count(*) from public.sauvegardes where ok and fait_at > now() - interval '30 days'),
    'echecs_30j', (select count(*) from public.sauvegardes where not ok and fait_at > now() - interval '30 days'),
    'journal_lignes', (select count(*) from public.audit_logs),
    'journal_depuis', (select min(created_at) from public.audit_logs),
    'tables', (
      select coalesce(jsonb_agg(jsonb_build_object('nom', t.relname, 'octets', t.taille) order by t.taille desc), '[]'::jsonb)
        from (select c.relname::text, pg_total_relation_size(c.oid) as taille
                from pg_class c join pg_namespace n on n.oid = c.relnamespace
               where n.nspname = 'public' and c.relkind = 'r'
               order by 2 desc limit 6) t
    )
  );
end;
$$;
revoke all on function public.sante_systeme() from public, anon;
grant execute on function public.sante_systeme() to authenticated;
