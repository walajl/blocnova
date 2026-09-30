-- ============================================================================
-- BlocNova — temps opératoire et anomalies (carnet du 19/09, points 13 et 10)
--
--   13. « Le temps d'opération est mis par l'instrumentiste et le chirurgien. »
--       Jusqu'ici l'heure de début était posée par le bouton « démarrer » du
--       panseur, et l'équipe pouvait réécrire les deux heures par un UPDATE
--       direct. Une fonction dédiée fixe qui les renseigne et ce qui est
--       plausible.
--   10. « Gestion des anomalies pendant l'intervention (panseur + instrumentiste) » :
--       déclarer, suivre, résoudre ; la surveillante et le chirurgien sont
--       prévenus.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Le temps opératoire.
--
-- Le chirurgien renseigne le temps de SON acte ; l'instrumentiste, celui de
-- l'acte auquel il participe. L'heure est « maintenant » par défaut, et peut
-- être corrigée (un début noté après coup), mais jamais dans le futur ni plus
-- de douze heures en arrière. La clôture conserve l'heure de fin saisie.
-- ----------------------------------------------------------------------------
create or replace function public.enregistrer_temps_operatoire(
  p_intervention_id uuid,
  p_moment          text,
  p_heure           timestamptz default null
)
returns public.interventions
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_moi   uuid := (select auth.uid());
  v_heure timestamptz := coalesce(p_heure, now());
  v_row   public.interventions;
begin
  if not public.has_role('chirurgien', 'instrumentiste') then
    raise exception 'Le temps opératoire est renseigné par le chirurgien ou l''instrumentiste.'
      using errcode = '42501';
  end if;

  if p_moment not in ('debut', 'fin') then
    raise exception 'Moment inconnu : %.', p_moment using errcode = 'P0001';
  end if;

  select * into v_row from public.interventions where id = p_intervention_id for update;
  if not found then
    raise exception 'Intervention introuvable.' using errcode = 'P0002';
  end if;

  if public.has_role('chirurgien') and v_row.chirurgien_id is distinct from v_moi then
    raise exception 'Le chirurgien renseigne le temps de son propre acte.' using errcode = '42501';
  end if;

  if v_heure > now() + interval '5 minutes' then
    raise exception 'Heure dans le futur : %.', to_char(v_heure at time zone 'Africa/Tunis', 'HH24:MI')
      using errcode = 'P0001';
  end if;
  if v_heure < now() - interval '12 hours' then
    raise exception 'Heure trop ancienne pour cet acte.' using errcode = 'P0001';
  end if;

  if p_moment = 'debut' then
    if v_row.statut not in ('patient_pret', 'en_cours') then
      raise exception 'Le début se note quand le patient est prêt ou l''acte en cours.' using errcode = 'P0001';
    end if;
    if v_row.heure_fin is not null and v_heure >= v_row.heure_fin then
      raise exception 'Le début doit précéder la fin.' using errcode = 'P0001';
    end if;
    update public.interventions
       set heure_debut = v_heure, statut = 'en_cours'
     where id = p_intervention_id
    returning * into v_row;
  else
    if v_row.statut <> 'en_cours' then
      raise exception 'La fin se note pendant l''acte, avant la clôture.' using errcode = 'P0001';
    end if;
    if v_row.heure_debut is null or v_heure <= v_row.heure_debut then
      raise exception 'La fin doit suivre le début de l''acte.' using errcode = 'P0001';
    end if;
    update public.interventions set heure_fin = v_heure where id = p_intervention_id
    returning * into v_row;
  end if;

  return v_row;
end;
$fn$;

revoke execute on function public.enregistrer_temps_operatoire(uuid, text, timestamptz) from public, anon;
grant execute on function public.enregistrer_temps_operatoire(uuid, text, timestamptz) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Les anomalies.
-- ----------------------------------------------------------------------------
create table if not exists public.anomalies (
  id              uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references public.interventions(id) on delete cascade,
  categorie       text not null check (categorie in ('materiel', 'sterilite', 'patient', 'comptage', 'autre')),
  description     text not null check (length(btrim(description)) between 1 and 1000),
  declaree_par    uuid not null references public.profiles(id),
  declaree_at     timestamptz not null default now(),
  resolution      text check (resolution is null or length(btrim(resolution)) between 1 and 1000),
  resolue_par     uuid references public.profiles(id),
  resolue_at      timestamptz
);

