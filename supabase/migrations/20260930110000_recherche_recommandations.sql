-- ============================================================================
-- BlocNova — recherche et recommandations (carnet, points 12, 8 et 11)
--
--   12. « Recherche : patients, interventions, salles, matériel, boîtes, équipes,
--       historique. » Une seule fonction, SECURITY INVOKER : RLS décide de ce que
--       chacun trouve (l'agent de stérilisation ne trouve aucun patient).
--   8/11. « Recommandation IA pour l'intervention : matériel habituellement
--       utilisé, instruments nécessaires, informations des interventions
--       précédentes » — la mémoire du bloc. Des statistiques sur les cas clos du
--       même acte, explicables ligne à ligne ; une proposition, jamais une
--       décision.
-- ============================================================================

-- Le journal des suggestions accueille les deux nouveaux modules.
alter table public.ai_suggestions drop constraint if exists ai_suggestions_module_check;
alter table public.ai_suggestions add constraint ai_suggestions_module_check
  check (module in ('scheduling', 'count_safety', 'bloc_memory', 'instrument_recognition'));

-- Comparaison sans accents ni casse, sans extension : « cesarienne » trouve
-- « Césarienne ».
create or replace function public.sans_accents(p_texte text)
returns text language sql immutable parallel safe set search_path = ''
as $fn$
  select lower(translate(coalesce(p_texte, ''),
    'ÀÂÄÁÃÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝàâäáãçéèêëíìîïñóòôöõúùûüýÿ',
    'AAAAACEEEEIIIINOOOOOUUUUYaaaaaceeeeiiiinooooouuuuyy'));
$fn$;

-- ----------------------------------------------------------------------------
-- La recherche.
-- ----------------------------------------------------------------------------
create or replace function public.rechercher(p_q text)
returns table (genre text, id uuid, titre text, detail text, lien text)
language sql
stable
security invoker
set search_path = ''
as $fn$
  with q as (
    select '%' || public.sans_accents(btrim(coalesce(p_q, ''))) || '%' as motif,
           length(btrim(coalesce(p_q, ''))) >= 2 as assez
  )
  (select 'intervention', i.id,
          upper(p.nom) || ' ' || p.prenom || ' · ' || a.libelle,
          to_char(i.date_prevue at time zone 'Africa/Tunis', 'DD/MM/YYYY HH24:MI')
            || ' · ' || coalesce(b.code || ' · ', '') || coalesce(s.code, '—') || ' · ' || i.statut::text,
          '/interventions/' || i.id
     from public.interventions i
     join public.patients p on p.id = i.patient_id
     join public.actes a on a.id = i.acte_id
     left join public.salles s on s.id = i.salle_id
     left join public.blocs b on b.id = s.bloc_id, q
    where q.assez
      and public.sans_accents(p.nom || ' ' || p.prenom || ' ' || p.mrn || ' ' || a.libelle || ' '
          || a.code || ' ' || coalesce(s.code, '') || ' ' || coalesce(b.code, '')) like q.motif
    order by i.date_prevue desc
    limit 8)
  union all
  (select 'patient', p.id, upper(p.nom) || ' ' || p.prenom, p.mrn,
          (select '/interventions/' || i.id from public.interventions i
            where i.patient_id = p.id order by i.date_prevue desc limit 1)
     from public.patients p, q
    where q.assez and public.sans_accents(p.nom || ' ' || p.prenom || ' ' || p.mrn) like q.motif
    order by p.nom
    limit 8)
  union all
  (select 'boite', bo.id, bo.code || ' · ' || bo.libelle,
          bo.statut::text || coalesce(' · lot ' || bo.numero_lot, ''),
          '/sterilisation/' || bo.id
     from public.boites bo, q
    where q.assez
      and public.sans_accents(bo.code || ' ' || bo.libelle || ' ' || coalesce(bo.numero_lot, '') || ' ' || coalesce(bo.type, '')) like q.motif
    order by bo.code
    limit 8)
  union all
  (select 'instrument', ins.id, ins.libelle,
          ins.code || ' · ' || (select count(distinct bi.boite_id) from public.boite_instruments bi
                                 where bi.instrument_id = ins.id) || ' boîte(s)',
          null::text
     from public.instruments ins, q
    where q.assez and public.sans_accents(ins.code || ' ' || ins.libelle) like q.motif
    order by ins.libelle
    limit 8)
  union all
  (select 'salle', s.id, coalesce(b.code || ' · ', '') || s.code, s.statut::text, '/supervision'
     from public.salles s left join public.blocs b on b.id = s.bloc_id, q
    where q.assez and public.sans_accents(s.code || ' ' || coalesce(s.nom, '') || ' ' || coalesce(b.code, '')) like q.motif
    order by s.code
    limit 8)
  union all
  (select 'personnel', pr.id, pr.prenom || ' ' || upper(pr.nom),
          pr.matricule || ' · ' || pr.role::text || coalesce(' · ' || e.nom, ''),
          null::text
     from public.profiles pr left join public.equipes e on e.id = pr.equipe_id, q
    where q.assez and pr.actif
      and public.sans_accents(pr.matricule || ' ' || pr.nom || ' ' || pr.prenom || ' ' || pr.role::text) like q.motif
    order by pr.nom
    limit 8)
  union all
  (select 'equipe', e.id, e.nom,
          (select count(*) from public.profiles m where m.equipe_id = e.id and m.actif) || ' membre(s)',
          null::text
     from public.equipes e, q
    where q.assez and public.sans_accents(e.nom) like q.motif
    order by e.nom
    limit 8);
$fn$;

revoke execute on function public.rechercher(text) from public, anon;
grant execute on function public.rechercher(text) to authenticated;

-- ----------------------------------------------------------------------------
-- Les recommandations pour une intervention : la mémoire du bloc.
--
-- Sur les cas CLOS du même acte : durée réelle médiane, consommables habituels
-- (la ligne de base déjà utilisée par le filet de sécurité du comptage),
-- plateaux utilisés et instruments qu'ils contiennent, part des cas qui ont eu
-- un incident. Sous cinq cas, la fonction le dit plutôt que d'inventer.
-- ----------------------------------------------------------------------------
create or replace function public.recommandations_intervention(p_intervention_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $fn$
  with cible as (
    select i.acte_id, a.code as acte_code, split_part(a.code, '-', 1) as specialite
      from public.interventions i join public.actes a on a.id = i.acte_id
     where i.id = p_intervention_id
  ),
  clos as (
    select i.*
      from public.interventions i, cible
     where i.acte_id = cible.acte_id and i.statut = 'terminee' and i.id <> p_intervention_id
  )
  select jsonb_build_object(
    'cas', (select count(*) from clos),
    'suffisant', (select count(*) from clos) >= 5,
    'duree_mediane_min', (select round(percentile_cont(0.5) within group (
        order by extract(epoch from (heure_fin - heure_debut)) / 60)::numeric)
        from clos where heure_debut is not null and heure_fin is not null and heure_fin > heure_debut),
    'derniere', (select max(date_prevue) from clos),
    'consommables', coalesce((
      select jsonb_agg(jsonb_build_object('libelle', c.libelle, 'mediane', round(b.mediane::numeric),
                                          'q3', ceil(b.q3::numeric)) order by b.mediane desc)
        from public.consommation_baseline b, cible
        join public.consommables c on true
       where b.acte_id = cible.acte_id and c.id = b.consommable_id), '[]'::jsonb),
    'plateaux', coalesce((
      select jsonb_agg(jsonb_build_object('type', t.type, 'part', t.part) order by t.part desc)
        from (select bo.type, round(100.0 * count(distinct ib.intervention_id) / nullif((select count(*) from clos), 0)) as part
                from public.intervention_boites ib
                join clos on clos.id = ib.intervention_id
                join public.boites bo on bo.id = ib.boite_id
               group by bo.type) t), '[]'::jsonb),
    'instruments', coalesce((
      select jsonb_agg(jsonb_build_object('libelle', x.libelle, 'quantite', x.quantite) order by x.libelle)
        from (select ins.libelle, round(percentile_cont(0.5) within group (order by bi.quantite_attendue)::numeric) as quantite
                from public.boite_instruments bi
                join public.boites bo on bo.id = bi.boite_id
                join public.instruments ins on ins.id = bi.instrument_id, cible
               where bo.type = cible.specialite
               group by ins.libelle) x), '[]'::jsonb),
    'incidents_pct', (select round(100.0 * count(*) filter (where exists (
        select 1 from public.checklists_securite cs where cs.intervention_id = clos.id and cs.probleme)
        or exists (select 1 from public.anomalies an where an.intervention_id = clos.id))
        / nullif(count(*), 0)) from clos)
  );
$fn$;

revoke execute on function public.recommandations_intervention(uuid) from public, anon;
grant execute on function public.recommandations_intervention(uuid) to authenticated;
