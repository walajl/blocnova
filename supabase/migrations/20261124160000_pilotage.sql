-- ============================================================================
-- BlocNova 2.2 — causes de retard et leurs statistiques, alerte de 18 h sur la
-- préparation du lendemain, charge du personnel, photo d'une non-conformité,
-- anonymisation des patients anciens.
-- ============================================================================

-- 1. Retards -------------------------------------------------------------------
alter table public.interventions
  add column motif_retard text check (motif_retard in ('materiel_indisponible', 'preparation_tardive',
    'consommable_manquant', 'salle_non_prete', 'equipe_incomplete', 'patient_non_pret', 'urgence', 'autre')),
  add column retard_commentaire text check (retard_commentaire is null or length(btrim(retard_commentaire)) <= 500);

create or replace function public.declarer_retard(p_intervention_id uuid, p_motif text, p_commentaire text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_role('chef_service', 'surveillant', 'chirurgien', 'instrumentiste', 'panseur') then
    raise exception 'Rôle non autorisé à déclarer un retard.' using errcode = '42501';
  end if;
  if p_motif = 'autre' and length(btrim(coalesce(p_commentaire, ''))) = 0 then
    raise exception 'Précisez la cause du retard.' using errcode = '22023';
  end if;
  update public.interventions
     set motif_retard = p_motif, retard_commentaire = nullif(btrim(coalesce(p_commentaire, '')), '')
   where id = p_intervention_id;
  if not found then
    raise exception 'Intervention introuvable.' using errcode = 'P0002';
  end if;
end;
$$;

-- Les retards par salle, par acte et par cause, jamais par personne : c'est un
-- outil d'organisation, pas d'évaluation individuelle.
create or replace function public.statistiques_retards(p_debut date, p_fin date)
returns table (dimension text, valeur text, interventions integer, en_retard integer, retard_moyen_min integer)
language sql stable security definer set search_path = ''
as $$
  with base as (
    select coalesce(s.nom, s.code, '—') as salle, a.libelle as acte, i.motif_retard,
           greatest(0, extract(epoch from (i.heure_debut - i.date_prevue)) / 60)::integer as retard
      from public.interventions i
      join public.actes a on a.id = i.acte_id
      left join public.salles s on s.id = i.salle_id
     where public.has_role('chef_service', 'surveillant')
       and i.heure_debut is not null and i.statut <> 'annulee'
       and (i.date_prevue at time zone 'Africa/Tunis')::date between p_debut and p_fin
  )
  select d.dimension, d.valeur, count(*)::integer,
         count(*) filter (where b.retard > 15)::integer,
         coalesce(avg(b.retard) filter (where b.retard > 15), 0)::integer
    from base b
    cross join lateral (values ('salle', b.salle), ('acte', b.acte), ('cause', coalesce(b.motif_retard, 'non_renseigne'))) d(dimension, valeur)
   where d.dimension <> 'cause' or b.retard > 15
   group by d.dimension, d.valeur
   order by d.dimension, 4 desc, d.valeur
$$;

-- 2. Alerte de 18 h --------------------------------------------------------------
-- Une alerte du système n'a pas d'émetteur.
alter table public.alertes alter column emetteur_id drop not null;

create or replace function public.alerte_emetteur()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- L'émetteur est la session qui écrit, jamais une valeur fournie : une alerte
  -- ne se signe pas au nom d'un autre. Sans session (le cron), elle reste « système ».
  new.emetteur_id := coalesce((select auth.uid()), case when current_user in ('anon', 'authenticated') then null else new.emetteur_id end);
  return new;
end;
$$;
create trigger alertes_emetteur before insert on public.alertes
  for each row execute function public.alerte_emetteur();

-- Chaque intervention de demain dont les boîtes ne suffisent pas : une alerte à la
-- surveillante et une à l'instrumentiste du cas. Sans nom de patient.
-- ponytail: appelée par le cron Vercel avec la clé publique (pas de pg_cron sur le
-- projet gratuit). Elle n'écrit que l'état réel de la base et une seule fois par
-- jour et par intervention : l'appeler plus souvent ne produit rien de plus.
create or replace function public.alerter_preparation_demain()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_jour date := (now() at time zone 'Africa/Tunis')::date + 1;
  v_n    integer := 0;
  r      record;
  v_msg  text;
begin
  for r in
    select p.intervention_id, p.numero, min(p.debut) as debut, min(p.acte) as acte,
           string_agg(format('%s × %s', p.quantite - p.associees, p.type_boite), ', ') as manque
      from public.preparation_jour_interne(v_jour) p
     where p.quantite - p.associees > p.disponibles
     group by p.intervention_id, p.numero
  loop
    v_msg := format('Préparation incomplète pour demain : INT-%s, %s à %s — boîtes manquantes : %s.',
                    lpad(r.numero::text, 4, '0'), r.acte, to_char(r.debut at time zone 'Africa/Tunis', 'HH24:MI'), r.manque);
    if exists (select 1 from public.alertes where intervention_id = r.intervention_id and message = v_msg
                 and created_at > now() - interval '20 hours') then
      continue;
    end if;
    insert into public.alertes (intervention_id, destinataire_role, severite, message)
    values (r.intervention_id, 'surveillant', 'warning', v_msg);
    insert into public.alertes (intervention_id, destinataire_id, severite, message)
    select r.intervention_id, i.instrumentiste_id, 'warning', v_msg
      from public.interventions i where i.id = r.intervention_id and i.instrumentiste_id is not null;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- La même requête que preparation_jour, sans la vérification de rôle : le cron n'a pas de session.
create or replace function public.preparation_jour_interne(p_jour date)
returns table (intervention_id uuid, numero bigint, debut timestamptz, acte text, type_boite text,
               quantite integer, associees integer, disponibles integer)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.numero, i.date_prevue, a.libelle, ab.type_boite, ab.quantite,
         (select count(*)::integer from public.intervention_boites ib join public.boites b on b.id = ib.boite_id
           where ib.intervention_id = i.id and b.type = ab.type_boite),
         (select count(*)::integer from public.boites b
           where b.type = ab.type_boite and b.statut = 'sterile'
             and (b.date_expiration is null or b.date_expiration > now()))
    from public.interventions i
    join public.actes a on a.id = i.acte_id
    join public.acte_besoins ab on ab.acte_id = i.acte_id
   where (i.date_prevue at time zone 'Africa/Tunis')::date = p_jour
     and i.statut not in ('annulee', 'terminee')
$$;
revoke all on function public.preparation_jour_interne(date) from public, anon, authenticated;

-- 3. Charge du personnel -------------------------------------------------------------
-- Pour répartir : qui est là ce jour-là, combien d'interventions il a déjà, s'il est de garde.
create or replace function public.charge_personnel(p_jour date)
returns table (profile_id uuid, nom text, prenom text, role text, absent boolean, interventions integer, garde text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.nom, p.prenom, p.role::text,
         exists (select 1 from public.absences_personnel ab where ab.profile_id = p.id and ab.jour = p_jour),
         (select count(*)::integer from public.interventions i
           where (i.date_prevue at time zone 'Africa/Tunis')::date = p_jour and i.statut <> 'annulee'
             and p.id in (i.chirurgien_id, i.instrumentiste_id, i.panseur_id)),
         (select string_agg(g.type, ', ') from public.gardes g where g.profile_id = p.id and g.jour = p_jour)
    from public.profiles p
   where public.has_role('chef_service', 'surveillant') and p.actif and p.role <> 'resident'
   order by 5, 6, p.nom
$$;

-- 4. Photo d'une non-conformité ---------------------------------------------------------
create table public.anomalie_photos (
  id          uuid primary key default gen_random_uuid(),
  anomalie_id uuid not null references public.anomalies(id) on delete cascade,
  mime        text not null check (mime = 'image/jpeg'),
  contenu     text not null check (length(contenu) <= 2800000),  -- ≈ 2 Mo en base64
  ajoute_par  uuid not null references public.profiles(id),
  ajoute_le   timestamptz not null default now()
);
create index anomalie_photos_anomalie_idx on public.anomalie_photos (anomalie_id);
alter table public.anomalie_photos enable row level security;
revoke all on public.anomalie_photos from anon, authenticated;
grant select on public.anomalie_photos to authenticated;
-- Qui lit la non-conformité lit sa photo : la sous-requête passe par la RLS d'anomalies.
create policy anomalie_photos_select on public.anomalie_photos
  for select to authenticated using (exists (select 1 from public.anomalies a where a.id = anomalie_id));

create or replace function public.joindre_photo_anomalie(p_anomalie_id uuid, p_contenu text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_nc public.anomalies;
begin
  if not public.has_role('chef_service', 'surveillant', 'chirurgien', 'instrumentiste', 'panseur', 'agent_sterilisation') then
    raise exception 'Rôle non autorisé.' using errcode = '42501';
  end if;
  select * into v_nc from public.anomalies where id = p_anomalie_id;
  if v_nc.id is null then
    raise exception 'Non-conformité introuvable.' using errcode = 'P0002';
  end if;
  if v_nc.resolue_at is not null then
    raise exception 'Non-conformité clôturée : la photo ne s''ajoute plus.' using errcode = 'P0001';
  end if;
  -- L'agent de stérilisation n'ajoute rien à une non-conformité d'intervention, qu'il ne lit pas.
  if v_nc.intervention_id is not null and public.has_role('agent_sterilisation') then
    raise exception 'Rôle non autorisé.' using errcode = '42501';
  end if;
  if (select count(*) from public.anomalie_photos where anomalie_id = p_anomalie_id) >= 3 then
    raise exception 'Trois photos au plus par non-conformité.' using errcode = 'P0001';
  end if;
  insert into public.anomalie_photos (anomalie_id, mime, contenu, ajoute_par)
  values (p_anomalie_id, 'image/jpeg', p_contenu, (select auth.uid()));
end;
$$;

-- 5. Anonymisation des patients anciens ----------------------------------------------------
-- La durée de conservation est une décision de l'établissement (et de la loi), pas de
-- l'application : le chef de service donne la date. Les traces d'intervention restent ;
-- l'identité et les pièces du dossier disparaissent. Une date de moins d'un an est refusée.
create or replace function public.anonymiser_patients(p_avant date)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if not public.has_role('chef_service') then
    raise exception 'Seul le chef de service anonymise des dossiers.' using errcode = '42501';
  end if;
  if p_avant is null or p_avant > current_date - 365 then
    raise exception 'La date doit être antérieure d''au moins un an.' using errcode = '22023';
  end if;
  select array_agg(p.id) into v_ids
    from public.patients p
   where p.nom <> 'ANONYMISÉ'
     and p.created_at < p_avant
     and not exists (select 1 from public.interventions i where i.patient_id = p.id and i.date_prevue >= p_avant);
  if v_ids is null then
    return 0;
  end if;
  delete from public.documents_patient where patient_id = any (v_ids);
  update public.patients
     set nom = 'ANONYMISÉ', prenom = '—', date_naissance = null, sexe = null, allergies = '{}',
         mrn = 'ANON-' || substr(md5(id::text), 1, 10)
   where id = any (v_ids);
  -- Le journal d'audit a copié l'identité à chaque modification : elle en sort aussi.
  update public.audit_logs
     set old_data = old_data - array['nom', 'prenom', 'date_naissance', 'allergies', 'mrn'],
         new_data = new_data - array['nom', 'prenom', 'date_naissance', 'allergies', 'mrn']
   where table_name = 'patients' and record_id = any (select unnest(v_ids)::text);
  insert into public.audit_logs (actor_id, action, table_name, record_id, new_data)
  values ((select auth.uid()), 'anonymisation', 'patients', p_avant::text, jsonb_build_object('patients', cardinality(v_ids)));
  return cardinality(v_ids);
end;
$$;

do $g$
declare f text;
begin
  foreach f in array array[
    'declarer_retard(uuid, text, text)', 'statistiques_retards(date, date)', 'charge_personnel(date)',
    'joindre_photo_anomalie(uuid, text)', 'anonymiser_patients(date)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$g$;
revoke all on function public.alerter_preparation_demain() from public;
grant execute on function public.alerter_preparation_demain() to anon, authenticated;
