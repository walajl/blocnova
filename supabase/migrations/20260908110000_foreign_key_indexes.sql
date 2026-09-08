-- ============================================================================
-- BlocNova — indexer les clés étrangères
--
-- PostgreSQL indexe automatiquement le côté référencé d'une clé étrangère, mais
-- jamais le côté référençant. Deux conséquences, dont la seconde est la plus
-- désagréable :
--
--   • toute jointure ou tout filtre par ces colonnes parcourt la table entière ;
--   • surtout, supprimer ou mettre à jour une ligne parente oblige PostgreSQL à
--     vérifier l'absence d'enfants, ce qui devient un parcours séquentiel sous
--     verrou. Sur `patients` et `interventions`, cela signifie une opération
--     d'administration qui bloque le bloc opératoire pendant qu'elle tourne.
--
-- Dix-neuf colonnes étaient concernées. À l'échelle de la démonstration rien ne
-- se voit ; à celle d'un hôpital qui accumule des années d'historique, si.
--
-- `if not exists` partout : la migration doit pouvoir être rejouée sur une base
-- déjà à jour sans échouer.
-- ============================================================================

create index if not exists idx_ai_suggestions_accepted_by on public.ai_suggestions (accepted_by);
create index if not exists idx_ai_suggestions_intervention_id on public.ai_suggestions (intervention_id);
create index if not exists idx_alertes_acquittee_par on public.alertes (acquittee_par);
create index if not exists idx_alertes_emetteur_id on public.alertes (emetteur_id);
create index if not exists idx_alertes_intervention_id on public.alertes (intervention_id);
create index if not exists idx_boite_verifications_verifie_par on public.boite_verifications (verifie_par);
create index if not exists idx_checklists_securite_created_by on public.checklists_securite (created_by);
create index if not exists idx_comptes_rendus_genere_par on public.comptes_rendus (genere_par);
create index if not exists idx_comptes_rendus_valide_par on public.comptes_rendus (valide_par);
create index if not exists idx_cycles_autoclave_autoclave_id on public.cycles_autoclave (autoclave_id);
create index if not exists idx_cycles_autoclave_operateur_id on public.cycles_autoclave (operateur_id);
create index if not exists idx_intervention_boites_scanne_par on public.intervention_boites (scanne_par);
create index if not exists idx_intervention_consommables_comptage_par on public.intervention_consommables (comptage_par);
create index if not exists idx_intervention_consommations_enregistre_par on public.intervention_consommations (enregistre_par);
create index if not exists idx_interventions_instrumentiste_id on public.interventions (instrumentiste_id);
create index if not exists idx_interventions_panseur_id on public.interventions (panseur_id);
create index if not exists idx_interventions_patient_id on public.interventions (patient_id);
create index if not exists idx_salles_service_id on public.salles (service_id);
create index if not exists idx_services_chef_id on public.services (chef_id);

-- Le programme du jour est la requête la plus fréquente de l'application : tout
-- écran d'accueil la lance au démarrage, pour chaque membre du personnel.
create index if not exists idx_interventions_date_prevue on public.interventions (date_prevue);

-- Le rappel sanitaire remonte du cycle vers les plateaux puis vers les cas.
create index if not exists idx_cycle_boites_boite_id on public.cycle_boites (boite_id);

-- Les alertes ouvertes sont relues à chaque passage d'écran ; l'index partiel
-- ne porte que sur celles qui restent à traiter, donc il demeure petit même
-- quand la table grandit.
create index if not exists idx_alertes_ouvertes on public.alertes (created_at desc)
  where acquittee_at is null;
