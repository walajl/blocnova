-- ============================================================================
-- BlocNova — la fenêtre des alertes, et la notification qui bloquait une mise
-- à jour clinique
--
-- Trois défauts introduits ou révélés par la migration précédente
-- (20260908100000_manual_gaps.sql), tous constatés plutôt que supposés.
--
-- 1. `emetteur_id` est NOT NULL, et le déclencheur l'alimentait par
--    `coalesce(new.chirurgien_id, auth.uid())`. Les deux valent NULL dès qu'une
--    intervention sans chirurgien assigné est modifiée hors session — un import,
--    une tâche d'administration. L'insertion de l'alerte échouait alors en
--    23502, et comme un déclencheur AFTER fait partie de la transaction, c'est
--    la mise à jour de l'intervention qui était annulée. Une notification de
--    confort empêchait d'enregistrer un acte clinique : exactement l'inverse de
--    la hiérarchie voulue.
--
-- 2. Le déclencheur était AFTER UPDATE seulement. Une recommandation posée dès
--    la création de l'intervention — ce que fait `seed.sql`, et ce que fera
--    toute planification qui saisit la position du patient d'emblée — ne
--    notifiait personne. Le §6 du manuel n'était donc pas tenu par le chemin le
--    plus courant.
--
-- 3. Les deux clients lisaient « les 20 alertes ouvertes les plus récentes »
--    puis filtraient par rôle *dans l'application*. Or RLS ne restreint pas
--    `alertes` par destinataire : une alerte adressée à l'instrumentiste est
--    bien visible du chirurgien, elle occupe donc une place dans ses 20. Vingt
--    recommandations `info` — que le §6 ci-dessus produit en nombre — suffisent
--    à faire sortir de la fenêtre une alerte `critique` encore ouverte. La
--    superposition rouge du chirurgien disparaît alors de l'écran sans que
--    personne ne l'ait acquittée. C'est le défaut le plus grave des trois.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1 & 2. La notification ne peut plus faire échouer ce qu'elle accompagne.
-- ----------------------------------------------------------------------------
create or replace function public.notifier_recommandation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_parts    text[] := '{}';
  v_emetteur uuid;
begin
  -- Une recommandation ne vaut que pour un cas qu'on peut encore préparer.
  --
  -- La garde a d'abord porté sur `is_synthetic`, pour empêcher que rejouer
  -- `seed.sql` ne crée 2 006 alertes d'un coup. C'était le mauvais critère : les
  -- six cas de la démonstration sont eux aussi marqués synthétiques, si bien que
  -- la garde éteignait le §6 précisément là où le jury doit le voir.
  --
  -- La date sépare exactement ce qu'il faut, et pour une raison clinique plutôt
  -- que technique : prévenir l'instrumentiste qu'il faudra prévoir une pince
  -- pour une intervention d'il y a deux ans n'appelle aucun geste. Mesuré sur la
  -- base : 2 004 interventions passées portent une recommandation, 6 sont celles
  -- du jour.
  if new.date_prevue::date < current_date then
    return new;
  end if;

  -- Même raisonnement pour un cas déjà terminé ou annulé : il n'y a plus rien à
  -- préparer.
  if new.statut in ('terminee', 'annulee') then
    return new;
  end if;

  if new.instruments_supplementaires is not null
     and array_length(new.instruments_supplementaires, 1) > 0 then
    v_parts := v_parts || ('Instruments supplémentaires : '
      || array_to_string(new.instruments_supplementaires, ', '));
  end if;

  if new.position_patient is not null and new.position_patient <> '' then
    v_parts := v_parts || ('Position du patient : ' || new.position_patient);
  end if;

  if array_length(v_parts, 1) is null then
    return new;
  end if;

  -- L'auteur du geste d'abord, le chirurgien du dossier ensuite : c'est celui
  -- qui a réellement posé la recommandation qui doit figurer comme émetteur.
  v_emetteur := coalesce((select auth.uid()), new.chirurgien_id);

  -- Aucun émetteur identifiable : on renonce à la notification plutôt que de
  -- violer la contrainte NOT NULL et d'annuler la mise à jour clinique. Perdre
  -- une notification dégrade le confort ; perdre l'enregistrement de
  -- l'intervention perd une donnée du dossier.
  if v_emetteur is null then
    return new;
  end if;

  insert into public.alertes
    (intervention_id, emetteur_id, destinataire_role, severite, message)
  values (
    new.id,
    v_emetteur,
    'instrumentiste'::public.app_role,
    -- severite = info : c'est une préparation à prévoir, pas une urgence. Faire
    -- passer cela en critique couvrirait l'écran de l'instrumentiste et
    -- banaliserait la superposition qui, elle, doit rester rare pour rester lue.
    'info'::public.alert_severity,
    array_to_string(v_parts, ' · ')
  );

  return new;
