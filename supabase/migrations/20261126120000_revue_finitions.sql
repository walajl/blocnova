-- Code review of 26/11/2026, the last items.

-- 1. A clinician updates only the cases they are on. interventions_update_team let any
-- chirurgien, instrumentiste or panseur change any case (patient, date, room, team,
-- status). Chef de service and surveillante keep interventions_write_admin.
alter policy interventions_update_team on public.interventions
  using (public.has_role('chirurgien', 'instrumentiste', 'panseur')
         and (select auth.uid()) in (chirurgien_id, instrumentiste_id, panseur_id))
  with check (public.has_role('chirurgien', 'instrumentiste', 'panseur')
              and (select auth.uid()) in (chirurgien_id, instrumentiste_id, panseur_id));

-- 2. The 18:00 alert fires once per case and day. The check compared the whole message,
-- which lists the missing trays: any change in availability between two calls posted
-- the alert again, and two simultaneous calls both posted it.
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
  perform pg_advisory_xact_lock(hashtext('alerter_preparation_demain'));
  for r in
    select p.intervention_id, p.numero, min(p.debut) as debut, min(p.acte) as acte,
           string_agg(format('%s × %s', p.quantite - p.associees, p.type_boite), ', ') as manque
      from public.preparation_jour_interne(v_jour) p
     where p.quantite - p.associees > p.disponibles
     group by p.intervention_id, p.numero
  loop
    if exists (select 1 from public.alertes
                where intervention_id = r.intervention_id
                  and message like 'Préparation incomplète pour demain%'
                  and (created_at at time zone 'Africa/Tunis')::date = (now() at time zone 'Africa/Tunis')::date) then
      continue;
    end if;
    v_msg := format('Préparation incomplète pour demain : INT-%s, %s à %s — boîtes manquantes : %s.',
                    lpad(r.numero::text, 4, '0'), r.acte, to_char(r.debut at time zone 'Africa/Tunis', 'HH24:MI'), r.manque);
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

-- 3. Two simultaneous reservations of the same tray no longer both succeed: the tray is
-- locked while the conflict is checked.
create or replace function public.reserver_boite(p_intervention_id uuid, p_boite_id uuid, p_secours boolean default false)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_inter  public.interventions;
  v_boite  public.boites;
  v_autre  bigint;
begin
  if not public.has_role('chef_service', 'surveillant', 'instrumentiste', 'panseur') then
    raise exception 'Rôle non autorisé à réserver une boîte.' using errcode = '42501';
  end if;
  select * into v_inter from public.interventions where id = p_intervention_id;
  if v_inter.id is null then
    raise exception 'Intervention introuvable.' using errcode = 'P0002';
  end if;
  if v_inter.statut in ('terminee', 'annulee') then
    raise exception 'Intervention close : rien à réserver.' using errcode = 'P0001';
  end if;
  select * into v_boite from public.boites where id = p_boite_id for update;
  if v_boite.id is null then
    raise exception 'Boîte introuvable.' using errcode = 'P0002';
  end if;
  if v_boite.statut in ('indisponible', 'perime') then
    raise exception 'Boîte % hors circuit (%) : choisissez-en une autre.', v_boite.code, v_boite.statut using errcode = 'P0001';
  end if;
  if not p_secours then
    v_autre := public.reservation_concurrente(p_boite_id, p_intervention_id);
    if v_autre is not null then
      raise exception 'Boîte % déjà réservée ce jour-là pour INT-%. Réservez-la en secours ou choisissez-en une autre.',
        v_boite.code, lpad(v_autre::text, 4, '0') using errcode = 'P0001';
    end if;
  end if;
  insert into public.reservations_boite (intervention_id, boite_id, secours, reserve_par)
  values (p_intervention_id, p_boite_id, p_secours, (select auth.uid()))
  on conflict (intervention_id, boite_id) do update set secours = excluded.secours;
end;
$$;

-- 4. Consumption per period counts net use. An « entrée » tied to a case is an opening
-- cancelled with « Annuler », not a delivery: it comes off the outflows and the cost.
create or replace function public.consommation_periode(p_debut date, p_fin date)
returns table (consommable_id uuid, code text, libelle text, sorties integer, entrees integer, cout numeric)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.code, c.libelle,
         (coalesce(sum(m.quantite) filter (where m.sens = 'sortie'), 0)
          - coalesce(sum(m.quantite) filter (where m.sens = 'entree' and m.intervention_id is not null), 0))::integer,
         coalesce(sum(m.quantite) filter (where m.sens = 'entree' and m.intervention_id is null), 0)::integer,
         (coalesce(sum(m.quantite) filter (where m.sens = 'sortie'), 0)
          - coalesce(sum(m.quantite) filter (where m.sens = 'entree' and m.intervention_id is not null), 0)) * c.prix_unitaire
    from public.consommables c
    left join public.stock_mouvements m on m.consommable_id = c.id
         and (m.fait_at at time zone 'Africa/Tunis')::date between p_debut and p_fin
   where public.has_role('chef_service', 'surveillant')
   group by c.id
   order by 4 desc, c.libelle
$$;

-- 5. A team message is read per person. One lu_at on the message marked it read for
-- the whole team as soon as one member opened it.
create table if not exists public.message_lectures (
  message_id uuid not null references public.messages(id) on delete cascade,
  profile_id uuid not null references public.profiles(id),
  lu_at      timestamptz not null default now(),
  primary key (message_id, profile_id)
);
alter table public.message_lectures enable row level security;
revoke all on public.message_lectures from anon, authenticated;
grant select on public.message_lectures to authenticated;
drop policy if exists message_lectures_select on public.message_lectures;
create policy message_lectures_select on public.message_lectures
  for select to authenticated using (profile_id = (select auth.uid()));

create or replace function public.marquer_message_lu(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  -- A personal message: its own lu_at, as before.
  update public.messages m
     set lu_at = now()
   where m.id = p_message_id
     and m.lu_at is null
     and m.destinataire_id = (select auth.uid());
  -- A team message: one reading per member.
  insert into public.message_lectures (message_id, profile_id)
  select m.id, (select auth.uid())
    from public.messages m
   where m.id = p_message_id
     and m.equipe_id is not null
     and m.equipe_id = (select p.equipe_id from public.profiles p where p.id = (select auth.uid()))
  on conflict do nothing;
end;
$fn$;
grant execute on function public.marquer_message_lu(uuid) to authenticated;
