-- ============================================================================
-- BlocNova — auth_role() ne doit pas lever sur des revendications vides
--
-- current_setting('request.jwt.claims', true) renvoie NULL quand le paramètre
-- n'a jamais été posé, mais la chaîne vide quand il a été posé à vide. Le cast
-- ''::jsonb lève alors « invalid input syntax for type json ».
--
-- Toutes les politiques RLS passent par auth_role(), directement ou via
-- has_role(), is_care_team() et is_admin(). Sur une connexion dont le paramètre
-- vaut la chaîne vide, ce n'est donc pas une requête qui échoue : ce sont
-- toutes, sur toutes les tables, avec un message d'erreur JSON qui ne désigne
-- rien de compréhensible.
--
-- Le cas se produit réellement. Il a été trouvé en essayant de désactiver un
-- compte depuis psql : la mise à jour déclenche guard_profile_identity, qui
-- appelle is_admin(), qui appelle auth_role() — et l'administrateur se retrouve
-- incapable de désactiver qui que ce soit, avec une erreur de syntaxe JSON pour
-- toute explication. Le regroupement de connexions peut produire la même chose
-- pour un utilisateur ordinaire.
--
-- nullif ramène la chaîne vide à NULL avant le cast, et la fonction retombe
-- alors sur la lecture du profil, exactement comme lorsqu'aucun jeton n'est
-- présent. Aucun accès n'est élargi : NULL reste NULL.
-- ============================================================================

create or replace function public.auth_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $fn$
  select coalesce(
    -- Fast path: the signed token already carries the claim.
    -- nullif() before the cast: a blank setting is "no claims", not malformed
    -- JSON, and must not raise for every policy on every table.
    nullif(
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'user_role',
      ''
    )::public.app_role,
    -- Fallback: resolve it from the staff record behind the session.
    (
      select p.role
        from public.profiles p
       where p.id = (select auth.uid())
         and p.actif
    )
  );
$fn$;
