-- ============================================================================
-- BlocNova — le résident lit le bloc, et les remarques vont à une équipe
--
--   1. Le résident fait partie de l'équipe soignante pour LIRE : programme,
--      dossiers, alertes, comptes rendus. Il n'écrit rien : aucune garde
--      `has_role` ne l'admet, et les trois écritures directes que l'équipe
--      soignante tenait de ses politiques lui sont retirées ici.
--   2. Carnet, point 7 : « l'équipe A peut laisser des remarques à l'équipe B ;
--      il faut sélectionner l'équipe destinataire ». Les équipes existent donc
--      dans la base, chaque membre du personnel peut en faire partie, et une
--      remarque peut viser une équipe entière en plus (ou à la place) d'un rôle.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Le résident dans l'équipe soignante, en lecture seule.
-- ----------------------------------------------------------------------------
create or replace function public.is_care_team()
returns boolean language sql stable set search_path = ''
as $fn$
  select public.has_role(
    'chef_service', 'surveillant', 'chirurgien', 'instrumentiste', 'panseur', 'resident'
  );
$fn$;

-- Les écritures directes que `is_care_team()` ouvrait. Le résident n'y entre
-- pas : il consulte. (Les actions, elles, passent par des fonctions gardées par
-- rôle, qui ne l'admettent pas.)
alter policy checklists_write on public.checklists_securite
  using (public.is_care_team() and public.auth_role() <> 'resident')
  with check (public.is_care_team() and public.auth_role() <> 'resident');

alter policy alertes_write on public.alertes
  using (public.is_care_team() and public.auth_role() <> 'resident')
  with check (public.is_care_team() and public.auth_role() <> 'resident');

alter policy ai_suggestions_write on public.ai_suggestions
  using (public.is_care_team() and public.auth_role() <> 'resident')
  with check (public.is_care_team() and public.auth_role() <> 'resident');

do $garde$
declare
  v_def text;
begin
  select pg_get_functiondef(oid) into v_def
    from pg_proc where proname = 'journaliser_suggestion' limit 1;
  if v_def is null or v_def !~ 'public\.is_care_team\(\)' then
    raise exception 'journaliser_suggestion : garde is_care_team() introuvable';
  end if;
  execute regexp_replace(v_def, 'public\.is_care_team\(\)',
    '(public.is_care_team() and public.auth_role() <> ''resident'')');
end;
$garde$;

-- ----------------------------------------------------------------------------
-- 2. Les équipes.
-- ----------------------------------------------------------------------------
create table if not exists public.equipes (
  id         uuid primary key default gen_random_uuid(),
  nom        text not null unique check (length(btrim(nom)) between 1 and 60),
  created_at timestamptz not null default now()
);

alter table public.equipes enable row level security;
alter table public.equipes force row level security;

drop policy if exists equipes_select on public.equipes;
create policy equipes_select on public.equipes
  for select to authenticated using (public.auth_role() is not null);

-- Composer les équipes est un acte d'administration du service.
drop policy if exists equipes_write on public.equipes;
create policy equipes_write on public.equipes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop trigger if exists audit_equipes on public.equipes;
create trigger audit_equipes
  after insert or update or delete on public.equipes
  for each row execute function public.audit_trigger();

alter table public.profiles
  add column if not exists equipe_id uuid references public.equipes(id) on delete set null;
create index if not exists idx_profiles_equipe_id on public.profiles (equipe_id);

-- L'équipe de l'utilisateur connecté.
create or replace function public.mon_equipe()
returns uuid language sql stable security definer set search_path = ''
as $fn$
  select equipe_id from public.profiles where id = (select auth.uid());
$fn$;
revoke execute on function public.mon_equipe() from public, anon;
grant execute on function public.mon_equipe() to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Une alerte peut viser une équipe.
-- ----------------------------------------------------------------------------
alter table public.alertes
  add column if not exists destinataire_equipe_id uuid references public.equipes(id) on delete cascade;
create index if not exists idx_alertes_destinataire_equipe_id on public.alertes (destinataire_equipe_id);

-- Un membre d'une équipe qui n'est pas dans l'équipe soignante (un agent de
-- stérilisation, par exemple) lit et acquitte ce qui est adressé à son équipe.
alter policy alertes_select on public.alertes
  using (
    public.is_care_team()
    or destinataire_role = public.auth_role()
    or destinataire_equipe_id = public.mon_equipe()
  );

alter policy alertes_acquittement on public.alertes
  using (destinataire_role = public.auth_role() or destinataire_equipe_id = public.mon_equipe())
  with check (destinataire_role = public.auth_role() or destinataire_equipe_id = public.mon_equipe());

-- Le destinataire qui acquitte ne réécrit pas non plus l'équipe visée.
do $garde$
declare
  v_def text;
