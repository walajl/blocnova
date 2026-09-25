-- ============================================================================
-- BlocNova — les corrections du carnet du 19/09/2026
--
-- Relecture du fonctionnement réel du bloc. Chaque rôle a été recadré sur ce
-- qu'il fait vraiment, et c'est ici — dans les gardes des fonctions — que ce
-- recadrage prend effet. Les écrans ne font que refléter ce qui suit.
--
--   • « Bloc 01 → Salle 01 » : le bloc est le service, il contient des salles.
--   • Le chef de service ne compte pas les compresses et ne stérilise pas : il
--     consulte l'état des boîtes, il ne les manipule pas.
--   • La clôture revient au panseur et à l'instrumentiste, « si le compte des
--     compresses est bon ». Le chirurgien ne clôture plus : il ne compte pas.
--   • Le chirurgien signe le compte-rendu de SON acte, et de nul autre.
--   • Le chirurgien adresse ses remarques (position, matériel…) au surveillant
--     et à l'instrumentiste ; plus largement, une équipe laisse des remarques à
--     une autre en choisissant à qui (la passation du carnet, page 2).
--   • Un acte terminé rend ses boîtes non stériles, automatiquement.
--   • Avant l'acte, instrumentiste et panseur choisissent leur poste.
--
-- Le surveillant garde ses droits de supervision : le carnet ne les retire pas,
-- et un bloc a besoin de quelqu'un qui peut reprendre la main.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Salle 01, sur deux chiffres, comme on l'écrit au bloc.
-- ----------------------------------------------------------------------------
update public.salles
   set code = 'Salle ' || lpad(substring(code from '\d+'), 2, '0')
 where code ~ '^Salle\s+\d+$';

-- ----------------------------------------------------------------------------
-- 2. Les gardes de rôle.
--
-- Réécrire chaque fonction en entier pour changer une ligne aurait recopié des
-- centaines de lignes de logique qu'aucune correction ne touche, avec autant
-- d'occasions de les altérer. On remplace donc la seule garde `has_role(...)`
-- de chaque fonction, sur sa définition courante, et on échoue bruyamment si la
-- garde est introuvable — une fonction renommée ne doit pas passer en silence.
-- ----------------------------------------------------------------------------
do $$
declare
  r      record;
  f      record;
  v_def  text;
  v_new  text;
  v_vus  integer;
begin
  for r in
    select * from (values
      -- Comptage : le chef de service n'en fait plus partie.
      ('declarer_consommables',      $r$'panseur', 'instrumentiste', 'surveillant'$r$),
      ('enregistrer_consommation',   $r$'panseur', 'instrumentiste', 'surveillant'$r$),
      ('enregistrer_comptage_final', $r$'panseur', 'instrumentiste', 'surveillant'$r$),
      -- Clôture : ceux qui comptent. Ni le chirurgien, ni le chef de service.
      ('close_intervention',         $r$'panseur', 'instrumentiste', 'surveillant'$r$),
      -- Scan des plateaux : le panseur y est admis, puisqu'il peut prendre le
      -- poste d'instrumentiste pour un acte (point 7 ci-dessous).
      ('scanner_boite_intervention', $r$'instrumentiste', 'panseur', 'surveillant'$r$),
      -- Stérilisation : le chef de service consulte, il ne manipule pas.
      ('creer_boite',                $r$'agent_sterilisation', 'surveillant'$r$),
      ('verifier_boite',             $r$'agent_sterilisation', 'instrumentiste', 'surveillant'$r$),
      ('demarrer_cycle',             $r$'agent_sterilisation', 'instrumentiste', 'surveillant'$r$),
      ('cloturer_cycle',             $r$'agent_sterilisation', 'surveillant'$r$)
    ) as t(fn, roles)
  loop
    v_vus := 0;
    for f in
      select p.oid from pg_proc p
       where p.proname = r.fn and p.pronamespace = 'public'::regnamespace
    loop
      v_def := pg_get_functiondef(f.oid);
      v_new := regexp_replace(v_def, 'has_role\([^)]*\)', 'has_role(' || r.roles || ')');
      if v_new = v_def then
        raise exception 'Garde de rôle introuvable dans %.', r.fn;
      end if;
      execute v_new;
      v_vus := v_vus + 1;
    end loop;
    if v_vus = 0 then
      raise exception 'Fonction % introuvable : la garde n''a pas été posée.', r.fn;
    end if;
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. La checklist d'incidents : le panseur et l'instrumentiste.
--
-- Elle était ouverte à toute l'équipe soignante, chirurgien et chef de service
-- compris. Elle porte désormais les anomalies de l'intervention — problème,
-- alerte au chirurgien, acte annulé — ce qui est le travail de l'équipe de
-- salle. La checklist OMS, elle, a sa propre fonction (migration suivante).
-- ----------------------------------------------------------------------------
create or replace function public.enregistrer_checklist(
  p_intervention_id uuid,
  p_phase public.verif_phase,
  p_salle_prete boolean default false,
  p_instrumentiste_prete boolean default false,
  p_probleme boolean default false,
  p_alerte_chirurgien boolean default false,
  p_acte_annule boolean default false,
  p_rien_a_signaler boolean default false,
  p_commentaire text default null
)
returns public.checklists_securite
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_checklist public.checklists_securite;
  v_author    uuid;
