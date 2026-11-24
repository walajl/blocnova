-- ============================================================================
-- BlocNova 2.1 — réservation et remplacement des boîtes, historique, boîtes
-- immobilisées, versions de composition, coûts, tâches de la stérilisation.
-- ============================================================================

-- 1. Réservations ------------------------------------------------------------
-- Une boîte est réservée pour une intervention. Une réservation « de secours »
-- n'engage pas la boîte : plusieurs interventions peuvent compter sur la même.
create table public.reservations_boite (
  intervention_id uuid not null references public.interventions(id) on delete cascade,
  boite_id        uuid not null references public.boites(id) on delete cascade,
  secours         boolean not null default false,
  reserve_par     uuid references public.profiles(id),
  reserve_le      timestamptz not null default now(),
  primary key (intervention_id, boite_id)
);
create index reservations_boite_boite_idx on public.reservations_boite (boite_id);
alter table public.reservations_boite enable row level security;
revoke all on public.reservations_boite from anon, authenticated;
grant select on public.reservations_boite to authenticated;
create policy reservations_boite_select on public.reservations_boite
  for select to authenticated using (public.auth_role() is not null);

-- L'intervention qui tient déjà cette boîte le même jour (Tunis), hors secours.
create or replace function public.reservation_concurrente(p_boite_id uuid, p_intervention_id uuid)
returns bigint
language sql stable security definer set search_path = ''
as $$
  select i.numero
    from public.reservations_boite r
    join public.interventions i on i.id = r.intervention_id
    join public.interventions moi on moi.id = p_intervention_id
   where r.boite_id = p_boite_id and not r.secours
     and r.intervention_id <> p_intervention_id
     and i.statut not in ('terminee', 'annulee')
     and (i.date_prevue at time zone 'Africa/Tunis')::date = (moi.date_prevue at time zone 'Africa/Tunis')::date
   limit 1
$$;
revoke all on function public.reservation_concurrente(uuid, uuid) from public, anon;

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
  select * into v_boite from public.boites where id = p_boite_id;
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

