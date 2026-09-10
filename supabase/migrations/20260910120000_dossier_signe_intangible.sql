-- ============================================================================
-- BlocNova — un compte-rendu signé et un dossier clos ne se retouchent plus
--
-- Deux trous de la même famille que ceux du 9 septembre : la protection existait,
-- mais seulement sur le chemin qu'on avait imaginé.
--
--   A. `guard_signature_compte_rendu()` renonce dès que les colonnes de
--      signature ne changent pas — « untouched signature; the edit is elsewhere
--      in the row », dit le commentaire. Or `comptes_rendus_write` est une
--      politique FOR ALL ouverte aux chirurgiens, surveillants et chefs de
--      service, sans restriction de ligne. N'importe lequel d'entre eux pouvait
--      donc réécrire le CORPS d'un compte-rendu déjà signé, en laissant la
--      signature d'un confrère attachée dessous. Le compte-rendu opératoire est
--      une pièce médico-légale : ce que le chirurgien a signé doit rester ce
--      qu'il a signé.
--
--   B. Le même déclencheur est posé `before insert or update`. La suppression
--      n'était donc gouvernée que par la politique FOR ALL : un compte-rendu
--      signé pouvait être effacé purement et simplement.
--
--   C. `trg_guard_cloture` ne se déclenche qu'à l'ENTRÉE dans « terminee »
--      (`when new.statut = 'terminee' and old.statut is distinct from
--      'terminee'`). Rien ne gardait la sortie. Or `interventions_update_team`
--      autorise le chirurgien, l'instrumentiste et le panseur à mettre à jour
--      l'intervention : il suffisait de repasser le cas en « en_cours » pour
--      désactiver `guard_dossier_clos`, qui ne regarde que
--      `statut = 'terminee'`, puis de réécrire le comptage à loisir.
--
-- Le commentaire de la migration 20260910... du dossier clos affirmait que ce
-- contournement était « déjà refusé par le déclencheur de clôture ». C'était
-- faux, et c'est corrigé ici : le déclencheur ne regardait que l'entrée.
--
-- Comme les autres gardes, celles-ci ne visent que la surface d'API — une
-- session existe — pour laisser le seed, le script de démonstration et les
-- suppressions en cascade fonctionner.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- A & B. Ce qui est signé est figé.
-- ----------------------------------------------------------------------------
create or replace function public.guard_signature_compte_rendu()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  -- Hors session : seed, import, administration. Inchangé.
  if (select auth.uid()) is null then
    return coalesce(new, old);
  end if;

  -- Suppression : un compte-rendu signé ne s'efface pas. Le déclencheur ne
  -- couvrait pas DELETE du tout, si bien que la pièce signée était supprimable
  -- par tout porteur de la politique d'écriture.
  if tg_op = 'DELETE' then
    if old.valide_par is not null then
      raise exception 'Un compte-rendu signé ne peut pas être supprimé.'
        using errcode = '42501';
    end if;
    return old;
  end if;

  -- Après signature, plus rien ne bouge. C'est cette branche qui manquait :
  -- l'ancienne version rendait la main dès que la signature elle-même était
  -- inchangée, ce qui laissait le corps du document librement réécrivable.
  if tg_op = 'UPDATE' and old.valide_par is not null then
    if new is distinct from old then
      raise exception
        'Compte-rendu déjà signé : son contenu ne peut plus être modifié.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.valide_par is null then
    return new;
  end if;

  -- On ne signe qu'en son propre nom.
  if new.valide_par is distinct from (select auth.uid()) then
    raise exception 'Un compte-rendu ne peut être signé qu''en son propre nom.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.interventions
     where id = new.intervention_id and statut = 'terminee'
  ) then
    raise exception 'Intervention non clôturée : compte-rendu impossible.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_guard_signature on public.comptes_rendus;
create trigger trg_guard_signature
  before insert or update or delete on public.comptes_rendus
  for each row
  execute function public.guard_signature_compte_rendu();

-- ----------------------------------------------------------------------------
-- C. On ne rouvre pas un dossier clos.
--
-- Sans cela, toutes les protections posées sur « terminee » s'annulaient d'un
-- seul UPDATE de statut : il suffisait de sortir de l'état pour que les gardes
-- qui le prennent pour condition cessent de s'appliquer.
--
-- En exploitation réelle, rouvrir légitimement un dossier — une erreur
-- constatée après coup — demanderait une procédure tracée et contresignée.
-- Refuser est le comportement sûr par défaut ; l'ouvrir en silence ne l'est pas.
-- ----------------------------------------------------------------------------
create or replace function public.guard_reouverture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if old.statut = 'terminee' and new.statut is distinct from 'terminee' then
    raise exception
      'Une intervention clôturée ne peut pas être rouverte (% demandé).', new.statut
      using errcode = '42501';
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_guard_reouverture on public.interventions;
create trigger trg_guard_reouverture
  before update on public.interventions
  for each row
  when (old.statut = 'terminee' and new.statut is distinct from 'terminee')
  execute function public.guard_reouverture();
