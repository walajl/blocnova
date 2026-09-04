-- ============================================================================
-- BlocNova — laisser une voie d'administration ouverte
--
-- guard_profile_identity empêche un clinicien de se promouvoir, ce qui reste
-- l'objectif. Mais il refusait aussi la connexion directe à la base, et comme
-- aucun écran n'écrit `actif`, plus personne ne pouvait désactiver un agent qui
-- quitte le service. Une règle de sécurité qui supprime la seule procédure
-- d'offboarding n'est pas une règle de sécurité, c'est une panne.
--
-- Le critère est le rôle PostgreSQL de l'appelant, pas ses revendications.
-- PostgREST et RlsTemplate travaillent toujours sous `anon` ou `authenticated` ;
-- toute autre valeur signifie une connexion directe, qui possède déjà tous les
-- droits — la bloquer n'ajoute rien et coûte la maintenance.
--
-- Les revendications ne pouvaient pas servir de critère : le regroupement de
-- connexions peut livrer une session dont `request.jwt.claims` est la chaîne
-- vide (constaté sur ce projet), et un appelant `authenticated` sur une telle
-- connexion serait alors pris pour un administrateur de base.
--
-- La fonction passe donc en SECURITY INVOKER : sous SECURITY DEFINER,
-- `current_user` vaut le propriétaire de la fonction et non l'appelant, ce qui
-- rendrait le test toujours vrai — exactement l'inverse de l'effet recherché.
-- ============================================================================

create or replace function public.guard_profile_identity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  -- Connexion directe à la base : déjà pleinement privilégiée.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  -- Un administrateur qui change le rôle de quelqu'un est la voie normale,
  -- déjà encadrée par profiles_admin_write.
  if public.is_admin() then
    return new;
  end if;

  if new.role       is distinct from old.role
  or new.matricule  is distinct from old.matricule
  or new.service_id is distinct from old.service_id
  or new.actif      is distinct from old.actif
  or new.id         is distinct from old.id then
    raise exception 'Rôle, matricule, service et activation sont attribués par l''administration.'
      using errcode = '42501';
  end if;

  return new;
end;
$fn$;