end;
$fn$;

-- Deux déclencheurs plutôt qu'un : PostgreSQL refuse une clause WHEN qui
-- référence OLD sur un déclencheur INSERT OR UPDATE, puisque OLD n'existe pas à
-- l'insertion. Le corps, lui, reste partagé.
drop trigger if exists trg_notifier_recommandation on public.interventions;
drop trigger if exists trg_notifier_recommandation_ins on public.interventions;
drop trigger if exists trg_notifier_recommandation_upd on public.interventions;

create trigger trg_notifier_recommandation_ins
  after insert on public.interventions
  for each row
  when (
    new.instruments_supplementaires is not null
    or new.position_patient is not null
  )
  execute function public.notifier_recommandation();

create trigger trg_notifier_recommandation_upd
  after update on public.interventions
  for each row
  -- Seulement quand la recommandation change réellement : sans cette garde,
  -- chaque changement de statut renverrait la même notification.
  when (
    new.instruments_supplementaires is distinct from old.instruments_supplementaires
    or new.position_patient is distinct from old.position_patient
  )
  execute function public.notifier_recommandation();

-- ----------------------------------------------------------------------------
-- 3. La fenêtre des alertes appartient à la base, pas à chaque client.
--
-- Le filtre par destinataire et l'ordre de priorité vivaient en double, une fois
-- dans le client TypeScript et une fois dans le contrôleur Spring. Deux copies
-- d'une règle de sécurité dérivent ; celle-ci portait déjà le même défaut des
-- deux côtés. Ici, les deux chemins appellent la même fonction.
--
-- `security invoker` — le défaut, écrit explicitement parce qu'il compte :
-- RLS continue de s'appliquer avec l'identité de l'appelant. Cette fonction ne
-- donne accès à rien de plus, elle ne fait que trier et restreindre.
--
-- L'ordre est le point essentiel : `severite desc` place `critique` en tête
-- (l'énumération est déclarée info, warning, critique), donc aucune accumulation
-- de `info` ne peut plus chasser une alerte critique hors de la limite.
-- ----------------------------------------------------------------------------
create or replace function public.alertes_ouvertes(p_limit integer default 50)
returns table (
  id                uuid,
  intervention_id   uuid,
  severite          public.alert_severity,
  message           text,
  created_at        timestamptz,
  acquittee_at      timestamptz,
  destinataire_role public.app_role
)
language sql
stable
security invoker
set search_path = ''
as $fn$
  select a.id, a.intervention_id, a.severite, a.message, a.created_at,
         a.acquittee_at, a.destinataire_role
    from public.alertes a
   where a.acquittee_at is null
     -- Sans rôle visé, l'alerte concerne tout le bloc ; sinon elle ne concerne
     -- que son destinataire. Ce filtre était côté client : il y était une
     -- question de pertinence, il devient ici une question de fenêtre.
     and (a.destinataire_role is null or a.destinataire_role = public.auth_role())
   order by a.severite desc, a.created_at desc
   limit greatest(coalesce(p_limit, 50), 1);
$fn$;

grant execute on function public.alertes_ouvertes(integer) to authenticated;

-- L'index existant ne porte que sur created_at ; celui-ci suit l'ordre réel de
-- la requête, et reste partiel donc petit.
create index if not exists idx_alertes_ouvertes_pertinence
  on public.alertes (severite desc, created_at desc)
  where acquittee_at is null;