begin
  if not public.has_role('panseur', 'instrumentiste', 'surveillant') then
    raise exception 'Rôle non autorisé à remplir la checklist.' using errcode = '42501';
  end if;

  v_author := (select auth.uid());
  if v_author is null then
    raise exception 'Session requise.' using errcode = '42501';
  end if;

  insert into public.checklists_securite (
    intervention_id, phase, salle_prete, instrumentiste_prete, probleme,
    alerte_chirurgien, acte_annule, rien_a_signaler, commentaire, created_by
  ) values (
    p_intervention_id, p_phase, p_salle_prete, p_instrumentiste_prete, p_probleme,
    p_alerte_chirurgien, p_acte_annule, p_rien_a_signaler, p_commentaire, v_author
  )
  on conflict (intervention_id, phase) do update
    set salle_prete = excluded.salle_prete,
        instrumentiste_prete = excluded.instrumentiste_prete,
        probleme = excluded.probleme,
        alerte_chirurgien = excluded.alerte_chirurgien,
        acte_annule = excluded.acte_annule,
        rien_a_signaler = excluded.rien_a_signaler,
        commentaire = excluded.commentaire
  returning * into v_checklist;

  if p_alerte_chirurgien then
    insert into public.alertes (intervention_id, emetteur_id, destinataire_role, severite, message)
    values (
      p_intervention_id, v_author, 'chirurgien', 'critique',
      coalesce(nullif(p_commentaire, ''), 'Alerte chirurgien demandée depuis la checklist de sécurité.')
    );
  end if;

  if p_acte_annule then
    update public.interventions set statut = 'annulee' where id = p_intervention_id;
  end if;

  return v_checklist;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 4. Le chirurgien signe le compte-rendu de son acte, et de nul autre.
--
-- La fonction admettait tout chirurgien, et même le surveillant et le chef de
-- service. Un compte-rendu opératoire est un document légal : il porte la
-- signature de celui qui a opéré. Le chirurgien désigné sur l'intervention est
-- donc le seul signataire possible.
-- ----------------------------------------------------------------------------
create or replace function public.valider_compte_rendu(p_intervention_id uuid, p_contenu jsonb)
returns public.comptes_rendus
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_row    public.comptes_rendus;
  v_author uuid := (select auth.uid());
begin
  if not public.has_role('chirurgien') then
    raise exception 'Seul le chirurgien de l''intervention signe son compte-rendu.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.interventions
     where id = p_intervention_id and chirurgien_id = v_author
  ) then
    raise exception 'Ce compte-rendu porte sur l''acte d''un autre chirurgien.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.interventions
     where id = p_intervention_id and statut = 'terminee'
  ) then
    raise exception 'Intervention non clôturée : compte-rendu impossible.' using errcode = 'P0001';
  end if;

  insert into public.comptes_rendus (intervention_id, contenu, genere_par, genere_at, valide_par, valide_at)
  values (p_intervention_id, p_contenu, v_author, now(), v_author, now())
  on conflict (intervention_id) do update
    set contenu = excluded.contenu,
        valide_par = excluded.valide_par,
        valide_at = excluded.valide_at
  returning * into v_row;

  return v_row;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 5. Remarques et passation.