create index if not exists idx_anomalies_intervention on public.anomalies (intervention_id);
create index if not exists idx_anomalies_ouvertes on public.anomalies (declaree_at) where resolue_at is null;
create index if not exists idx_anomalies_declaree_par on public.anomalies (declaree_par);
create index if not exists idx_anomalies_resolue_par on public.anomalies (resolue_par);

alter table public.anomalies enable row level security;
alter table public.anomalies force row level security;

-- Lecture par l'équipe soignante ; aucune écriture directe : tout passe par
-- les deux fonctions ci-dessous.
drop policy if exists anomalies_select on public.anomalies;
create policy anomalies_select on public.anomalies
  for select to authenticated using (public.is_care_team());

drop trigger if exists audit_anomalies on public.anomalies;
create trigger audit_anomalies
  after insert or update or delete on public.anomalies
  for each row execute function public.audit_trigger();

create or replace function public.declarer_anomalie(
  p_intervention_id uuid,
  p_categorie       text,
  p_description     text
)
returns public.anomalies
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_moi    uuid := (select auth.uid());
  v_statut public.intervention_status;
  v_salle  text;
  v_texte  text := btrim(coalesce(p_description, ''));
  v_row    public.anomalies;
begin
  if not public.has_role('panseur', 'instrumentiste') then
    raise exception 'Une anomalie est déclarée par le panseur ou l''instrumentiste.' using errcode = '42501';
  end if;

  select i.statut, s.code into v_statut, v_salle
    from public.interventions i left join public.salles s on s.id = i.salle_id
   where i.id = p_intervention_id;
  if v_statut is null then
    raise exception 'Intervention introuvable.' using errcode = 'P0002';
  end if;
  if v_statut not in ('patient_pret', 'en_cours') then
    raise exception 'Une anomalie se déclare pendant l''intervention.' using errcode = 'P0001';
  end if;

  if p_categorie not in ('materiel', 'sterilite', 'patient', 'comptage', 'autre') then
    raise exception 'Catégorie inconnue : %.', p_categorie using errcode = 'P0001';
  end if;
  if v_texte = '' or length(v_texte) > 1000 then
    raise exception 'Décrivez l''anomalie (1 000 caractères au plus).' using errcode = 'P0001';
  end if;

  insert into public.anomalies (intervention_id, categorie, description, declaree_par)
  values (p_intervention_id, p_categorie, v_texte, v_moi)
  returning * into v_row;

  -- La surveillante et le chirurgien sont prévenus, sans alerte critique :
  -- l'urgence vitale passe par l'alerte de la checklist.
  insert into public.alertes (intervention_id, emetteur_id, destinataire_role, severite, message)
  select p_intervention_id, v_moi, r, 'warning',
         format('Anomalie (%s) en %s : %s', p_categorie, coalesce(v_salle, 'salle'), v_texte)
    from unnest(array['surveillant', 'chirurgien']::public.app_role[]) r;

  return v_row;
end;
$fn$;

revoke execute on function public.declarer_anomalie(uuid, text, text) from public, anon;
grant execute on function public.declarer_anomalie(uuid, text, text) to authenticated;

create or replace function public.resoudre_anomalie(
  p_anomalie_id uuid,
  p_resolution  text
)
returns public.anomalies
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_texte text := btrim(coalesce(p_resolution, ''));
  v_row   public.anomalies;
begin
  if not public.has_role('panseur', 'instrumentiste', 'surveillant') then
    raise exception 'Rôle non autorisé à résoudre une anomalie.' using errcode = '42501';
  end if;
  if v_texte = '' or length(v_texte) > 1000 then
    raise exception 'Indiquez ce qui a été fait (1 000 caractères au plus).' using errcode = 'P0001';
  end if;

  update public.anomalies
     set resolution = v_texte, resolue_par = (select auth.uid()), resolue_at = now()
   where id = p_anomalie_id and resolue_at is null
  returning * into v_row;

  if not found then
    raise exception 'Anomalie introuvable ou déjà résolue.' using errcode = 'P0002';
  end if;
  return v_row;
end;
$fn$;

