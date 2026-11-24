-- Le rôle Administrateur (Fiche, profils) : comptes, droits et réglages, aucune
-- donnée patient. La valeur seule : Postgres ne l'utilise pas dans la transaction
-- qui l'ajoute.
alter type public.app_role add value if not exists 'administrateur';