create or replace function public.annuler_reservation(p_intervention_id uuid, p_boite_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_role('chef_service', 'surveillant', 'instrumentiste', 'panseur') then
    raise exception 'Rôle non autorisé à annuler une réservation.' using errcode = '42501';
  end if;
  delete from public.reservations_boite where intervention_id = p_intervention_id and boite_id = p_boite_id;
end;
$$;

-- Le scan refuse une boîte que tient une autre intervention du jour. Le reste
-- est la fonction de 1.0 à l'identique.
create or replace function public.scanner_boite_intervention(p_intervention_id uuid, p_qr_hash text)
returns public.boites
language plpgsql security definer set search_path = ''
as $$
declare
  v_boite   public.boites;
  v_scanner uuid;
  v_autre   bigint;
begin
  if not public.has_role('instrumentiste', 'panseur', 'surveillant') then
    raise exception 'Rôle non autorisé à scanner un plateau.' using errcode = '42501';
  end if;
  v_scanner := (select auth.uid());
  if v_scanner is null then
    raise exception 'Session requise.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.interventions where id = p_intervention_id) then
    raise exception 'Intervention introuvable.' using errcode = 'P0002';
  end if;
  select * into v_boite from public.boites where qr_hash = p_qr_hash for update;
  if not found then
    raise exception 'QR code non reconnu.' using errcode = 'P0002';
  end if;
  if v_boite.statut <> 'sterile' then
    raise exception 'Plateau % non stérile (statut : %). Utilisation impossible.',
      v_boite.code, v_boite.statut using errcode = 'P0001';
  end if;
  if v_boite.date_expiration is not null and v_boite.date_expiration <= now() then
    raise exception 'Plateau % périmé le %. Retraitement requis.',
      v_boite.code, to_char(v_boite.date_expiration, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  v_autre := public.reservation_concurrente(v_boite.id, p_intervention_id);
  if v_autre is not null then
    raise exception 'Plateau % réservé pour INT-% ce jour-là. Prenez une autre boîte ou faites annuler la réservation.',
      v_boite.code, lpad(v_autre::text, 4, '0') using errcode = 'P0001';
  end if;

  insert into public.intervention_boites (intervention_id, boite_id, scanne_at, scanne_par, sterilite_confirmee)
  values (p_intervention_id, v_boite.id, now(), v_scanner, true)
  on conflict (intervention_id, boite_id) do update
    set scanne_at = excluded.scanne_at, scanne_par = excluded.scanne_par, sterilite_confirmee = true;
  update public.boites set statut = 'en_utilisation' where id = v_boite.id returning * into v_boite;
  return v_boite;
end;
$$;

-- 2. Remplacements -------------------------------------------------------------
create table public.remplacements_boite (
  id              uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references public.interventions(id) on delete cascade,
  ancienne_id     uuid not null references public.boites(id),
  nouvelle_id     uuid not null references public.boites(id),
  motif           text not null check (length(btrim(motif)) between 1 and 500),
  valide_par      uuid not null references public.profiles(id),
  valide_le       timestamptz not null default now()
);
alter table public.remplacements_boite enable row level security;
revoke all on public.remplacements_boite from anon, authenticated;
grant select on public.remplacements_boite to authenticated;
create policy remplacements_boite_select on public.remplacements_boite
  for select to authenticated using (public.auth_role() is not null);

-- Ce qui peut remplacer une boîte : une boîte stérile du même type, ou un
-- sachet stérile qui contient au moins un de ses instruments. Sans patient.
create or replace function public.remplacements_possibles(p_boite_id uuid)
returns table (boite_id uuid, code text, libelle text, type text, emplacement text, date_expiration timestamptz,
               sachet boolean, instruments_communs integer)
language sql stable security definer set search_path = ''
as $$
  select b.id, b.code, b.libelle, b.type, b.emplacement, b.date_expiration, b.type = 'sachet',
         (select count(*)::integer from public.boite_instruments x
            join public.boite_instruments y on y.instrument_id = x.instrument_id
           where x.boite_id = b.id and y.boite_id = p_boite_id)
    from public.boites b, public.boites ref
   where ref.id = p_boite_id and b.id <> ref.id
     and public.auth_role() is not null
     and b.statut = 'sterile' and (b.date_expiration is null or b.date_expiration > now())
     and not exists (select 1 from public.reservations_boite r join public.interventions i on i.id = r.intervention_id
                      where r.boite_id = b.id and not r.secours and i.statut not in ('terminee', 'annulee')
                        and (i.date_prevue at time zone 'Africa/Tunis')::date = (now() at time zone 'Africa/Tunis')::date)
     and (b.type = ref.type
          or (b.type = 'sachet' and exists (select 1 from public.boite_instruments x
                 join public.boite_instruments y on y.instrument_id = x.instrument_id
                where x.boite_id = b.id and y.boite_id = ref.id)))
   order by (b.type = ref.type) desc, b.date_expiration nulls last
$$;

create or replace function public.remplacer_boite(p_intervention_id uuid, p_ancienne_id uuid, p_nouvelle_id uuid, p_motif text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_role('chef_service', 'surveillant', 'instrumentiste', 'panseur') then
    raise exception 'Rôle non autorisé à valider un remplacement.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motif, ''))) = 0 then
    raise exception 'Indiquez le motif du remplacement.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.remplacements_possibles(p_ancienne_id) r where r.boite_id = p_nouvelle_id) then
    raise exception 'Cette boîte ne peut pas remplacer l''autre (non stérile, périmée, déjà réservée ou sans instrument commun).'
      using errcode = 'P0001';
  end if;
  delete from public.reservations_boite where intervention_id = p_intervention_id and boite_id = p_ancienne_id;
  perform public.reserver_boite(p_intervention_id, p_nouvelle_id, false);
  insert into public.remplacements_boite (intervention_id, ancienne_id, nouvelle_id, motif, valide_par)
  values (p_intervention_id, p_ancienne_id, p_nouvelle_id, btrim(p_motif), (select auth.uid()));
end;
$$;

-- 3. Versions de la composition --------------------------------------------------
-- Tout changement de boite_instruments est tracé, par la fonction comme par une
-- écriture directe : le déclencheur ne laisse pas de chemin de côté.
create table public.composition_historique (
  id            uuid primary key default gen_random_uuid(),
  boite_id      uuid not null references public.boites(id) on delete cascade,
  instrument_id uuid not null references public.instruments(id),
  ancienne      integer,
  nouvelle      integer,
  motif         text,
  fait_par      uuid,
  fait_le       timestamptz not null default now()
);
create index composition_historique_boite_idx on public.composition_historique (boite_id, fait_le desc);
alter table public.composition_historique enable row level security;
revoke all on public.composition_historique from anon, authenticated;
grant select on public.composition_historique to authenticated;
create policy composition_historique_select on public.composition_historique
  for select to authenticated using (public.auth_role() is not null);

create or replace function public.tracer_composition()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.quantite_attendue is not distinct from old.quantite_attendue then
    return new;
  end if;
  insert into public.composition_historique (boite_id, instrument_id, ancienne, nouvelle, motif, fait_par)
  values (coalesce(new.boite_id, old.boite_id), coalesce(new.instrument_id, old.instrument_id),
          case when tg_op <> 'INSERT' then old.quantite_attendue end,
          case when tg_op <> 'DELETE' then new.quantite_attendue end,
          nullif(current_setting('blocnova.motif', true), ''), (select auth.uid()));
  return coalesce(new, old);
end;
$$;
create trigger boite_instruments_historique
  after insert or update or delete on public.boite_instruments
  for each row execute function public.tracer_composition();

create or replace function public.modifier_composition(p_boite_id uuid, p_instrument_id uuid, p_quantite integer, p_motif text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_role('agent_sterilisation', 'surveillant') then
    raise exception 'Rôle non autorisé à modifier une composition.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motif, ''))) = 0 then
    raise exception 'Indiquez le motif de la modification.' using errcode = '22023';
  end if;
  if p_quantite is null or p_quantite < 0 or p_quantite > 200 then
    raise exception 'Quantité invalide.' using errcode = '22023';
  end if;
  perform set_config('blocnova.motif', btrim(p_motif), true);
  if p_quantite = 0 then
    delete from public.boite_instruments where boite_id = p_boite_id and instrument_id = p_instrument_id;
  else
    insert into public.boite_instruments (boite_id, instrument_id, quantite_attendue)
    values (p_boite_id, p_instrument_id, p_quantite)
    on conflict (boite_id, instrument_id) do update set quantite_attendue = excluded.quantite_attendue;
  end if;
  perform set_config('blocnova.motif', '', true);
end;
$$;

-- 4. Historique d'une boîte ---------------------------------------------------------
-- Tout ce qui lui est arrivé, du plus récent au plus ancien, sans patient.
create or replace function public.historique_boite(p_boite_id uuid)
returns table (quand timestamptz, quoi text, detail text, par uuid)
language sql stable security definer set search_path = ''
as $$
  select * from (
    select a.created_at, 'statut', concat_ws(' → ', a.old_data->>'statut', a.new_data->>'statut'), a.actor_id
      from public.audit_logs a
     where a.table_name = 'boites' and a.record_id = p_boite_id::text
       and a.old_data->>'statut' is distinct from a.new_data->>'statut'
    union all
    select r.fait_le, 'retraitement', r.etape || case when r.conforme then '' else ' — non conforme : ' || coalesce(r.commentaire, '') end, r.fait_par
      from public.boite_retraitements r where r.boite_id = p_boite_id
    union all
    select c.fin, 'cycle', 'C-' || lpad(c.numero::text, 4, '0') || ' · ' || c.statut, c.operateur_id
      from public.cycle_boites cb join public.cycles_autoclave c on c.id = cb.cycle_id
     where cb.boite_id = p_boite_id and c.fin is not null
    union all
    select ib.scanne_at, 'intervention', 'INT-' || lpad(i.numero::text, 4, '0'), ib.scanne_par
      from public.intervention_boites ib join public.interventions i on i.id = ib.intervention_id
     where ib.boite_id = p_boite_id and ib.scanne_at is not null
    union all
    select m.fait_le, 'emplacement', m.emplacement, m.fait_par from public.boite_mouvements m where m.boite_id = p_boite_id
    union all
    select n.declaree_at, 'non_conformite', n.description, n.declaree_par from public.anomalies n where n.boite_id = p_boite_id
    union all
    select n.resolue_at, 'cloture_nc', coalesce(n.action_corrective, n.resolution), n.resolue_par
      from public.anomalies n where n.boite_id = p_boite_id and n.resolue_at is not null
    union all
    select h.fait_le, 'composition', concat_ws(' · ', (select x.libelle from public.instruments x where x.id = h.instrument_id),
             coalesce(h.ancienne::text, '0') || ' → ' || coalesce(h.nouvelle::text, '0'), h.motif), h.fait_par
      from public.composition_historique h where h.boite_id = p_boite_id
    union all
    select rp.valide_le, 'remplacement', 'remplacée par ' || nb.code || ' : ' || rp.motif, rp.valide_par
      from public.remplacements_boite rp join public.boites nb on nb.id = rp.nouvelle_id where rp.ancienne_id = p_boite_id
  ) h(quand, quoi, detail, par)
  where public.auth_role() is not null and quand is not null
  order by quand desc
  limit 300
$$;

-- 5. Boîtes immobilisées et tâches de la stérilisation -----------------------------
alter table public.boites add column pris_par uuid references public.profiles(id),
                          add column pris_le timestamptz;

-- Les boîtes à traiter, de la plus urgente à la moins urgente : d'abord celles
-- dont le type manque pour une intervention à venir, à la date de la plus proche.
create or replace function public.taches_sterilisation(p_heures integer default 24)
returns table (boite_id uuid, code text, libelle text, type text, statut text, etape text,
               depuis timestamptz, immobilisee boolean, besoin_le timestamptz, pris_par uuid)
language sql stable security definer set search_path = ''
as $$
  select b.id, b.code, b.libelle, b.type, b.statut::text, b.etape_retraitement, d.depuis,
         d.depuis < now() - make_interval(hours => greatest(p_heures, 1)),
         (select min(i.date_prevue) from public.interventions i
            join public.acte_besoins ab on ab.acte_id = i.acte_id and ab.type_boite = b.type
           where i.statut not in ('terminee', 'annulee') and i.date_prevue > now() - interval '12 hours'
             and ab.quantite > (select count(*) from public.boites s where s.type = b.type and s.statut = 'sterile'
                                  and (s.date_expiration is null or s.date_expiration > now()))),
         b.pris_par
    from public.boites b
    cross join lateral (select greatest(b.updated_at,
                          (select max(r.fait_le) from public.boite_retraitements r where r.boite_id = b.id)) as depuis) d
   where public.has_role('agent_sterilisation', 'surveillant', 'chef_service')
     and b.statut in ('contamine', 'a_steriliser', 'indisponible', 'en_attente_liberation')
   order by 9 nulls last, d.depuis
$$;

create or replace function public.prendre_boite(p_boite_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_role('agent_sterilisation', 'surveillant') then
    raise exception 'Rôle non autorisé.' using errcode = '42501';
  end if;
  -- Toucher sa propre prise la rend ; une prise d'un collègue se reprend.
  update public.boites
     set pris_par = case when pris_par = (select auth.uid()) then null else (select auth.uid()) end,
         pris_le  = case when pris_par = (select auth.uid()) then null else now() end
   where id = p_boite_id;
end;
$$;

-- 6. Coûts ----------------------------------------------------------------------------
-- Consommables ouverts × prix unitaire saisi par l'hôpital. Sans prix, pas de coût :
-- jamais un chiffre inventé.
create or replace function public.couts_periode(p_debut date, p_fin date)
returns table (intervention_id uuid, numero bigint, jour date, acte text, salle text, cout numeric, lignes_sans_prix integer)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.numero, (i.date_prevue at time zone 'Africa/Tunis')::date, a.libelle, coalesce(s.nom, s.code),
         coalesce(sum(ic.quantite_initiale * c.prix_unitaire), 0),
         count(*) filter (where c.prix_unitaire is null and ic.id is not null)::integer
    from public.interventions i
    join public.actes a on a.id = i.acte_id
    left join public.salles s on s.id = i.salle_id
    left join public.intervention_consommables ic on ic.intervention_id = i.id
    left join public.consommables c on c.id = ic.consommable_id
   where public.has_role('chef_service', 'surveillant')
     and (i.date_prevue at time zone 'Africa/Tunis')::date between p_debut and p_fin
     and i.statut <> 'annulee'
   group by i.id, a.libelle, s.nom, s.code
   order by i.date_prevue
$$;

create or replace function public.consommation_periode(p_debut date, p_fin date)
returns table (consommable_id uuid, code text, libelle text, sorties integer, entrees integer, cout numeric)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.code, c.libelle,
         coalesce(sum(m.quantite) filter (where m.sens = 'sortie'), 0)::integer,
         coalesce(sum(m.quantite) filter (where m.sens = 'entree'), 0)::integer,
         coalesce(sum(m.quantite) filter (where m.sens = 'sortie'), 0) * c.prix_unitaire
    from public.consommables c
    left join public.stock_mouvements m on m.consommable_id = c.id
         and (m.fait_at at time zone 'Africa/Tunis')::date between p_debut and p_fin
   where public.has_role('chef_service', 'surveillant')
   group by c.id
   order by 4 desc, c.libelle
$$;

do $g$
declare f text;
begin
  foreach f in array array[
    'reserver_boite(uuid, uuid, boolean)', 'annuler_reservation(uuid, uuid)',
    'remplacements_possibles(uuid)', 'remplacer_boite(uuid, uuid, uuid, text)',
    'modifier_composition(uuid, uuid, integer, text)', 'historique_boite(uuid)',
    'taches_sterilisation(integer)', 'prendre_boite(uuid)',
    'couts_periode(date, date)', 'consommation_periode(date, date)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$g$;
revoke all on function public.tracer_composition() from public, anon, authenticated;
