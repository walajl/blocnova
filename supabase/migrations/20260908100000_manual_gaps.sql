-- ============================================================================
-- BlocNova — les deux écarts restants au manuel d'utilisation
--
-- §2 « L'instrumentiste met le temps de cycle »
--     demarrer_cycle() n'admettait que l'agent de stérilisation, le surveillant
--     et le chef de service, et aucune colonne ne portait la durée du cycle.
--     Le manuel confie ce geste à l'instrumentiste ; le code le lui refusait.
--
-- §6 « Une notification est envoyée à l'instrumentiste »
--     Les recommandations du chirurgien — instruments supplémentaires à prévoir,
--     position du patient — étaient enregistrées sur l'intervention et n'étaient
--     lues nulle part. L'instrumentiste, à qui elles sont destinées, n'en savait
--     rien.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- §2. La durée du cycle, et qui le lance.
-- ----------------------------------------------------------------------------
alter table public.cycles_autoclave
  add column if not exists duree_min integer check (duree_min is null or duree_min > 0);

comment on column public.cycles_autoclave.duree_min is
  'Durée programmée du cycle, en minutes. Saisie au lancement — manuel §2.';

create or replace function public.demarrer_cycle(
  p_autoclave_id uuid,
  p_boite_ids    uuid[],
  p_duree_min    integer default null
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
  -- Seul changement de contrôle : l'instrumentiste est admis. Le manuel lui
  -- confie le temps de cycle, donc lui refuser le lancement rendait la consigne
  -- inapplicable. Le reste du corps est inchangé — en particulier le message
  -- d'erreur qui nomme les boîtes fautives et leur statut, plutôt que de compter
  -- combien il y en a.
  if not public.has_role('agent_sterilisation', 'instrumentiste', 'surveillant', 'chef_service') then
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

  insert into public.cycles_autoclave (autoclave_id, operateur_id, debut, statut, duree_min)
  values (p_autoclave_id, v_operator, now(), 'en_cours', p_duree_min)
  returning * into v_cycle;

  insert into public.cycle_boites (cycle_id, boite_id)
  select v_cycle.id, unnest(p_boite_ids);

  update public.boites
     set statut = 'en_cours_sterilisation'
   where id = any(p_boite_ids);

  return v_cycle;
end;
$fn$;

grant execute on function public.demarrer_cycle(uuid, uuid[], integer) to authenticated;

-- L'ancienne signature à deux arguments est retirée : la laisser vivante
-- permettrait d'ouvrir un cycle sans durée sans que rien ne le signale, et deux
-- surcharges rendraient l'appel ambigu depuis PostgREST.
drop function if exists public.demarrer_cycle(uuid, uuid[]);

-- ----------------------------------------------------------------------------
-- §6. La recommandation atteint l'instrumentiste.
--
-- Portée par un déclencheur et non par la méthode qui enregistre l'intervention :
-- la recommandation peut être posée depuis l'écran du chirurgien, par un import,
-- ou par un second client. Le seul endroit qui les voit toutes est la table.
-- ----------------------------------------------------------------------------
create or replace function public.notifier_recommandation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_parts text[] := '{}';
begin
  if new.instruments_supplementaires is not null
     and array_length(new.instruments_supplementaires, 1) > 0 then
    v_parts := v_parts || ('Instruments supplémentaires : '
      || array_to_string(new.instruments_supplementaires, ', '));
  end if;

  if new.position_patient is not null and new.position_patient <> '' then
    v_parts := v_parts || ('Position du patient : ' || new.position_patient);
  end if;

  if array_length(v_parts, 1) is null then
    return new;
  end if;

  -- severite = info : c'est une préparation à prévoir, pas une urgence. Faire
  -- passer cela en critique couvrirait l'écran de l'instrumentiste et banaliserait
  -- la superposition qui, elle, doit rester rare pour rester lue.
  insert into public.alertes
    (intervention_id, emetteur_id, destinataire_role, severite, message)
  values (
    new.id,
    coalesce(new.chirurgien_id, (select auth.uid())),
    'instrumentiste'::public.app_role,
    'info'::public.alert_severity,
    array_to_string(v_parts, ' · ')
  );

  return new;
end;
$fn$;

drop trigger if exists trg_notifier_recommandation on public.interventions;
create trigger trg_notifier_recommandation
  after update on public.interventions
  for each row
  -- Seulement quand la recommandation change réellement : sans cette garde,
  -- chaque changement de statut renverrait la même notification.
  when (
    new.instruments_supplementaires is distinct from old.instruments_supplementaires
    or new.position_patient is distinct from old.position_patient
  )
  execute function public.notifier_recommandation();
