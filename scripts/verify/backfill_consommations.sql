-- ============================================================================
-- BlocNova — rendre l'historique synthétique cohérent avec ses propres règles
--
-- Le seed crée, pour chaque intervention historique, les lignes de consommables
-- déclarées — paquet initial et quantité restante — mais aucun événement dans le
-- journal per-opératoire. Résultat : 1 920 interventions clôturées où
-- `quantite_utilisee` vaut 7 et la somme journalisée vaut 0.
--
-- Aucune faille : ces lignes ont été insérées directement avec le statut
-- « terminee », sans jamais passer par close_intervention(), et le déclencheur
-- ne surveille que les transitions. Mais c'est un défaut de données qui se voit :
-- la base du projet contient 1 920 opérations clôturées que son propre contrôle
-- de sécurité aurait refusées. C'est exactement la requête qu'un jury attentif
-- écrit, et la réponse « ce sont des données de test » est faible quand
-- l'invariant est précisément l'argument du mémoire.
--
-- Un seul événement par ligne, portant la quantité totale. Le journal réel
-- compte une pression par compresse, mais le détail per-opératoire d'un cas
-- historique n'est jamais affiché nulle part, et seules les sommes alimentent la
-- ligne de base statistique. Une granularité fabriquée plus fine serait une
-- fausse précision.
--
-- Idempotent : la clé d'idempotence est dérivée de la ligne, donc rejouer ce
-- script ne double aucun comptage — la même propriété que celle qui protège les
-- reprises depuis un téléphone.
-- ============================================================================

insert into public.intervention_consommations
  (intervention_id, consommable_id, quantite, enregistre_par, enregistre_at, client_event_id)
select ic.intervention_id,
       ic.consommable_id,
       ic.quantite_utilisee,
       coalesce(i.panseur_id, i.instrumentiste_id, i.chirurgien_id),
       coalesce(i.heure_fin, i.date_prevue),
       -- Déterministe : dérivée de la ligne, pas aléatoire, pour que rejouer le
       -- script retombe sur la même clé et ne compte pas deux fois.
       md5(ic.intervention_id::text || ':' || ic.consommable_id::text)::uuid
  from public.intervention_consommables ic
  join public.interventions i on i.id = ic.intervention_id
 where i.statut = 'terminee'
   and i.is_synthetic
   and ic.quantite_utilisee is not null
   and ic.quantite_utilisee > 0
   and coalesce(i.panseur_id, i.instrumentiste_id, i.chirurgien_id) is not null
on conflict (client_event_id) do nothing;

-- Ce qui reste incohérent après coup doit être zéro.
do $check$
declare v_left integer;
begin
  select count(*) into v_left
    from public.intervention_consommables ic
    join public.interventions i on i.id = ic.intervention_id
   where i.statut = 'terminee'
     and ic.quantite_utilisee is distinct from (
           select coalesce(sum(quantite), 0)
             from public.intervention_consommations c
            where c.intervention_id = ic.intervention_id
              and c.consommable_id = ic.consommable_id);

  if v_left = 0 then
    raise notice 'OK : toute intervention clôturée réconcilie ses comptages';
  else
    raise warning '% ligne(s) clôturée(s) ne réconcilient toujours pas', v_left;
  end if;
end;
$check$;
