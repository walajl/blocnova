-- A critical non-conformity on a tray or a cycle now reaches the surveillante
-- (recovered review finding, 30/11/2026). The tray record's card promised it; the
-- function only stored the row, so a torn wrap or a broken instrument marked
-- « critique » waited until someone opened Non-conformités. Same alert as a case
-- anomaly: a warning to the role, never a full-screen critical alarm, and no patient.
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
  v_objet text;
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

  if p_gravite = 'critique' then
    v_objet := coalesce(
      (select 'boîte ' || b.code from public.boites b where b.id = p_boite_id),
      (select 'cycle C-' || c.numero from public.cycles_autoclave c where c.id = p_cycle_id),
      'matériel');
    insert into public.alertes (emetteur_id, destinataire_role, severite, message)
    values ((select auth.uid()), 'surveillant', 'warning',
            format('Non-conformité critique (%s), %s : %s', p_categorie, v_objet, btrim(p_description)));
  end if;
  return v;
end;
$fn$;
revoke execute on function public.signaler_non_conformite(text, text, public.alert_severity, uuid, uuid) from public, anon;
grant execute on function public.signaler_non_conformite(text, text, public.alert_severity, uuid, uuid) to authenticated;
