-- ============================================================================
-- BlocNova — « Patient prêt » appelle l'équipe de l'acte
--
-- Carnet : « Patient prêt = signale à toute l'équipe pour se présenter et
-- faire le lavage. » Le statut changeait sans prévenir personne.
--
-- Une alerte visait un rôle ou une équipe ; un appel en salle vise des
-- personnes : le chirurgien, l'instrumentiste et le panseur de CET acte, pas
-- tous les chirurgiens du bloc. D'où un destinataire nominatif, que la boîte
-- de réception, l'acquittement et sa garde connaissent désormais.
-- ============================================================================

alter table public.alertes
  add column if not exists destinataire_id uuid references public.profiles(id) on delete cascade;
create index if not exists idx_alertes_destinataire_id on public.alertes (destinataire_id)
  where destinataire_id is not null;

-- Le destinataire nommé acquitte son appel, comme un rôle ou une équipe le sien.
alter policy alertes_acquittement on public.alertes
  using (
    destinataire_role = public.auth_role()
    or destinataire_equipe_id = public.mon_equipe()
    or destinataire_id = (select auth.uid())
  )
  with check (
    destinataire_role = public.auth_role()
    or destinataire_equipe_id = public.mon_equipe()
    or destinataire_id = (select auth.uid())
  );

-- La garde de l'acquittement, pour tout le monde désormais. Elle laissait
-- l'équipe soignante réécrire une alerte entière (message, destinataire) par un
-- simple UPDATE ; rien dans l'application ne le fait : seules les fonctions de
-- la base créent les alertes, et l'écran ne fait que les acquitter. Un appel
-- nominatif, lui, ne s'acquitte que par son destinataire : sinon un collègue
-- l'effacerait de l'écran de celui qu'on appelle.
create or replace function public.guard_acquittement_alerte()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if (select auth.uid()) is null then
    return new; -- écriture d'administration
  end if;

  if old.destinataire_id is not null and old.destinataire_id <> (select auth.uid()) then
    raise exception 'Cet appel est adressé à quelqu''un d''autre : lui seul l''acquitte.'
      using errcode = '42501';
  end if;

  if new.intervention_id is distinct from old.intervention_id
     or new.emetteur_id is distinct from old.emetteur_id
     or new.destinataire_role is distinct from old.destinataire_role
     or new.destinataire_equipe_id is distinct from old.destinataire_equipe_id
     or new.destinataire_id is distinct from old.destinataire_id
     or new.severite is distinct from old.severite
     or new.message is distinct from old.message
     or new.created_at is distinct from old.created_at then
    raise exception 'Seul l''acquittement peut être modifié sur cette alerte.'
      using errcode = '42501';
  end if;

  return new;
end;
$fn$;

-- La boîte de réception : une alerte nominative ne concerne que son destinataire,
-- et l'écran sait qu'elle lui est adressée (l'appel en salle prend l'écran).
drop function if exists public.alertes_ouvertes(integer);
create function public.alertes_ouvertes(p_limit integer default 50)
returns table (
  id                uuid,
  intervention_id   uuid,
  severite          public.alert_severity,
  message           text,
  created_at        timestamptz,
  acquittee_at      timestamptz,
  destinataire_role public.app_role,
  personnelle       boolean
)
language sql
stable
set search_path = ''
as $fn$
  select a.id, a.intervention_id, a.severite, a.message, a.created_at,
         a.acquittee_at, a.destinataire_role,
         a.destinataire_id is not null
    from public.alertes a
   where a.acquittee_at is null
     and (
       (a.destinataire_role is null and a.destinataire_equipe_id is null and a.destinataire_id is null)
       or a.destinataire_role = public.auth_role()
       or a.destinataire_equipe_id = public.mon_equipe()
       or a.destinataire_id = (select auth.uid())
     )
   order by a.severite desc, a.created_at desc
   limit greatest(coalesce(p_limit, 50), 1);
$fn$;
revoke execute on function public.alertes_ouvertes(integer) from public, anon;
grant execute on function public.alertes_ouvertes(integer) to authenticated;

-- L'appel : à chaque passage à « patient prêt », une alerte par membre de
-- l'équipe de l'acte, sauf celui qui vient de le déclarer.
create or replace function public.appeler_equipe_patient_pret()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_auteur  uuid := (select auth.uid());
  v_message text;
begin
  if v_auteur is null then
    return new; -- une écriture d'administration (semis, migration) n'appelle personne
  end if;

  select 'Patient prêt : ' || a.libelle
         || coalesce(' · ' || coalesce(s.nom, s.code), '')
         || '. Présentez-vous pour le lavage chirurgical.'
    into v_message
    from public.actes a
    left join public.salles s on s.id = new.salle_id
   where a.id = new.acte_id;

  insert into public.alertes (intervention_id, emetteur_id, destinataire_id, severite, message)
  select new.id, v_auteur, membre, 'warning', v_message
    from (select distinct unnest(array[new.chirurgien_id, new.instrumentiste_id, new.panseur_id]) as membre) m
   where membre is not null and membre <> v_auteur;

  return new;
end;
$fn$;

drop trigger if exists trg_appeler_equipe_patient_pret on public.interventions;
create trigger trg_appeler_equipe_patient_pret
  after update of statut on public.interventions
  for each row
  when (new.statut = 'patient_pret' and old.statut is distinct from 'patient_pret')
  execute function public.appeler_equipe_patient_pret();
