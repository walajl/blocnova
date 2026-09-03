-- ============================================================================
-- BlocNova — compte-rendu opératoire
--
-- Assembled from what the workflow already recorded: identity, timings, the
-- trays that were scanned, the consumables reconciled at closure, and the
-- safety checklists. Nothing here is retyped, so the document cannot disagree
-- with the record it came from.
--
-- Generation is deliberately deterministic. An operative report is a legal
-- document; the same case must produce the same text every time, and no
-- sentence may appear that was not derived from recorded data.
-- ============================================================================

create or replace function public.assembler_compte_rendu(p_intervention_id uuid)
returns jsonb
language sql
stable
-- Runs as the caller: an agent de stérilisation cannot assemble an operative
-- report, because RLS gives them no rows to assemble it from.
security invoker
set search_path = ''
as $fn$
  select jsonb_build_object(
    'intervention', jsonb_build_object(
      'id', i.id,
      'date', i.date_prevue,
      'debut', i.heure_debut,
      'fin', i.heure_fin,
      'duree_min', i.duree_reelle_min,
      'statut', i.statut,
      'urgence', i.urgence,
      'score_asa', i.score_asa,
      'position', i.position_patient
    ),
    'patient', jsonb_build_object(
      'mrn', p.mrn, 'nom', p.nom, 'prenom', p.prenom,
      'date_naissance', p.date_naissance, 'allergies', p.allergies
    ),
    'acte', jsonb_build_object('code', a.code, 'libelle', a.libelle, 'specialite', a.specialite),
    'salle', s.code,
    'equipe', jsonb_build_object(
      'chirurgien',     (select nom || ' ' || prenom from public.profiles where id = i.chirurgien_id),
      'instrumentiste', (select nom || ' ' || prenom from public.profiles where id = i.instrumentiste_id),
      'panseur',        (select nom || ' ' || prenom from public.profiles where id = i.panseur_id),
      'anesthesiste',   i.anesthesiste
    ),
    -- The traceability chain, carried into the document: which trays, from
    -- which sterilisation, is what makes a later recall answerable.
    'plateaux', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', b.code, 'libelle', b.libelle,
        'sterilise_le', b.date_sterilisation, 'lot', b.numero_lot,
        'scanne_le', ib.scanne_at))
      from public.intervention_boites ib
      join public.boites b on b.id = ib.boite_id
      where ib.intervention_id = i.id), '[]'::jsonb),
    'consommables', coalesce((
      select jsonb_agg(jsonb_build_object(
        'libelle', c.libelle, 'initial', ic.quantite_initiale,
        'restant', ic.quantite_restante, 'utilise', ic.quantite_utilisee))
      from public.intervention_consommables ic
      join public.consommables c on c.id = ic.consommable_id
      where ic.intervention_id = i.id), '[]'::jsonb),
    'checklists', coalesce((
      select jsonb_agg(jsonb_build_object(
        'phase', cs.phase, 'salle_prete', cs.salle_prete,
        'instrumentiste_prete', cs.instrumentiste_prete, 'probleme', cs.probleme,
        'alerte_chirurgien', cs.alerte_chirurgien, 'acte_annule', cs.acte_annule,
        'rien_a_signaler', cs.rien_a_signaler, 'commentaire', cs.commentaire))
      from public.checklists_securite cs where cs.intervention_id = i.id), '[]'::jsonb),
    'alertes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'severite', al.severite, 'message', al.message, 'le', al.created_at))
      from public.alertes al where al.intervention_id = i.id), '[]'::jsonb)
  )
  from public.interventions i
  join public.patients p on p.id = i.patient_id
  join public.actes a on a.id = i.acte_id
  left join public.salles s on s.id = i.salle_id
  where i.id = p_intervention_id;
$fn$;

/**
 * Store and sign the report.
 *
 * Signing is a clinical act, so it is restricted to the surgeon and management
 * and stamped with a named person. Generation is assistance; validation is
 * accountability, and the two are recorded separately.
 */
create or replace function public.valider_compte_rendu(
  p_intervention_id uuid,
  p_contenu         jsonb
)
returns public.comptes_rendus
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_row public.comptes_rendus;
  v_author uuid := (select auth.uid());
begin
  if not public.has_role('chirurgien', 'surveillant', 'chef_service') then
    raise exception 'Seul le chirurgien peut valider un compte-rendu.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.interventions
     where id = p_intervention_id and statut = 'terminee'
  ) then
    -- A report for an operation that has not been closed would describe counts
    -- that are not yet reconciled.
    raise exception 'Intervention non clôturée : compte-rendu impossible.' using errcode = 'P0001';
  end if;

  insert into public.comptes_rendus (intervention_id, contenu, genere_par, genere_at, valide_par, valide_at)
  values (p_intervention_id, p_contenu, v_author, now(), v_author, now())
  on conflict (intervention_id) do update
    set contenu = excluded.contenu,
        valide_par = excluded.valide_par,
        valide_at = excluded.valide_at
  returning * into v_row;

  return v_row;
end;
$fn$;

grant execute on function public.assembler_compte_rendu(uuid) to authenticated;
grant execute on function public.valider_compte_rendu(uuid, jsonb) to authenticated;
