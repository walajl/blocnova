-- ============================================================================
-- BlocNova — remplir le programme opératoire
--
-- Il manquait la première étape de tout le circuit : rien, nulle part dans
-- l'application, ne permettait de PROGRAMMER une intervention. Les six cas
-- venaient du seed. Le chef de service, qui compose le programme du lendemain
-- dans la vraie vie, n'avait aucun écran pour le faire.
--
-- La règle vit ici plutôt que dans l'écran, comme les autres :
--
--   • seuls le chef de service et le surveillant programment ;
--   • une salle ne peut pas accueillir deux interventions au même moment —
--     c'est le conflit que le programme existe pour éviter, et le détecter
--     dans le client laisserait passer deux postes qui enregistrent en même
--     temps ;
--   • le chirurgien désigné doit être chirurgien, l'instrumentiste
--     instrumentiste, le panseur panseur. Sans cela on affecte un agent de
--     stérilisation comme opérateur sans que rien ne proteste.
--
-- La durée prévue vient du catalogue de l'acte si elle n'est pas fournie : le
-- planificateur ne devrait pas avoir à la retaper, et c'est cette valeur que le
-- modèle de durée compare ensuite à la réalité.
-- ============================================================================

create or replace function public.planifier_intervention(
  p_patient_id        uuid,
  p_acte_id           uuid,
  p_salle_id          uuid,
  p_date_prevue       timestamptz,
  p_chirurgien_id     uuid    default null,
  p_instrumentiste_id uuid    default null,
  p_panseur_id        uuid    default null,
  p_urgence           boolean default false,
  p_score_asa         smallint default null,
  p_duree_prevue_min  integer default null
)
returns public.interventions
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_row      public.interventions;
  v_duree    integer;
  v_conflit  text;
begin
  if not public.has_role('chef_service', 'surveillant') then
    raise exception 'Rôle non autorisé à programmer une intervention.'
      using errcode = '42501';
  end if;

  if p_date_prevue is null then
    raise exception 'Une intervention doit porter une date et une heure.'
      using errcode = 'P0001';
  end if;

  -- Chaque rôle désigné doit réellement l'être. Un contrôle par rôle plutôt
  -- qu'un seul message générique : le planificateur doit savoir QUELLE ligne
  -- corriger.
  if p_chirurgien_id is not null
     and not exists (select 1 from public.profiles
                      where id = p_chirurgien_id and role = 'chirurgien' and actif) then
    raise exception 'Le chirurgien désigné n''est pas un chirurgien actif.'
      using errcode = 'P0001';
  end if;

  if p_instrumentiste_id is not null
     and not exists (select 1 from public.profiles
                      where id = p_instrumentiste_id and role = 'instrumentiste' and actif) then
    raise exception 'L''instrumentiste désigné(e) n''est pas un(e) instrumentiste actif(ve).'
      using errcode = 'P0001';
  end if;

  if p_panseur_id is not null
     and not exists (select 1 from public.profiles
                      where id = p_panseur_id and role = 'panseur' and actif) then
    raise exception 'Le panseur désigné n''est pas un panseur actif.'
      using errcode = 'P0001';
  end if;

  -- La durée : celle qu'on donne, sinon celle du catalogue.
  select coalesce(p_duree_prevue_min, a.duree_estimee_min)
    into v_duree
    from public.actes a
   where a.id = p_acte_id;

  if v_duree is null then
    raise exception 'Acte inconnu : impossible d''en déduire une durée.'
      using errcode = 'P0002';
  end if;

  -- Le chevauchement de salle. Deux interventions se chevauchent si l'une
  -- commence avant que l'autre finisse, dans les deux sens. Les cas annulés ne
  -- comptent pas : une annulation libère la salle.
  select string_agg(
           to_char(i.date_prevue, 'HH24:MI') || ' — ' || a.libelle, ', '
           order by i.date_prevue)
    into v_conflit
    from public.interventions i
    join public.actes a on a.id = i.acte_id
   where i.salle_id = p_salle_id
     and i.statut <> 'annulee'
     and i.date_prevue
           < p_date_prevue + make_interval(mins => v_duree)
     and p_date_prevue
           < i.date_prevue + make_interval(mins => coalesce(i.duree_prevue_min,
                                                            a.duree_estimee_min, 60));

  if v_conflit is not null then
    raise exception 'Salle déjà occupée sur ce créneau : %.', v_conflit
      using errcode = 'P0001';
  end if;

  insert into public.interventions (
    patient_id, acte_id, salle_id, date_prevue,
    chirurgien_id, instrumentiste_id, panseur_id,
    statut, urgence, score_asa, duree_prevue_min, is_synthetic
  ) values (
    p_patient_id, p_acte_id, p_salle_id, p_date_prevue,
    p_chirurgien_id, p_instrumentiste_id, p_panseur_id,
    -- Toujours « planifiee » : une intervention naît ouverte, et la garde
    -- d'insertion refuse de toute façon qu'elle naisse terminée.
    'planifiee', coalesce(p_urgence, false), p_score_asa, v_duree, false
  )
  returning * into v_row;

  return v_row;
end;
$fn$;

revoke execute on function public.planifier_intervention(
  uuid, uuid, uuid, timestamptz, uuid, uuid, uuid, boolean, smallint, integer) from public, anon;
grant execute on function public.planifier_intervention(
  uuid, uuid, uuid, timestamptz, uuid, uuid, uuid, boolean, smallint, integer) to authenticated;

-- ----------------------------------------------------------------------------
-- De quoi remplir les listes déroulantes du planificateur.
--
-- `security invoker` : chacun ne voit que ce que ses politiques autorisent. Un
-- panseur qui appellerait cette fonction n'obtiendrait rien d'utile, et la
-- programmation elle-même lui reste refusée.
-- ----------------------------------------------------------------------------
create or replace function public.equipe_disponible()
returns table (id uuid, matricule text, nom text, prenom text, role public.app_role)
language sql
stable
security invoker
set search_path = ''
as $fn$
  select p.id, p.matricule, p.nom, p.prenom, p.role
    from public.profiles p
   where p.actif
     and p.role in ('chirurgien', 'instrumentiste', 'panseur')
   order by p.role, p.nom;
$fn$;

grant execute on function public.equipe_disponible() to authenticated;
