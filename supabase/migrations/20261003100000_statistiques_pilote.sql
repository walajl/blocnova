-- ============================================================================
-- BlocNova — statistiques d'un pilote en conditions réelles
--
-- Un pilote dans un hôpital ou une clinique doit produire des chiffres qu'on
-- peut montrer à un ministère : combien d'actes, à l'heure ou non, combien
-- d'erreurs arrêtées avant la fermeture, combien de temps pour réagir à une
-- alerte, ce que l'IA a proposé et ce qui a été retenu. Tout est agrégé : aucun
-- nom, aucun numéro de dossier ne sort d'ici.
--
-- Une seule chose manquait : une clôture refusée (compte faux, Sign Out
-- incomplet) annule toute sa transaction, elle ne laissait donc aucune trace.
-- L'écran de clôture la signale désormais, juste après le refus.
-- ============================================================================

create table if not exists public.refus_cloture (
  id              uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references public.interventions(id) on delete cascade,
  motif           text not null check (motif in ('comptage', 'oms', 'autre')),
  created_by      uuid not null references public.profiles(id),
  created_at      timestamptz not null default now()
);
create index if not exists idx_refus_cloture_intervention on public.refus_cloture (intervention_id);
create index if not exists idx_refus_cloture_created_by on public.refus_cloture (created_by);
create index if not exists idx_refus_cloture_date on public.refus_cloture (created_at);

alter table public.refus_cloture enable row level security;
alter table public.refus_cloture force row level security;
drop policy if exists refus_cloture_select on public.refus_cloture;
create policy refus_cloture_select on public.refus_cloture
  for select to authenticated using (public.has_role('chef_service', 'surveillant'));

create or replace function public.signaler_refus_cloture(p_intervention_id uuid, p_motif text)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not public.has_role('panseur', 'instrumentiste', 'surveillant') then
    raise exception 'Rôle non autorisé.' using errcode = '42501';
  end if;
  if p_motif not in ('comptage', 'oms', 'autre') then
    raise exception 'Motif inconnu : %.', p_motif using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.interventions where id = p_intervention_id and statut <> 'terminee') then
    raise exception 'Intervention introuvable ou déjà clôturée.' using errcode = 'P0002';
  end if;
  insert into public.refus_cloture (intervention_id, motif, created_by)
  values (p_intervention_id, p_motif, (select auth.uid()));
end;
$fn$;

