-- ============================================================================
-- BlocNova — l'équipe d'un soignant est attribuée par l'administration
--
-- `profiles_update_self` laisse chacun modifier sa propre fiche, et
-- `guard_profile_identity` y protège le rôle, le matricule, le service et
-- l'activation. La colonne `equipe_id`, ajoutée juste avant, n'y figurait pas :
-- n'importe qui pouvait se placer dans une autre équipe et en lire les
-- passations. Elle rejoint la liste de ce que seule l'administration attribue.
-- ============================================================================
do $garde$
declare
  v_def text;
begin
  select pg_get_functiondef(oid) into v_def
    from pg_proc where proname = 'guard_profile_identity' limit 1;
  if v_def is null or v_def !~ 'or new\.actif\s+is distinct from old\.actif' then
    raise exception 'guard_profile_identity : liste des colonnes protégées introuvable';
  end if;
  if v_def ~ 'equipe_id' then
    return;
  end if;
  execute regexp_replace(v_def,
    '(or new\.actif\s+is distinct from old\.actif)',
    '\1
  or new.equipe_id  is distinct from old.equipe_id');
  execute $msg$
    comment on function public.guard_profile_identity() is
      'Rôle, matricule, service, activation et équipe sont attribués par l''administration.'
  $msg$;
end;
$garde$;
