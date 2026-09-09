-- ============================================================================
-- BlocNova — deux trous dans la porte de clôture, trouvés en l'attaquant
--
-- `verifier_cloture()` parcourt les lignes de `intervention_consommables`. Tout
-- ce qui n'y figure pas n'est pas vérifié. Deux conséquences, constatées sous
-- l'identité de vrais rôles avec RLS active, pas supposées :
--
--   A. Le panseur peut SUPPRIMER la ligne de comptage qui bloque la clôture.
--      La ligne disparue, la boucle n'a plus rien à comparer et l'intervention
--      se clôture avec un écart non résolu. Le rôle qui opère la porte est
--      précisément celui qui pouvait la contourner, en une requête.
--
--   C. Le chef de service peut INSÉRER une intervention déjà `terminee`. La
--      porte était posée sur UPDATE seulement : un cas pouvait donc naître
--      clôturé, sans jamais passer par la vérification.
--
-- S'y ajoute un troisième défaut de la même famille, corrigé ici parce qu'il a
-- exactement la même cause — la boucle est pilotée par les déclarations, jamais
-- par les consommations : un consommable journalisé pendant l'intervention mais
-- jamais déclaré n'apparaît dans aucune comparaison. Des compresses réellement
-- utilisées pouvaient donc rester hors du compte.
--
-- Ce que ces trois défauts ont en commun : la porte croyait qu'une ligne absente
-- était une ligne conforme. C'est l'inverse qui est vrai au bloc opératoire.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. La porte ne fait plus confiance à l'absence.
-- ----------------------------------------------------------------------------
create or replace function public.verifier_cloture(p_intervention_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_missing integer;
  v_orphan  text;
  v_row     record;
begin
  -- (1) Every consumable must have a final count recorded.
  select count(*) into v_missing
    from public.intervention_consommables ic
   where ic.intervention_id = p_intervention_id
     and ic.quantite_restante is null;

  if v_missing > 0 then
    raise exception 'Comptage incomplet : % consommable(s) sans quantité restante.', v_missing
      using errcode = 'P0001';
  end if;

  -- (1 bis) Rien de journalisé ne peut rester hors du comptage.
  --
  -- La boucle ci-dessous part des déclarations. Un consommable journalisé sans
  -- déclaration correspondante n'y entrait donc jamais, et sortait du contrôle
  -- sans être vu — y compris lorsque la ligne de déclaration avait été
  -- supprimée après coup.
  select string_agg(distinct c.libelle, ', ')
    into v_orphan
    from public.intervention_consommations icons
    join public.consommables c on c.id = icons.consommable_id
   where icons.intervention_id = p_intervention_id
     and not exists (
       select 1
         from public.intervention_consommables ic
        where ic.intervention_id = icons.intervention_id
          and ic.consommable_id  = icons.consommable_id
     );

  if v_orphan is not null then
    raise exception
      'Consommable journalisé sans déclaration : %. Le comptage est incomplet.', v_orphan
      using errcode = 'P0001';
  end if;

  -- (2) The two independent measurements must agree.
  for v_row in
    select c.libelle,
           ic.quantite_utilisee as declare_utilise,
           coalesce((
             select sum(icons.quantite)
               from public.intervention_consommations icons
              where icons.intervention_id = ic.intervention_id
                and icons.consommable_id  = ic.consommable_id
           ), 0) as journalise
      from public.intervention_consommables ic
      join public.consommables c on c.id = ic.consommable_id
     where ic.intervention_id = p_intervention_id
  loop
    if v_row.declare_utilise is distinct from v_row.journalise then
      raise exception
        'Écart de comptage sur % : % déclaré(s) utilisé(s), % journalisé(s). Recomptage requis.',
        v_row.libelle, v_row.declare_utilise, v_row.journalise
        using errcode = 'P0001';
    end if;
  end loop;

  -- (3) The closing safety checklist must exist.
  if not exists (
    select 1 from public.checklists_securite
     where intervention_id = p_intervention_id
       and phase = 'apres_intervention'
  ) then
    raise exception 'Checklist de fin d''intervention manquante.' using errcode = 'P0001';
  end if;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 2. Une déclaration ne s'efface plus une fois l'intervention commencée.
--
-- Corriger une déclaration avant l'entrée au bloc est légitime — on s'est trompé
-- de paquet. L'effacer alors que l'opération est en cours ou terminée ne l'est
-- pas : c'est faire disparaître du dossier des consommables réellement ouverts,
-- et c'est le geste exact qui ouvrait la porte.
-- ----------------------------------------------------------------------------
create or replace function public.guard_suppression_comptage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_statut public.intervention_status;
begin
  -- La garde ne vise que la surface d'API : le seed, le script de démonstration
  -- et les suppressions en cascade sont des opérations d'administration
  -- légitimes, et les interdire rendrait la base impossible à amorcer.
  --
  -- Le critère est la présence d'une session, pas le rôle SQL. `current_user` a
  -- d'abord été utilisé et ne marchait pas : dans une fonction `security
  -- definer`, il vaut le propriétaire de la fonction et jamais `authenticated`,
  -- si bien que la garde ne se déclenchait pour personne. Une session, elle, est
  -- posée par PostgREST comme par `RlsTemplate`, et un appelant ne peut pas s'en
  -- défaire.
  if (select auth.uid()) is null then
    return old;
  end if;

  select statut into v_statut
    from public.interventions
   where id = old.intervention_id;

  -- Le cas parent a disparu : la suppression vient d'une cascade, on laisse faire.
  if v_statut is null then
    return old;
  end if;

  if v_statut <> 'planifiee' then
    raise exception
      'Une déclaration de consommable ne peut plus être supprimée : intervention %.', v_statut
      using errcode = '42501';
  end if;

  return old;
end;
$fn$;

drop trigger if exists trg_guard_suppression_comptage on public.intervention_consommables;
create trigger trg_guard_suppression_comptage
  before delete on public.intervention_consommables
  for each row
  execute function public.guard_suppression_comptage();

-- ----------------------------------------------------------------------------
-- 3. Une intervention naît ouverte.
--
-- La porte vivait sur UPDATE. Insérer directement une ligne `terminee` la
-- contournait entièrement — aucun comptage, aucune checklist, aucun contrôle.
-- ----------------------------------------------------------------------------
create or replace function public.guard_insertion_statut()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  -- Même portée que la garde de suppression : la surface d'API seulement.
  -- `seed.sql` insère 2 000 interventions historiques déjà terminées, hors
  -- session ; les interdire ici rendrait la base impossible à amorcer.
  if (select auth.uid()) is not null and new.statut = 'terminee' then
    raise exception
      'Une intervention ne peut pas être créée déjà terminée : elle doit être clôturée par close_intervention().'
      using errcode = '42501';
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_guard_insertion_statut on public.interventions;
create trigger trg_guard_insertion_statut
  before insert on public.interventions
  for each row
  execute function public.guard_insertion_statut();
