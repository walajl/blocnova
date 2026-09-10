-- ============================================================================
-- BlocNova — un comptage final qui ne ment plus sur ce qu'il a fait
--
-- `enregistrer_comptage_final()` était un `update ... from
-- jsonb_array_elements` sans aucun contrôle de ce qu'il avait touché. Trois
-- comportements, tous constatés sur la base réelle :
--
--   1. Une ligne dont le consommable ne correspond à rien n'était pas une
--      erreur : la fonction rendait zéro ligne et se terminait normalement. Le
--      panseur voyait son comptage « enregistré » alors que rien ne l'avait été.
--
--   2. Deux valeurs contradictoires pour le même consommable étaient acceptées,
--      et PostgreSQL en retenait une — arbitrairement. Sur un comptage de
--      compresses, choisir en silence entre 2 et 9 n'est pas acceptable.
--
--   3. Une ligne sans `quantite_restante` remettait la colonne à NULL, effaçant
--      un comptage déjà saisi. La clôture se retrouvait bloquée pour « comptage
--      incomplet » sans que personne comprenne pourquoi.
--
-- Les trois relèvent du même défaut : la fonction ne vérifiait jamais que ce
-- qu'on lui avait demandé correspondait à ce qu'elle avait fait. Elle le
-- vérifie maintenant, et refuse bruyamment plutôt que de réussir à moitié.
--
-- Les bornes de valeur, elles, étaient déjà tenues par des contraintes de table
-- (`quantite_restante >= 0`, `restant_lte_initial`) : rien à ajouter ici.
-- ============================================================================

create or replace function public.enregistrer_comptage_final(
  p_intervention_id uuid,
  p_lignes jsonb
)
returns setof public.intervention_consommables
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_attendu integer;
  v_distinct integer;
  v_touche  integer;
  v_absent  text;
begin
  if not public.has_role('panseur', 'instrumentiste', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à enregistrer le comptage final.' using errcode = '42501';
  end if;

  if p_lignes is null or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Aucune ligne de comptage transmise.' using errcode = 'P0001';
  end if;

  -- (1) Toute ligne doit porter une quantité. Sans cette garde, une ligne muette
  --     effaçait un comptage déjà saisi en le remettant à NULL.
  if exists (
    select 1 from jsonb_array_elements(p_lignes) l
     where l->>'quantite_restante' is null
        or l->>'consommable_id' is null
  ) then
    raise exception 'Chaque ligne doit porter un consommable et une quantité restante.'
      using errcode = 'P0001';
  end if;

  -- (2) Pas deux valeurs pour le même consommable : il n'y a pas de bonne façon
  --     de trancher entre deux comptages contradictoires, et en choisir une au
  --     hasard est la pire.
  select count(*), count(distinct l->>'consommable_id')
    into v_attendu, v_distinct
    from jsonb_array_elements(p_lignes) l;

  if v_attendu <> v_distinct then
    raise exception 'Comptage contradictoire : le même consommable est déclaré plusieurs fois.'
      using errcode = 'P0001';
  end if;

  -- (3) Toute ligne doit désigner un consommable réellement déclaré pour cette
  --     intervention. On le vérifie AVANT d'écrire, pour nommer le coupable.
  select string_agg(c.libelle, ', ')
    into v_absent
    from jsonb_array_elements(p_lignes) l
    join public.consommables c on c.id = (l->>'consommable_id')::uuid
   where not exists (
     select 1 from public.intervention_consommables ic
      where ic.intervention_id = p_intervention_id
        and ic.consommable_id = (l->>'consommable_id')::uuid
   );

  if v_absent is not null then
    raise exception 'Consommable non déclaré pour cette intervention : %.', v_absent
      using errcode = 'P0001';
  end if;

  update public.intervention_consommables ic
     set quantite_restante = (l->>'quantite_restante')::integer,
         -- L'auteur vient de la session, jamais de la charge utile : un client
         -- ne doit pas pouvoir attribuer son comptage à un collègue.
         comptage_par = (select auth.uid()),
         comptage_at  = now()
    from jsonb_array_elements(p_lignes) l
   where ic.intervention_id = p_intervention_id
     and ic.consommable_id = (l->>'consommable_id')::uuid;

  get diagnostics v_touche = row_count;

  -- (4) Le filet de sécurité du filet de sécurité : ce qui a été écrit doit
  --     correspondre à ce qui a été demandé, sinon on annule tout.
  if v_touche <> v_attendu then
    raise exception 'Comptage partiel : % ligne(s) demandée(s), % enregistrée(s).',
      v_attendu, v_touche using errcode = 'P0001';
  end if;

  return query
    select ic.* from public.intervention_consommables ic
     where ic.intervention_id = p_intervention_id
     order by ic.consommable_id;
end;
$fn$;

grant execute on function public.enregistrer_comptage_final(uuid, jsonb) to authenticated;
