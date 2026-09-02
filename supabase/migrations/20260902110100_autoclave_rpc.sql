-- ============================================================================
-- BlocNova — autoclave cycles
--
-- Status path from the manual: a tray verified and released becomes
-- "en cours de stérilisation", then "stérile" in the réserve stérile — but only
-- once both releases pass. Physico-chemical indicators are read immediately;
-- the biological indicator needs incubation and may land hours later, which is
-- precisely the case that turns into a retrospective recall.
-- ============================================================================

/** Shelf life of a sterile tray. Beyond this it must be reprocessed. */
create or replace function public.duree_validite_sterilisation()
returns interval language sql immutable set search_path = ''
as $fn$ select interval '30 days' $fn$;

/**
 * Load trays into an autoclave and start a cycle.
 *
 * Only trays that passed a pre-sterilisation verification may be loaded. The
 * check is here rather than in the UI because loading an unverified tray is the
 * failure this whole module exists to prevent.
 */
create or replace function public.demarrer_cycle(
  p_autoclave_id uuid,
  p_boite_ids    uuid[]
)
returns public.cycles_autoclave
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_cycle    public.cycles_autoclave;
  v_operator uuid;
  v_invalid  text;
begin
  if not public.has_role('agent_sterilisation', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à démarrer un cycle.' using errcode = '42501';
  end if;

  v_operator := (select auth.uid());
  if v_operator is null then
    raise exception 'Session requise.' using errcode = '42501';
  end if;

  if p_boite_ids is null or array_length(p_boite_ids, 1) is null then
    raise exception 'Aucune boîte sélectionnée pour ce cycle.' using errcode = 'P0001';
  end if;

  select string_agg(b.code || ' (' || b.statut || ')', ', ' order by b.code)
    into v_invalid
    from public.boites b
   where b.id = any(p_boite_ids)
     and b.statut <> 'a_steriliser';

  if v_invalid is not null then
    raise exception 'Boîtes non prêtes pour la stérilisation : %', v_invalid
      using errcode = 'P0001';
  end if;

  insert into public.cycles_autoclave (autoclave_id, operateur_id, debut, statut)
  values (p_autoclave_id, v_operator, now(), 'en_cours')
  returning * into v_cycle;

  insert into public.cycle_boites (cycle_id, boite_id)
  select v_cycle.id, unnest(p_boite_ids);

  update public.boites
     set statut = 'en_cours_sterilisation'
   where id = any(p_boite_ids);

  return v_cycle;
end;
$fn$;

/**
 * Close a cycle by recording both releases.
 *
 * A tray only reaches the réserve stérile when the physico-chemical *and*
 * biological indicators both pass. Either failing sends the whole load to
 * 'contamine' for reprocessing — the conservative direction, since a load whose
 * sterility cannot be proven has to be treated as unsterile.
 *
 * When trays from a failed cycle have already been used,
 * patients_exposes_au_cycle() answers who was exposed.
 */
create or replace function public.cloturer_cycle(
  p_cycle_id    uuid,
  p_physico     boolean,
  p_biologique  boolean,
  p_temperature numeric default null,
  p_pression    numeric default null,
  p_commentaire text    default null
)
returns public.cycles_autoclave
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_cycle   public.cycles_autoclave;
  v_reussi  boolean;
begin
  if not public.has_role('agent_sterilisation', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à clôturer un cycle.' using errcode = '42501';
  end if;

  select * into v_cycle from public.cycles_autoclave where id = p_cycle_id for update;
  if not found then
    raise exception 'Cycle introuvable.' using errcode = 'P0002';
  end if;

  if v_cycle.statut <> 'en_cours' then
    -- Idempotent: a retry after a dropped connection must not error, or the
    -- operator will assume the cycle never closed and try to force it.
    return v_cycle;
  end if;

  -- Absent is not the same as passed. An indicator that was never read leaves
  -- sterility unproven, so it is treated as a failure.
  v_reussi := coalesce(p_physico, false) and coalesce(p_biologique, false);

  update public.cycles_autoclave
     set fin = now(),
         statut = case when v_reussi then 'termine'::public.cycle_status
                       else 'echec'::public.cycle_status end,
         temperature_c = p_temperature,
         pression_bar  = p_pression,
         validation_physico_chimique = p_physico,
         test_biologique = p_biologique,
         commentaire = p_commentaire
   where id = p_cycle_id
  returning * into v_cycle;

  if v_reussi then
    update public.boites b
       set statut = 'sterile',
           date_sterilisation = now(),
           date_expiration = now() + public.duree_validite_sterilisation(),
           cycle_count = b.cycle_count + 1
     where b.id in (select cb.boite_id from public.cycle_boites cb where cb.cycle_id = p_cycle_id);
  else
    update public.boites
       set statut = 'contamine'
     where id in (select cb.boite_id from public.cycle_boites cb where cb.cycle_id = p_cycle_id);
  end if;

  return v_cycle;
end;
$fn$;

grant execute on function public.duree_validite_sterilisation() to authenticated;
grant execute on function public.demarrer_cycle(uuid, uuid[]) to authenticated;
grant execute on function public.cloturer_cycle(uuid, boolean, boolean, numeric, numeric, text) to authenticated;
