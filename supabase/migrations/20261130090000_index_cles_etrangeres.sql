-- Speed audit of 30/11/2026 (speed-engineer skill): Postgres does not index foreign keys
-- by itself. Every FK gets one: the joins, the RLS ownership checks (interventions.chirurgien_id
-- since the own-team policy) and the profile-deletion checks then use an index, not a scan.
create index if not exists idx_anomalie_photos_ajoute_par on public.anomalie_photos (ajoute_par);
create index if not exists idx_anomalies_materiel_id on public.anomalies (materiel_id);
create index if not exists idx_boite_instruments_instrument_id on public.boite_instruments (instrument_id);
create index if not exists idx_boite_mouvements_fait_par on public.boite_mouvements (fait_par);
create index if not exists idx_boite_retraitements_fait_par on public.boite_retraitements (fait_par);
create index if not exists idx_boite_verification_lignes_instrument_id on public.boite_verification_lignes (instrument_id);
create index if not exists idx_boites_pris_par on public.boites (pris_par);
create index if not exists idx_composition_historique_instrument_id on public.composition_historique (instrument_id);
create index if not exists idx_comptages_instruments_boite_id on public.comptages_instruments (boite_id);
create index if not exists idx_comptages_instruments_compte_par on public.comptages_instruments (compte_par);
create index if not exists idx_comptages_instruments_instrument_id on public.comptages_instruments (instrument_id);
create index if not exists idx_controles_materiel_fait_par on public.controles_materiel (fait_par);
create index if not exists idx_controles_materiel_intervention_id on public.controles_materiel (intervention_id);
create index if not exists idx_gardes_created_by on public.gardes (created_by);
create index if not exists idx_gardes_profile_id on public.gardes (profile_id);
create index if not exists idx_intervention_consommables_consommable_id on public.intervention_consommables (consommable_id);
create index if not exists idx_intervention_consommations_consommable_id on public.intervention_consommations (consommable_id);
create index if not exists idx_intervention_implants_enregistre_par on public.intervention_implants (enregistre_par);
create index if not exists idx_intervention_prelevements_enregistre_par on public.intervention_prelevements (enregistre_par);
create index if not exists idx_interventions_chirurgien_id on public.interventions (chirurgien_id);
create index if not exists idx_materiels_salle_id on public.materiels (salle_id);
create index if not exists idx_message_lectures_profile_id on public.message_lectures (profile_id);
create index if not exists idx_messages_boite_id on public.messages (boite_id);
create index if not exists idx_messages_intervention_id on public.messages (intervention_id);
create index if not exists idx_nettoyages_salle_fait_par on public.nettoyages_salle (fait_par);
create index if not exists idx_remplacements_boite_ancienne_id on public.remplacements_boite (ancienne_id);
create index if not exists idx_remplacements_boite_intervention_id on public.remplacements_boite (intervention_id);
create index if not exists idx_remplacements_boite_nouvelle_id on public.remplacements_boite (nouvelle_id);
create index if not exists idx_remplacements_boite_valide_par on public.remplacements_boite (valide_par);
create index if not exists idx_reservations_boite_reserve_par on public.reservations_boite (reserve_par);
create index if not exists idx_stock_mouvements_fait_par on public.stock_mouvements (fait_par);
create index if not exists idx_stock_mouvements_intervention_id on public.stock_mouvements (intervention_id);
