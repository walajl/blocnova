-- « Santé du système » stays light after years (code review, 30/11/2026). The page
-- refreshes every minute, and each call counted every audit row and scanned the table
-- for its oldest date: on a ten-year server, a full pass over the largest table each
-- minute per open screen. The count becomes the planner's estimate (refreshed by
-- autovacuum, plenty for « how big is the journal ») and the oldest date an index read.
create index if not exists audit_logs_created_at_idx on public.audit_logs (created_at);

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
    'journal_lignes', (select greatest(c.reltuples, 0)::bigint from pg_class c where c.oid = 'public.audit_logs'::regclass),
    'journal_depuis', (select a.created_at from public.audit_logs a order by a.created_at limit 1),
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