begin
  select pg_get_functiondef(oid) into v_def
    from pg_proc where proname = 'guard_acquittement_alerte' limit 1;
  if v_def is null or v_def !~ 'or new\.destinataire_role is distinct from old\.destinataire_role' then
    raise exception 'guard_acquittement_alerte : comparaison du destinataire introuvable';
  end if;
  execute replace(v_def,
    'or new.destinataire_role is distinct from old.destinataire_role',
    'or new.destinataire_role is distinct from old.destinataire_role
     or new.destinataire_equipe_id is distinct from old.destinataire_equipe_id');
end;
$garde$;

-- La boîte de réception : une alerte sans destinataire concerne tout le bloc ;
-- une alerte adressée à un rôle ou à une équipe ne concerne que ceux-là.
create or replace function public.alertes_ouvertes(p_limit integer default 50)
returns table (
  id               uuid,
  intervention_id  uuid,
  severite         public.alert_severity,
  message          text,
  created_at       timestamptz,
  acquittee_at     timestamptz,
  destinataire_role public.app_role
)
language sql
stable
set search_path = ''
as $fn$
  select a.id, a.intervention_id, a.severite, a.message, a.created_at,
         a.acquittee_at, a.destinataire_role
    from public.alertes a
   where a.acquittee_at is null
     and (
       (a.destinataire_role is null and a.destinataire_equipe_id is null)
       or a.destinataire_role = public.auth_role()
       or a.destinataire_equipe_id = public.mon_equipe()
     )
   order by a.severite desc, a.created_at desc
   limit greatest(coalesce(p_limit, 50), 1);
$fn$;

-- ----------------------------------------------------------------------------
-- 4. Remarques : à des rôles, à des équipes, ou aux deux.
-- ----------------------------------------------------------------------------
drop function if exists public.envoyer_remarque(uuid, public.app_role[], text, public.alert_severity);

create or replace function public.envoyer_remarque(
  p_intervention_id uuid,
  p_destinataires   public.app_role[],
  p_message         text,
  p_severite        public.alert_severity default 'info',
  p_equipes         uuid[] default null
)
returns setof public.alertes
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_emetteur uuid := (select auth.uid());
  v_message  text := btrim(coalesce(p_message, ''));
begin
  if not public.is_care_team() then
    raise exception 'Rôle non autorisé à laisser une remarque.' using errcode = '42501';
  end if;

  if v_emetteur is null then
    raise exception 'Session requise.' using errcode = '42501';
  end if;

  if v_message = '' then
    raise exception 'La remarque est vide.' using errcode = 'P0001';
  end if;

  if length(v_message) > 1000 then
    raise exception 'Remarque trop longue (1 000 caractères au plus).' using errcode = 'P0001';
  end if;

  if coalesce(cardinality(p_destinataires), 0) = 0 and coalesce(cardinality(p_equipes), 0) = 0 then
    raise exception 'Choisissez au moins un destinataire.' using errcode = 'P0001';
  end if;

  if p_severite = 'critique' then
    raise exception 'Une remarque ne peut pas être critique : utilisez l''alerte de la checklist.'
      using errcode = 'P0001';
  end if;

  if p_intervention_id is not null
     and not exists (select 1 from public.interventions where id = p_intervention_id) then
    raise exception 'Intervention introuvable.' using errcode = 'P0002';
  end if;

  if exists (select 1 from unnest(coalesce(p_equipes, '{}')) e(id)
              where not exists (select 1 from public.equipes q where q.id = e.id)) then
    raise exception 'Équipe introuvable.' using errcode = 'P0002';
  end if;

  return query
    insert into public.alertes (intervention_id, emetteur_id, destinataire_role, destinataire_equipe_id, severite, message)
    select p_intervention_id, v_emetteur, r, null, p_severite, v_message
      from (select distinct unnest(coalesce(p_destinataires, '{}')) as r) s
    union all
    select p_intervention_id, v_emetteur, null, e, p_severite, v_message
      from (select distinct unnest(coalesce(p_equipes, '{}')) as e) t
    returning *;
end;
$fn$;

revoke execute on function public.envoyer_remarque(uuid, public.app_role[], text, public.alert_severity, uuid[])
  from public, anon;
grant execute on function public.envoyer_remarque(uuid, public.app_role[], text, public.alert_severity, uuid[])
  to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Le résident suit tout le programme : l'heure qui approche le concerne pour
--    tous les actes, comme le chef de service et la surveillante.
-- ----------------------------------------------------------------------------
do $vig$
declare
  v_def text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc where proname = 'vigilances' limit 1;
  if v_def is null or v_def !~ 'public\.has_role\(''chef_service'', ''surveillant''\)\s+or \(select auth\.uid\(\)\) in' then
    raise exception 'vigilances : filtre « intervention proche » introuvable';
  end if;
  execute regexp_replace(v_def,
    'public\.has_role\(''chef_service'', ''surveillant''\)(\s+or \(select auth\.uid\(\)\) in)',
    'public.has_role(''chef_service'', ''surveillant'', ''resident'')\1');
end;
$vig$;
