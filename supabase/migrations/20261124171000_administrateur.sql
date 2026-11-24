-- ============================================================================
-- BlocNova 2.3 — l'Administrateur. Il gère les comptes, les rôles et les
-- réglages (salles, blocs, équipes, services, autoclaves, actes, consommables).
-- Il ne lit aucune donnée patient : toutes ces tables passent par
-- is_care_team(), qui nomme les rôles soignants un par un et ne le contient pas.
-- is_admin() n'est volontairement pas élargi : il ouvre aussi l'écriture des
-- patients et des interventions.
-- ============================================================================

-- 1. Comptes et rôles -----------------------------------------------------------
create policy profiles_administrateur_write on public.profiles
  for all to authenticated
  using (public.has_role('administrateur')) with check (public.has_role('administrateur'));

-- Les rôles de direction (chef de service, administrateur) ne se donnent et ne se
-- retirent que par un chef de service ou un administrateur. Avant 2.3, une
-- surveillante pouvait nommer un chef de service par une écriture directe.
create or replace function public.guard_profile_identity()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if new.role is distinct from old.role
     and (old.role in ('chef_service', 'administrateur') or new.role in ('chef_service', 'administrateur'))
     and not public.has_role('chef_service', 'administrateur') then
    raise exception 'Seuls le chef de service et l''administrateur attribuent les rôles de direction.'
      using errcode = '42501';
  end if;

  if new.id = (select auth.uid()) and new.role is distinct from old.role then
    raise exception 'Personne ne change son propre rôle.' using errcode = '42501';
  end if;

  if public.is_admin() or public.has_role('administrateur') then
    return new;
  end if;

  if new.role       is distinct from old.role
  or new.matricule  is distinct from old.matricule
  or new.service_id is distinct from old.service_id
  or new.actif      is distinct from old.actif
  or new.equipe_id  is distinct from old.equipe_id
  or new.id         is distinct from old.id then
    raise exception 'Rôle, matricule, service et activation sont attribués par l''administration.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

-- 2. Réglages ---------------------------------------------------------------------
do $r$
declare t text;
begin
  foreach t in array array['salles', 'blocs', 'equipes', 'services', 'autoclaves', 'actes', 'consommables'] loop
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.has_role(''administrateur'')) with check (public.has_role(''administrateur''))',
      t || '_administrateur', t);
  end loop;
end;
$r$;

-- 3. Journal d'audit, sans les tables qui portent des données patient ---------------
create policy audit_logs_administrateur on public.audit_logs
  for select to authenticated
  using (public.has_role('administrateur')
         and table_name in ('profiles', 'equipes', 'blocs', 'gardes', 'materiels', 'controles_materiel',
                            'boites', 'cycles_autoclave', 'nettoyages_salle', 'boite_retraitements'));
