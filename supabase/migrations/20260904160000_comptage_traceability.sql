-- ============================================================================
-- BlocNova — qui a posé le comptage final, et ce que le compte-rendu en dit
--
-- Deux manques constatés en auditant le modèle de sécurité du comptage.
--
-- 1. Le journal per-opératoire enregistre son auteur (`enregistre_par`), mais
--    la quantité restante — le nombre qui autorise la clôture — n'en avait
--    aucun. La section 8 du manuel exige le « personnel impliqué » dans la
--    traçabilité ; sur la mesure la plus lourde de conséquences, il manquait.
--
-- 2. Le compte-rendu signé montre les consommables déclarés mais jamais le
--    journal. Une correction tardive qui fait tomber le compte juste
--    n'apparaissait donc nulle part dans le document légal.
--
-- Ce que cela ne prétend pas résoudre : les deux mesures restent saisies par la
-- même personne, sur le même appareil, sans contrainte physique. Le contrôle
-- attrape l'oubli, pas la falsification délibérée — quelqu'un qui veut clôturer
-- peut toujours saisir des nombres qui s'accordent. Le mémoire doit décrire le
-- dispositif ainsi. Ce que ces colonnes ajoutent, c'est que l'opération laisse
-- désormais un nom et une trace lisible dans le compte-rendu.
-- ============================================================================

alter table public.intervention_consommables
  add column if not exists comptage_par uuid references public.profiles(id),
  add column if not exists comptage_at  timestamptz;

comment on column public.intervention_consommables.comptage_par is
  'Qui a posé la quantité restante. Renseigné par enregistrer_comptage_final().';

create or replace function public.enregistrer_comptage_final(
  p_intervention_id uuid,
  p_lignes          jsonb   -- [{"consommable_id": uuid, "quantite_restante": int}, ...]
)
returns setof public.intervention_consommables
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not public.has_role('panseur', 'instrumentiste', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à enregistrer le comptage final.' using errcode = '42501';
  end if;

  return query
  update public.intervention_consommables ic
     set quantite_restante = (l->>'quantite_restante')::integer,
         -- L'auteur vient de la session, jamais de la charge utile : un client
         -- ne doit pas pouvoir attribuer son comptage à un collègue.
         comptage_par = (select auth.uid()),
         comptage_at  = now()
    from jsonb_array_elements(p_lignes) l
   where ic.intervention_id = p_intervention_id
     and ic.consommable_id = (l->>'consommable_id')::uuid
  returning ic.*;
end;
$fn$;

grant execute on function public.enregistrer_comptage_final(uuid, jsonb) to authenticated;
