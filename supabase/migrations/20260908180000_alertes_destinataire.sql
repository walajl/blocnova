-- ============================================================================
-- BlocNova — une alerte doit être lisible par celui à qui elle est adressée
--
-- `alertes_select` n'admettait que `is_care_team()`, ce qui exclut
-- l'agent de stérilisation. Or `destinataire_role` est de type `app_role` :
-- « agent_sterilisation » en est une valeur parfaitement légale, et c'est le
-- destinataire naturel d'une alerte de stérilisation — un autoclave hors
-- service, une charge non conforme à reprendre.
--
-- Le résultat était un angle mort complet, vérifié plutôt que supposé :
--
--   • le destinataire ne voit pas l'alerte, la politique la lui cache ;
--   • aucun autre rôle ne la voit non plus, parce que `alertes_ouvertes()`
--     ne retient que les alertes sans destinataire ou adressées à l'appelant.
--
-- Une alerte adressée à l'agent de stérilisation n'était donc lisible par
-- personne, et restait ouverte indéfiniment. Elle occupait malgré tout une
-- ligne dans la table, sans jamais pouvoir être acquittée.
--
-- La correction est étroite : on ajoute le destinataire, et rien d'autre.
-- L'agent de stérilisation ne gagne pas l'accès aux alertes du bloc — il reste
-- tenu à l'écart du dossier clinique, ce que `bypass.sql` et les assertions de
-- schéma continuent de vérifier. Il gagne seulement le droit de lire ce qui lui
-- est explicitement destiné.
-- ============================================================================

drop policy if exists alertes_select on public.alertes;

create policy alertes_select on public.alertes
  for select
  using (
    public.is_care_team()
    or destinataire_role = public.auth_role()
  );
