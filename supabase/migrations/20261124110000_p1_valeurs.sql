-- ============================================================================
-- BlocNova 1.8 — new enum values, on their own: Postgres cannot use a value in
-- the transaction that adds it, and 20261124120000 uses all four.
-- ============================================================================

-- Physico-chimique conforme, indicateur biologique pas encore lu : pas stérile.
alter type public.box_status add value if not exists 'en_attente_liberation';
-- Matériel manquant, endommagé ou contrôle non validé : hors circuit.
alter type public.box_status add value if not exists 'indisponible';
-- Comptés comme les compresses (Recommandations, priorité 1).
alter type public.consommable_type add value if not exists 'aiguille';
alter type public.consommable_type add value if not exists 'lame';
