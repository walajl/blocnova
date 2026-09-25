-- ============================================================================
-- BlocNova — les vigilances du carnet du 19/09 (« Autre idée »)
--
--   • alerte quand l'heure de l'opération approche (chirurgien, instrumentiste) ;
--   • une boîte encore en stérilisation alors que l'intervention commence
--     bientôt → alerter l'équipe ;
--   • une salle non déclarée propre après l'intervention → la surveillante.
--
-- Ces trois alertes dépendent de l'heure, pas d'un changement de ligne : aucun
-- déclencheur ne peut les lever au bon moment, et une tâche planifiée serait
-- un composant de plus à superviser sur le serveur de l'hôpital. Elles sont
-- donc calculées à la lecture, par `vigilances()`, que l'écran interroge
-- chaque minute. Rien n'est stocké, rien ne peut rester périmé.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. La salle suit l'intervention.
--
-- `salles.statut` n'était écrit par personne : une salle restait « libre »
-- après une opération, et rien ne signalait qu'elle devait être nettoyée. Elle
-- passe désormais en « nettoyage » dès que l'acte qui l'occupait se termine
-- (ou s'interrompt), et y reste jusqu'à ce qu'on la déclare propre.
-- ----------------------------------------------------------------------------
create or replace function public.salle_apres_acte()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.salle_id is not null
     and old.statut = 'en_cours'
     and new.statut in ('terminee', 'annulee') then
    update public.salles set statut = 'nettoyage' where id = new.salle_id;
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_salle_apres_acte on public.interventions;
create trigger trg_salle_apres_acte
  after update of statut on public.interventions
  for each row execute function public.salle_apres_acte();

-- ----------------------------------------------------------------------------
-- 2. Déclarer une salle propre.
--
-- Le panseur, l'instrumentiste ou la surveillante — ceux qui sont en salle.
-- Seule une salle en nettoyage se déclare propre : une salle en maintenance ne
-- redevient pas disponible par ce chemin.
-- ----------------------------------------------------------------------------
create or replace function public.declarer_salle_propre(p_salle_id uuid)
returns public.salles
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_row public.salles;
begin
  if not public.has_role('panseur', 'instrumentiste', 'surveillant') then
    raise exception 'Rôle non autorisé à déclarer une salle propre.' using errcode = '42501';
  end if;

  update public.salles set statut = 'libre'
   where id = p_salle_id and statut = 'nettoyage'
  returning * into v_row;

  if not found then
    raise exception 'Cette salle n''est pas en nettoyage.' using errcode = 'P0001';
  end if;

  return v_row;
end;
$fn$;

revoke execute on function public.declarer_salle_propre(uuid) from public, anon;
grant execute on function public.declarer_salle_propre(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Les vigilances du moment, pour l'appelant.
--
-- `security definer` parce que l'agent de stérilisation ne lit aucune
-- intervention (RLS) et doit pourtant savoir qu'un plateau est attendu au bloc.
-- Chaque genre choisit donc lui-même ses destinataires, et la ligne rendue à
-- l'agent ne porte que la spécialité, l'heure et la salle — jamais le patient.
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
  -- propres actes ; le chef de service et la surveillante voient tout le bloc.
  select 'intervention_proche', 'warning'::public.alert_severity,
         format('%s à %s en %s — dans %s min.',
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
     and (public.has_role('chef_service', 'surveillant')
          or (select auth.uid()) in (i.chirurgien_id, i.instrumentiste_id, i.panseur_id))

  union all

  -- Un plateau encore dans l'autoclave pour un acte qui commence dans l'heure,
  -- et aucun plateau stérile de la spécialité pour le remplacer. Le type de
  -- boîte est la spécialité (ORT, VIS…), préfixe du code de l'acte.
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

   order by 6 nulls last;
$fn$;

revoke execute on function public.vigilances() from public, anon;
grant execute on function public.vigilances() to authenticated;
