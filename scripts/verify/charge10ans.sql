-- ============================================================================
-- BlocNova — dix ans d'activité, pour vérifier que les écrans restent rapides.
--
-- NE JAMAIS LANCER SUR LE CLOUD DE DÉMONSTRATION : l'offre gratuite plafonne à
-- 500 Mo et passe en lecture seule une fois pleine. À lancer sur la machine
-- d'essai de l'hôpital (deploy/GUIDE_INSTALLATION.md), après installer-base.sh et
-- un jeu d'historique (ou le seed de démonstration) :
--
--   docker compose -f deploy/docker-compose.yml exec -T db psql -U postgres < scripts/verify/charge10ans.sql
--
-- L'historique existant est recopié en arrière jusqu'à ~50 000 interventions, avec
-- leurs consommables (le journal d'audit se remplit par ses déclencheurs), puis les
-- requêtes des écrans sont mesurées. Tout est annulé à la fin.
-- ============================================================================
\set ON_ERROR_STOP on
\timing on
begin;

-- A fresh hospital base has no history: build one synthetic year (20 cases a day,
-- 200 patients, the hospital's own actes, rooms and consumables). Rolled back too.
do $$
declare v_chir uuid := (select id from public.profiles where role = 'chirurgien' limit 1);
begin
  if exists (select 1 from public.interventions where is_synthetic) then return; end if;
  if v_chir is null or not exists (select 1 from public.actes) then
    raise exception 'Il faut au moins un chirurgien et un acte (Personnel, Paramètres).';
  end if;
  insert into public.patients (mrn, nom, prenom, sexe)
  select 'TEST-' || g, 'Charge', 'Patient ' || g, case when g % 2 = 0 then 'M' else 'F' end
    from generate_series(1, 200) g;
  with cas as (
    insert into public.interventions (patient_id, acte_id, salle_id, chirurgien_id, date_prevue, heure_debut, heure_fin, statut, is_synthetic)
    select (select id from public.patients where mrn = 'TEST-' || (1 + g % 200)),
           (select id from public.actes order by id offset g % greatest((select count(*) from public.actes), 1) limit 1),
           (select id from public.salles order by id offset g % greatest((select count(*) from public.salles), 1) limit 1),
           v_chir, d, d, d + interval '90 minutes', 'planifiee', true
      from generate_series(1, 7300) g,
           lateral (select date_trunc('day', now()) - make_interval(days => 1 + g / 20) + make_interval(hours => 8 + g % 10) as d) x
    returning id
  )
  insert into public.intervention_consommables (intervention_id, consommable_id, quantite_initiale, quantite_restante, quantite_sur_table)
  select cas.id, c.id, 10, 2, 8 from cas cross join (select id from public.consommables limit 3) c;
  -- Closure guards (counts, WHO Sign Out) are proven by the suites; here only volume matters.
  alter table public.interventions disable trigger user;
  update public.interventions set statut = 'terminee' where is_synthetic;
  alter table public.interventions enable trigger user;
end;
$$;

\echo '=== avant ==='
select count(*) as interventions from public.interventions;

-- Copies décalées d'un an, jusqu'à dépasser 50 000 interventions.
do $$
declare
  v_base integer := (select count(*) from public.interventions where is_synthetic);
  v_an integer := 1;
begin
  if v_base = 0 then
    raise exception 'Aucun historique à recopier : chargez d''abord le seed ou des interventions synthétiques.';
  end if;
  while (select count(*) from public.interventions) < 50000 and v_an <= 40 loop
    with src as (
      select i.*, gen_random_uuid() as nouvel_id
        from public.interventions i
       where i.is_synthetic and i.statut = 'terminee'
    ), copie as (
      insert into public.interventions (id, patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id, panseur_id,
                                        date_prevue, heure_debut, heure_fin, statut, is_synthetic)
      select nouvel_id, patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id, panseur_id,
             date_prevue - make_interval(years => v_an), heure_debut - make_interval(years => v_an),
             heure_fin - make_interval(years => v_an), 'planifiee', true
        from src
      returning id
    )
    insert into public.intervention_consommables (intervention_id, consommable_id, quantite_initiale, quantite_restante, quantite_sur_table)
    select s.nouvel_id, ic.consommable_id, ic.quantite_initiale, ic.quantite_restante, ic.quantite_sur_table
      from src s join public.intervention_consommables ic on ic.intervention_id = s.id;
    v_an := v_an + 1;
  end loop;
end;
$$;

\echo '=== après ==='
select count(*) as interventions, pg_size_pretty(pg_database_size(current_database())) as base from public.interventions;
select count(*) as lignes_journal from public.audit_logs;
analyze;

\echo '=== requêtes des écrans (chacune doit rester sous ~200 ms) ==='
\echo '-- programme du jour'
explain (analyze, buffers off, summary on) select * from public.interventions
 where date_prevue >= date_trunc('day', now()) and date_prevue < date_trunc('day', now()) + interval '1 day';
\echo '-- interventions d''une salle sur un mois'
explain (analyze, summary on) select count(*) from public.interventions
 where salle_id = (select id from public.salles limit 1) and date_prevue > now() - interval '30 days';
\echo '-- cycles non conformes (rappel)'
explain (analyze, summary on) select * from public.cycles_non_conformes();
\echo '-- journal d''audit, dernières lignes d''une table'
explain (analyze, summary on) select * from public.audit_logs where table_name = 'interventions' order by created_at desc limit 50;
\echo '-- recherche'
explain (analyze, summary on) select * from public.rechercher('cesar');

rollback;
\echo 'Annulé : la base est revenue à son état initial.'