--
-- Le chirurgien adresse une remarque — position du patient, matériel à prévoir —
-- au surveillant et à l'instrumentiste. Le même geste sert la passation entre
-- équipes : l'équipe A laisse une remarque à l'équipe B en choisissant à qui.
-- Une remarque devient une alerte adressée à chaque rôle choisi : elle arrive
-- dans sa boîte, en temps réel, et s'acquitte comme les autres.
--
-- La sévérité « critique » est refusée ici. Elle couvre l'écran du destinataire,
-- et une remarque de préparation ne doit pas interrompre une intervention.
-- ----------------------------------------------------------------------------
create or replace function public.envoyer_remarque(
  p_intervention_id uuid,
  p_destinataires   public.app_role[],
  p_message         text,
  p_severite        public.alert_severity default 'info'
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

  if p_destinataires is null or cardinality(p_destinataires) = 0 then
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

  return query
    insert into public.alertes (intervention_id, emetteur_id, destinataire_role, severite, message)
    select p_intervention_id, v_emetteur, d, p_severite, v_message
      from (select distinct unnest(p_destinataires) as d) s
    returning *;
end;
$fn$;

revoke execute on function public.envoyer_remarque(uuid, public.app_role[], text, public.alert_severity)
  from public, anon;
grant execute on function public.envoyer_remarque(uuid, public.app_role[], text, public.alert_severity)
  to authenticated;

-- ----------------------------------------------------------------------------
-- 6. Acte terminé = boîtes non stériles, automatiquement.
--
-- Un plateau ouvert au bloc est souillé. Il restait pourtant « en utilisation »
-- indéfiniment, et rien ne le renvoyait vers la stérilisation. Il passe
-- désormais en « contaminé » dès que l'acte est terminé — ou annulé, puisqu'un
-- plateau ouvert pour un acte annulé est tout aussi souillé. De là, il suit le
-- circuit normal : vérification, puis cycle.
-- ----------------------------------------------------------------------------
create or replace function public.boites_apres_acte()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  update public.boites b
     set statut = 'contamine'
   where b.statut = 'en_utilisation'
     and b.id in (
       select ib.boite_id from public.intervention_boites ib
        where ib.intervention_id = new.id
     );
  return new;
end;
$fn$;

drop trigger if exists trg_boites_apres_acte on public.interventions;
create trigger trg_boites_apres_acte
  after update of statut on public.interventions
  for each row
  when (new.statut in ('terminee', 'annulee') and old.statut is distinct from new.statut)
  execute function public.boites_apres_acte();

-- ----------------------------------------------------------------------------
-- 7. Avant l'acte, chacun choisit son poste.
--
-- Au bloc, instrumentiste et panseur sont des postes, pas des personnes : une
-- infirmière peut tenir l'un ou l'autre selon l'acte. On le choisit avant le
-- début, et plus après — changer de poste en cours d'intervention brouillerait
-- qui a compté quoi.
--
-- Un poste déjà tenu par quelqu'un d'autre n'est pas repris en silence : c'est
-- au planificateur de réaffecter, pas à un collègue d'écarter l'autre.
-- ----------------------------------------------------------------------------
create or replace function public.prendre_poste(p_intervention_id uuid, p_poste text)
returns public.interventions
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_moi    uuid := (select auth.uid());
  v_row    public.interventions;
  v_tenant uuid;
  v_nom    text;
begin
  if not public.has_role('instrumentiste', 'panseur') then
    raise exception 'Seuls l''instrumentiste et le panseur choisissent un poste.'
      using errcode = '42501';
  end if;

  if p_poste not in ('instrumentiste', 'panseur') then
    raise exception 'Poste inconnu : %.', p_poste using errcode = 'P0001';
  end if;

  select * into v_row from public.interventions where id = p_intervention_id for update;
  if not found then
    raise exception 'Intervention introuvable.' using errcode = 'P0002';
  end if;

  if v_row.statut not in ('planifiee', 'patient_pret') then
    raise exception 'Le poste se choisit avant le début de l''acte.' using errcode = 'P0001';
  end if;

  v_tenant := case p_poste when 'instrumentiste' then v_row.instrumentiste_id
                           else v_row.panseur_id end;

  if v_tenant is not null and v_tenant <> v_moi then
    select prenom || ' ' || upper(nom) into v_nom from public.profiles where id = v_tenant;
    raise exception 'Poste de % déjà tenu par %.', p_poste, coalesce(v_nom, 'un collègue')
      using errcode = 'P0001';
  end if;

  if p_poste = 'instrumentiste' then
    update public.interventions
       set instrumentiste_id = v_moi,
           panseur_id = case when panseur_id = v_moi then null else panseur_id end
     where id = p_intervention_id
    returning * into v_row;
  else
    update public.interventions
       set panseur_id = v_moi,
           instrumentiste_id = case when instrumentiste_id = v_moi then null else instrumentiste_id end
     where id = p_intervention_id
    returning * into v_row;
  end if;

  return v_row;
end;
$fn$;

revoke execute on function public.prendre_poste(uuid, text) from public, anon;
grant execute on function public.prendre_poste(uuid, text) to authenticated;
