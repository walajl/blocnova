-- These functions read « today » with current_date (or cast a timestamptz with ::date),
-- which follows the session's time zone: UTC on the hosted database. Between 00:00 and
-- 01:00 in Tunis, UTC is still yesterday, so a lot or an implant that expired yesterday
-- in Tunis was accepted, and the dashboard's « today » figures counted the wrong day.
-- Found on 27/11/2026 by npm run demo:modules (« un lot périmé est refusé » failed at 00:40).
-- Running them in Tunis time fixes every date they compute, without rewriting them.
alter function public.entree_stock(uuid, integer, text, date, text) set timezone to 'Africa/Tunis';
alter function public.enregistrer_implant(uuid, text, text, text, date, text, text) set timezone to 'Africa/Tunis';
alter function public.creer_patient(text, text, text, date, text, text[]) set timezone to 'Africa/Tunis';
alter function public.marquer_absence(uuid, date, text, text) set timezone to 'Africa/Tunis';
alter function public.anonymiser_patients(date) set timezone to 'Africa/Tunis';
alter function public.statistiques_bloc(integer) set timezone to 'Africa/Tunis';
alter function public.notifier_recommandation() set timezone to 'Africa/Tunis';
