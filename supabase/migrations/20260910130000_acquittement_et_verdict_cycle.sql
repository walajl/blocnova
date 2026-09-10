-- ============================================================================
-- BlocNova — acquitter son alerte, et ne plus réécrire le verdict d'un cycle
--
-- F. Le 8 septembre, `alertes_select` a été élargie pour qu'un agent de
--    stérilisation puisse LIRE l'alerte qui lui est adressée. L'écriture ne l'a
--    pas été : `alertes_write` reste `is_care_team()`, qui exclut ce rôle. Il
--    voyait donc l'alerte, la boîte de réception lui proposait « Acquitter », et
--    l'acquittement ne faisait rien — RLS écarte la ligne sans lever d'erreur,
--    PostgREST répond 204, et l'alerte restait ouverte indéfiniment. La
--    correction précédente était donc à moitié faite, et sa moitié manquante
--    produisait exactement le mode d'échec silencieux que ce projet refuse.
--
-- G. `cycles_write` est une politique FOR ALL ouverte à l'agent de
--    stérilisation, au surveillant et au chef de service, sans restriction de
--    ligne ni de colonne, et le seul déclencheur sur la table est celui d'audit.
--    Un cycle déjà clôturé en échec pouvait donc être repassé à « termine » avec
--    `test_biologique = true`. Les boîtes de la charge redeviennent utilisables
--    et le rappel sanitaire disparaît : les patients exposés cessent d'être
--    identifiables.
--
--    `bypass.sql` contient pourtant l'assertion « A failed biological indicator
--    cannot be flipped to passed », et elle passe. Elle attaque en chirurgien,
--    un rôle que `cycles_write` n'admet pas. L'assertion vérifiait donc une
--    porte déjà fermée pendant que la bonne restait ouverte — une couverture
--    rassurante et fausse, corrigée dans la même passe.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- F. Le destinataire peut acquitter, et rien d'autre.
-- ----------------------------------------------------------------------------
drop policy if exists alertes_acquittement on public.alertes;
create policy alertes_acquittement on public.alertes
  for update to authenticated
  using (destinataire_role = public.auth_role())
  with check (destinataire_role = public.auth_role());

-- Une politique ne sait pas restreindre les COLONNES modifiables. Sans ce
-- déclencheur, ouvrir l'acquittement au destinataire lui ouvrirait aussi la
-- réécriture du message de l'alerte.
create or replace function public.guard_acquittement_alerte()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  -- L'équipe soignante garde ses prérogatives existantes.
  if public.is_care_team() then
    return new;
  end if;

  -- Le destinataire non soignant ne touche que l'acquittement.
  if new.intervention_id is distinct from old.intervention_id
     or new.emetteur_id is distinct from old.emetteur_id
     or new.destinataire_role is distinct from old.destinataire_role
     or new.severite is distinct from old.severite
     or new.message is distinct from old.message
     or new.created_at is distinct from old.created_at then
    raise exception 'Seul l''acquittement peut être modifié sur cette alerte.'
      using errcode = '42501';
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_guard_acquittement on public.alertes;
create trigger trg_guard_acquittement
  before update on public.alertes
  for each row
  execute function public.guard_acquittement_alerte();

-- ----------------------------------------------------------------------------
-- G. Le verdict d'un cycle clôturé est définitif.
--
-- Clôturer un cycle en cours reste évidemment permis : c'est le geste normal, et
-- `cloturer_cycle()` le fait. Ce qui est refusé, c'est de revenir dessus après.
-- ----------------------------------------------------------------------------
create or replace function public.guard_verdict_cycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if old.statut in ('termine', 'echec')
     and (new.statut is distinct from old.statut
          or new.test_biologique is distinct from old.test_biologique
          or new.validation_physico_chimique is distinct from old.validation_physico_chimique) then
    raise exception
      'Le verdict d''un cycle clôturé (%) ne peut plus être modifié.', old.statut
      using errcode = '42501';
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_guard_verdict_cycle on public.cycles_autoclave;
create trigger trg_guard_verdict_cycle
  before update on public.cycles_autoclave
  for each row
  execute function public.guard_verdict_cycle();
