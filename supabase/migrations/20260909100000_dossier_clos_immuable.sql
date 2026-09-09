-- ============================================================================
-- BlocNova — un dossier clôturé ne se réécrit plus
--
-- La porte de clôture vérifiait le comptage à l'instant où elle se ferme, et
-- plus jamais ensuite. Constaté, pas supposé : une intervention parfaitement
-- réconciliée (4 utilisées, 4 journalisées) a été clôturée dans les règles, puis
-- son comptage réécrit à 10 utilisées. Le cas est resté « terminee », l'écart
-- s'est installé, aucune alerte n'a été levée et aucune revérification n'a eu
-- lieu. Une consommation supplémentaire pouvait également être ajoutée après
-- coup.
--
-- Ce que cela coûte : l'assertion que ce projet met en avant — « toute
-- intervention clôturée réconcilie ses comptes » — n'était vraie qu'au moment de
-- la clôture. Or le compte-rendu opératoire est un document légal, signé par le
-- chirurgien ; il portait donc une signature sur des chiffres qui pouvaient
-- changer après la signature.
--
-- Trois fonctions (`enregistrer_comptage_final`, `enregistrer_consommation`,
-- `declarer_consommables`) ne consultaient jamais le statut. La garde n'est pas
-- posée dans ces fonctions mais sur les tables : c'est le seul endroit qui voit
-- aussi les écritures directes par l'API REST, et il n'y en a qu'un à tenir.
--
-- Limite assumée, à écrire dans le mémoire : corriger un comptage après clôture
-- devient impossible. En exploitation réelle il faudrait une procédure de
-- réouverture tracée et contresignée. Refuser est le comportement sûr par
-- défaut ; l'inverse — accepter en silence — est ce qui vient d'être corrigé.
-- ============================================================================

create or replace function public.guard_dossier_clos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_id     uuid;
  v_statut public.intervention_status;
begin
  -- Même portée que les autres gardes : la surface d'API seulement. Le seed
  -- insère des consommables sur 2 000 interventions déjà terminées, hors
  -- session, et doit continuer de le pouvoir.
  if (select auth.uid()) is null then
    return coalesce(new, old);
  end if;

  v_id := coalesce(new.intervention_id, old.intervention_id);

  select statut into v_statut from public.interventions where id = v_id;

  -- Cascade depuis un parent supprimé : rien à protéger.
  if v_statut is null then
    return coalesce(new, old);
  end if;

  -- « terminee » seulement, et c'est délibéré.
  --
  -- La garde a d'abord couvert « annulee » aussi, et la suite pré-opératoire l'a
  -- rejetée à raison : une intervention annulée après ouverture des paquets doit
  -- pouvoir enregistrer ce qui a réellement été ouvert, sans quoi ce matériel
  -- disparaît du dossier. L'invariant à protéger est celui du dossier clos et
  -- signé, pas celui du dossier abandonné.
  --
  -- Aucun contournement n'en découle : passer de « annulee » à « terminee » est
  -- déjà refusé par le déclencheur de clôture, donc on ne peut pas annuler un cas
  -- pour en réécrire les comptes puis le reclôturer.
  if v_statut = 'terminee' then
    raise exception
      'Le dossier est clôturé : son comptage ne peut plus être modifié.'
      using errcode = '42501';
  end if;

  return coalesce(new, old);
end;
$fn$;

drop trigger if exists trg_guard_clos_consommables on public.intervention_consommables;
create trigger trg_guard_clos_consommables
  before insert or update or delete on public.intervention_consommables
  for each row
  execute function public.guard_dossier_clos();

drop trigger if exists trg_guard_clos_consommations on public.intervention_consommations;
create trigger trg_guard_clos_consommations
  before insert or update or delete on public.intervention_consommations
  for each row
  execute function public.guard_dossier_clos();