revoke execute on function public.signaler_refus_cloture(uuid, text) from public, anon;
grant execute on function public.signaler_refus_cloture(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- Les chiffres d'une période. Les données de démonstration (is_synthetic) sont
-- exclues par défaut : un pilote ne compte que ses vrais actes.
-- ----------------------------------------------------------------------------
create or replace function public.statistiques_pilote(
  p_debut                date,
  p_fin                  date,
  p_inclure_synthetiques boolean default false
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_de timestamptz := p_debut::timestamptz;
  v_a  timestamptz := (p_fin + 1)::timestamptz;
  v    jsonb;
begin
  if not public.has_role('chef_service', 'surveillant') then
    raise exception 'Les statistiques du pilote sont réservées au chef de service et à la surveillante.'
      using errcode = '42501';
  end if;
  if p_debut is null or p_fin is null or p_fin < p_debut or p_fin - p_debut > 366 then
    raise exception 'Période invalide (un an au plus).' using errcode = 'P0001';
  end if;

  with actes_periode as (
    select i.*, a.libelle as acte, s.code as salle
      from public.interventions i
      join public.actes a on a.id = i.acte_id
      left join public.salles s on s.id = i.salle_id
     where i.date_prevue >= v_de and i.date_prevue < v_a
       and (p_inclure_synthetiques or not i.is_synthetic)
  ),
  mesures as (
    select extract(epoch from (heure_debut - date_prevue)) / 60 as retard_min,
           extract(epoch from (heure_fin - heure_debut)) / 60 as duree_min,
           duree_predite_min, duree_prevue_min
      from actes_periode
     where statut = 'terminee' and heure_debut is not null and heure_fin is not null
  )
  select jsonb_build_object(
    'periode', jsonb_build_object('debut', p_debut, 'fin', p_fin, 'donnees_de_demonstration', p_inclure_synthetiques),
    'activite', jsonb_build_object(
      'interventions', (select count(*) from actes_periode),
      'terminees', (select count(*) from actes_periode where statut = 'terminee'),
      'annulees', (select count(*) from actes_periode where statut = 'annulee'),
      'urgences', (select count(*) from actes_periode where urgence),
      'par_salle', coalesce((select jsonb_agg(jsonb_build_object('salle', salle, 'n', n) order by n desc)
                               from (select coalesce(salle, '-') as salle, count(*) as n from actes_periode group by 1) x), '[]'),
      'par_acte', coalesce((select jsonb_agg(jsonb_build_object('acte', acte, 'n', n) order by n desc)
                              from (select acte, count(*) as n from actes_periode group by 1 order by 2 desc limit 15) x), '[]')
    ),
    'temps', jsonb_build_object(
      'actes_mesures', (select count(*) from mesures),
      'retard_debut_median_min', (select round(percentile_cont(0.5) within group (order by retard_min)::numeric, 1) from mesures),
      'duree_mediane_min', (select round(percentile_cont(0.5) within group (order by duree_min)::numeric, 1) from mesures),
      'ecart_prediction_moyen_min', (select round(avg(abs(duree_min - duree_predite_min))::numeric, 1) from mesures where duree_predite_min is not null),
      'ecart_catalogue_moyen_min', (select round(avg(abs(duree_min - duree_prevue_min))::numeric, 1) from mesures where duree_prevue_min is not null)
    ),
    'securite', jsonb_build_object(
      'clotures_refusees_comptage', (select count(*) from public.refus_cloture r join actes_periode p on p.id = r.intervention_id where r.motif = 'comptage'),
      'clotures_refusees_oms', (select count(*) from public.refus_cloture r join actes_periode p on p.id = r.intervention_id where r.motif = 'oms'),
      'checklists_avec_probleme', (select count(*) from public.checklists_securite c join actes_periode p on p.id = c.intervention_id where c.probleme),
      'alertes_critiques', (select count(*) from public.alertes al join actes_periode p on p.id = al.intervention_id where al.severite = 'critique'),
      'acquittement_median_min', (select round(percentile_cont(0.5) within group (order by extract(epoch from (al.acquittee_at - al.created_at)) / 60)::numeric, 1)
                                    from public.alertes al join actes_periode p on p.id = al.intervention_id
                                   where al.severite = 'critique' and al.acquittee_at is not null),
      'anomalies', (select count(*) from public.anomalies an join actes_periode p on p.id = an.intervention_id),
      'anomalies_resolues', (select count(*) from public.anomalies an join actes_periode p on p.id = an.intervention_id where an.resolue_at is not null),
      'resolution_mediane_min', (select round(percentile_cont(0.5) within group (order by extract(epoch from (an.resolue_at - an.declaree_at)) / 60)::numeric, 1)
                                   from public.anomalies an join actes_periode p on p.id = an.intervention_id where an.resolue_at is not null)
    ),
    'sterilisation', jsonb_build_object(
      'cycles', (select count(*) from public.cycles_autoclave where debut >= v_de and debut < v_a),
      'cycles_non_conformes', (select count(*) from public.cycles_autoclave
                                where debut >= v_de and debut < v_a and statut = 'echec')
    ),
    'ia', jsonb_build_object(
      'reconnaissance_propositions', (select count(*) from public.ai_suggestions
                                       where module = 'instrument_recognition' and created_at >= v_de and created_at < v_a),
      'reconnaissance_retenues', (select count(*) from public.ai_suggestions
                                   where module = 'instrument_recognition' and accepted and created_at >= v_de and created_at < v_a),
      'reconnaissance_premier_choix', (select count(*) from public.ai_suggestions
                                        where module = 'instrument_recognition' and accepted and created_at >= v_de and created_at < v_a
                                          and output ->> 'retenu' = output -> 'propositions' -> 0 ->> 'instrument_id'),
      'memoire_bloc_propositions', (select count(*) from public.ai_suggestions s join actes_periode p on p.id = s.intervention_id where s.module = 'bloc_memory'),
      'memoire_bloc_retenues', (select count(*) from public.ai_suggestions s join actes_periode p on p.id = s.intervention_id where s.module = 'bloc_memory' and s.accepted),
      'filet_comptage_alertes', (select count(*) from public.ai_suggestions s join actes_periode p on p.id = s.intervention_id where s.module = 'count_safety')
    )
  ) into v;
  return v;
end;
$fn$;

revoke execute on function public.statistiques_pilote(date, date, boolean) from public, anon;
grant execute on function public.statistiques_pilote(date, date, boolean) to authenticated;