revoke execute on function public.resoudre_anomalie(uuid, text) from public, anon;
grant execute on function public.resoudre_anomalie(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Les vigilances gagnent les anomalies ouvertes (chef de service,
--    surveillante). Redéfinies en entier ; le résident y suit déjà tout le
--    programme.
-- ----------------------------------------------------------------------------
create or replace function public.vigilances()
returns table (
  genre           text,
  severite        public.alert_severity,
  message         text,
  intervention_id uuid,
  salle_id        uuid,
  echeance        timestamptz
)
language sql
stable
security definer
set search_path = ''
as $fn$
  -- L'heure approche : 30 minutes avant. Le personnel de salle ne voit que ses
  -- propres actes ; le chef de service, la surveillante et le résident voient
  -- tout le bloc.
  select 'intervention_proche', 'warning'::public.alert_severity,
         format('%s à %s en %s, dans %s min.',
                a.libelle,
                to_char(i.date_prevue at time zone 'Africa/Tunis', 'HH24:MI'),
                coalesce(s.code, 'salle non attribuée'),
                greatest(0, ceil(extract(epoch from (i.date_prevue - now())) / 60))::int),
         i.id, i.salle_id, i.date_prevue
    from public.interventions i
    join public.actes a on a.id = i.acte_id
    left join public.salles s on s.id = i.salle_id
   where public.is_care_team()
     and i.statut in ('planifiee', 'patient_pret')
     and i.date_prevue between now() and now() + interval '30 minutes'
     and (public.has_role('chef_service', 'surveillant', 'resident')
          or (select auth.uid()) in (i.chirurgien_id, i.instrumentiste_id, i.panseur_id))

  union all

  -- Un plateau encore dans l'autoclave pour un acte qui commence dans l'heure,
  -- et aucun plateau stérile de la spécialité pour le remplacer.
  select 'plateau_en_sterilisation', 'warning'::public.alert_severity,
         format('Intervention %s à %s en %s : aucun plateau %s stérile disponible, %s encore en stérilisation.',
                split_part(a.code, '-', 1),
                to_char(i.date_prevue at time zone 'Africa/Tunis', 'HH24:MI'),
                coalesce(s.code, 'salle non attribuée'),
                split_part(a.code, '-', 1),
                (select string_agg(b.code, ', ' order by b.code)
                   from public.boites b
                  where b.type = split_part(a.code, '-', 1)
                    and b.statut = 'en_cours_sterilisation')),
         i.id, i.salle_id, i.date_prevue
    from public.interventions i
    join public.actes a on a.id = i.acte_id
    left join public.salles s on s.id = i.salle_id
   where public.has_role('chef_service', 'surveillant', 'instrumentiste', 'panseur', 'agent_sterilisation')
     and i.statut in ('planifiee', 'patient_pret')
     and i.date_prevue between now() and now() + interval '60 minutes'
     and not exists (select 1 from public.intervention_boites ib where ib.intervention_id = i.id)
     and not exists (select 1 from public.boites b
                      where b.type = split_part(a.code, '-', 1)
                        and b.statut = 'sterile'
                        and (b.date_expiration is null or b.date_expiration > now()))
     and exists (select 1 from public.boites b
                  where b.type = split_part(a.code, '-', 1)
                    and b.statut = 'en_cours_sterilisation')

  union all

  -- Une salle toujours en nettoyage vingt minutes après la fin de son dernier
  -- acte : elle n'a pas été déclarée propre. C'est la surveillante qui relance.
  select 'salle_non_nettoyee', 'warning'::public.alert_severity,
         format('%s non déclarée propre depuis la fin de l''intervention (%s).',
                s.code,
                to_char(fin.heure_fin at time zone 'Africa/Tunis', 'HH24:MI')),
         null::uuid, s.id, fin.heure_fin + interval '20 minutes'
    from public.salles s
    cross join lateral (
      select max(i.heure_fin) as heure_fin
        from public.interventions i
       where i.salle_id = s.id and i.heure_fin is not null
    ) fin
   where public.has_role('chef_service', 'surveillant')
     and s.statut = 'nettoyage'
     and coalesce(fin.heure_fin, s.updated_at) < now() - interval '20 minutes'

  union all

  -- Une anomalie déclarée pendant un acte et pas encore résolue.
  select 'anomalie_ouverte', 'warning'::public.alert_severity,
         format('Anomalie (%s) en %s : %s', an.categorie, coalesce(s.code, 'salle'), an.description),
         an.intervention_id, i.salle_id, an.declaree_at
    from public.anomalies an
    join public.interventions i on i.id = an.intervention_id
    left join public.salles s on s.id = i.salle_id
   where public.has_role('chef_service', 'surveillant')
     and an.resolue_at is null

   order by 6 nulls last;
$fn$;

revoke execute on function public.vigilances() from public, anon;
grant execute on function public.vigilances() to authenticated;
