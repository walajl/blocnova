-- ============================================================================
-- BlocNova 1.7 — what the maquette du 24/11 asks of the database
--
-- 1. Readable numbers, as drawn: « C-1082 » for a cycle, « INT-0261 » for an
--    intervention. Staff say them aloud; a uuid cannot be.
-- 2. activite_recente(): the agent's « Dernières activités ».
-- 3. messages: the maquette's Messages, and the agent ↔ instrumentiste
--    exchange the notes ask for (« signaler une boîte incomplète »).
--
-- Since 30/10/2026 Supabase exposes no new public table to the API by itself:
-- the table below carries its grant beside its policy.
-- ============================================================================

-- 1 --------------------------------------------------------------------------
alter table public.cycles_autoclave
  add column if not exists numero bigint generated always as identity (start with 1001);
alter table public.interventions
  add column if not exists numero bigint generated always as identity (start with 1);
create unique index if not exists cycles_autoclave_numero_key on public.cycles_autoclave (numero);
create unique index if not exists interventions_numero_key on public.interventions (numero);

-- 2 --------------------------------------------------------------------------
/**
 * What happened lately on the trays and cycles this user may see, newest
 * first. Security invoker: each role sees only the rows its policies show, so
 * an agent de stérilisation never sees a case, only the trays.
 */
create or replace function public.activite_recente(p_limite integer default 8)
returns table (quand timestamptz, genre text, autoclave text, boite_code text, cycle_numero bigint)
language sql
stable
security invoker
set search_path = ''
as $fn$
  select e.quand, e.genre, e.autoclave, e.boite_code, e.cycle_numero
    from (
      select c.debut as quand, 'debut_cycle' as genre, a.code as autoclave,
             (select b.code from public.cycle_boites cb join public.boites b on b.id = cb.boite_id
               where cb.cycle_id = c.id order by b.code limit 1) as boite_code,
             c.numero as cycle_numero
        from public.cycles_autoclave c
        join public.autoclaves a on a.id = c.autoclave_id
      union all
      select c.fin, case when c.statut = 'echec' then 'echec_cycle' else 'fin_cycle' end, a.code,
             (select b.code from public.cycle_boites cb join public.boites b on b.id = cb.boite_id
               where cb.cycle_id = c.id order by b.code limit 1),
             c.numero
        from public.cycles_autoclave c
        join public.autoclaves a on a.id = c.autoclave_id
       where c.fin is not null
      union all
      select v.created_at, 'verification_' || v.phase::text, null, b.code, null
        from public.boite_verifications v
        join public.boites b on b.id = v.boite_id
      union all
      select ib.scanne_at, 'scan', null, b.code, null
        from public.intervention_boites ib
        join public.boites b on b.id = ib.boite_id
    ) e
   where e.quand <= now()
   order by e.quand desc
   limit least(greatest(coalesce(p_limite, 8), 1), 50)
$fn$;

grant execute on function public.activite_recente(integer) to authenticated;

-- 3 --------------------------------------------------------------------------
create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  auteur_id       uuid not null references public.profiles(id) on delete restrict,
  destinataire_id uuid references public.profiles(id) on delete restrict,
  equipe_id       uuid references public.equipes(id) on delete restrict,
  boite_id        uuid references public.boites(id) on delete set null,
  intervention_id uuid references public.interventions(id) on delete set null,
  corps           text not null check (char_length(btrim(corps)) between 1 and 1000),
  lu_at           timestamptz,
  created_at      timestamptz not null default now(),
  -- One person or one team, never both, never none.
  constraint messages_un_destinataire check ((destinataire_id is null) <> (equipe_id is null))
);

create index if not exists messages_destinataire_idx on public.messages (destinataire_id, created_at desc);
create index if not exists messages_equipe_idx on public.messages (equipe_id, created_at desc);
create index if not exists messages_auteur_idx on public.messages (auteur_id, created_at desc);

alter table public.messages enable row level security;

-- Read: the author, the person written to, or a member of the team written to.
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages
  for select to authenticated
  using (
    auteur_id = (select auth.uid())
    or destinataire_id = (select auth.uid())
    or equipe_id = (select p.equipe_id from public.profiles p where p.id = (select auth.uid()))
  );

-- No direct write: envoyer_message() and marquer_message_lu() only. The schema's
-- default privileges grant every right to anon and authenticated, TRUNCATE
-- included, which RLS does not cover: take them back, keep the read.
revoke all on public.messages from anon, authenticated;
grant select on public.messages to authenticated;

drop trigger if exists audit_messages on public.messages;
create trigger audit_messages
  after insert or update or delete on public.messages
  for each row execute function public.audit_trigger();

/**
 * Send a message to one colleague or to a team, optionally about a tray or a
 * case. The résident reads and writes nothing, as everywhere else.
 */
create or replace function public.envoyer_message(
  p_corps           text,
  p_destinataire_id uuid default null,
  p_equipe_id       uuid default null,
  p_boite_id        uuid default null,
  p_intervention_id uuid default null
)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_message public.messages;
  v_auteur  uuid := (select auth.uid());
begin
  if not public.has_role('chef_service', 'surveillant', 'chirurgien', 'instrumentiste', 'panseur', 'agent_sterilisation') then
    raise exception 'Rôle non autorisé à envoyer un message.' using errcode = '42501';
  end if;
  if (p_destinataire_id is null) = (p_equipe_id is null) then
    raise exception 'Choisissez une personne ou une équipe.' using errcode = '22023';
  end if;
  if p_destinataire_id = v_auteur then
    raise exception 'Un message s''adresse à quelqu''un d''autre.' using errcode = '22023';
  end if;
  if p_destinataire_id is not null
     and not exists (select 1 from public.profiles where id = p_destinataire_id and actif) then
    raise exception 'Destinataire inconnu ou inactif.' using errcode = '22023';
  end if;
  if p_equipe_id is not null and not exists (select 1 from public.equipes where id = p_equipe_id) then
    raise exception 'Équipe inconnue.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_corps, ''))) not between 1 and 1000 then
    raise exception 'Le message doit faire de 1 à 1000 caractères.' using errcode = '22023';
  end if;

  insert into public.messages (auteur_id, destinataire_id, equipe_id, boite_id, intervention_id, corps)
  values (v_auteur, p_destinataire_id, p_equipe_id, p_boite_id, p_intervention_id, btrim(p_corps))
  returning * into v_message;
  return v_message;
end;
$fn$;

-- ponytail: one read mark per message, shared by a team; per-member marks if a
-- team ever needs to know who exactly has read.
create or replace function public.marquer_message_lu(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  update public.messages m
     set lu_at = now()
   where m.id = p_message_id
     and m.lu_at is null
     and (m.destinataire_id = (select auth.uid())
          or m.equipe_id = (select p.equipe_id from public.profiles p where p.id = (select auth.uid())));
end;
$fn$;

grant execute on function public.envoyer_message(text, uuid, uuid, uuid, uuid) to authenticated;
grant execute on function public.marquer_message_lu(uuid) to authenticated;
