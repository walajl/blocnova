-- ============================================================================
-- BlocNova — les vigilances du carnet (heure proche, plateau en stérilisation,
-- salle non nettoyée), éprouvées rôle par rôle. Tout est annulé à la fin.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== vigilances : heure proche, plateau, salle ==='

create temporary table resultat(ligne text) on commit drop;

create function pg_temp.verdict(p_ok boolean, p_nom text) returns void
language sql as $$
  insert into resultat values ((case when p_ok then 'PASS  ' else 'FAIL  ' end) || p_nom);
$$;

-- Combien de vigilances d'un genre l'utilisateur voit pour ce cas (ou cette salle).
create function pg_temp.vues(p_sub uuid, p_genre text, p_cible uuid) returns integer
language plpgsql as $$
declare v_n integer;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.vigilances()
   where genre = p_genre and p_cible in (intervention_id, salle_id);
  execute 'reset role';
  return v_n;
end;
$$;

create function pg_temp.essayer(p_sub uuid, p_sql text) returns text
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  begin
    execute 'set local role authenticated';
    execute p_sql;
    execute 'reset role';
    return null;
  exception when others then
    return coalesce(sqlerrm, 'refus');
  end;
end;
$$;

do $suite$
declare
  v_chef uuid; v_surv uuid; v_chir uuid; v_chir2 uuid; v_instru uuid; v_pans uuid; v_agent uuid;
  v_pat uuid; v_nom text; v_acte uuid; v_salle uuid; v_case uuid; v_msg text;
begin
  select id into v_chef   from public.profiles where role = 'chef_service' limit 1;
  select id into v_surv   from public.profiles where role = 'surveillant' limit 1;
  select id into v_chir   from public.profiles where role = 'chirurgien' order by matricule limit 1;
  select id into v_chir2  from public.profiles where role = 'chirurgien' order by matricule offset 1 limit 1;
  select id into v_instru from public.profiles where role = 'instrumentiste' order by matricule limit 1;
  select id into v_pans   from public.profiles where role = 'panseur' order by matricule limit 1;
  select id into v_agent  from public.profiles where role = 'agent_sterilisation' limit 1;
  select id, nom into v_pat, v_nom from public.patients order by mrn limit 1;
  select id into v_acte   from public.actes where code = 'ORT-PTH';
  select id into v_salle  from public.salles order by code limit 1;

  -- Aucun plateau d'orthopédie stérile, un seul dans l'autoclave.
  update public.boites set statut = 'a_steriliser' where type = 'ORT';
  update public.boites set statut = 'en_cours_sterilisation'
   where id = (select id from public.boites where type = 'ORT' order by code limit 1);

  -- Une prothèse de hanche dans vingt minutes.
  insert into public.interventions (patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id,
                                    date_prevue, statut, is_synthetic)
  values (v_pat, v_acte, v_salle, v_chir, v_instru, now() + interval '20 minutes', 'planifiee', true)
  returning id into v_case;

  -- ===== 1. L'heure approche ===============================================
  perform pg_temp.verdict(pg_temp.vues(v_chir, 'intervention_proche', v_case) = 1,
    'le chirurgien de l''acte est prévenu que l''heure approche');
  perform pg_temp.verdict(pg_temp.vues(v_instru, 'intervention_proche', v_case) = 1,
    'l''instrumentiste de l''acte aussi');
  perform pg_temp.verdict(pg_temp.vues(v_chir2, 'intervention_proche', v_case) = 0,
    'un autre chirurgien n''est pas dérangé pour un acte qui n''est pas le sien');
  perform pg_temp.verdict(pg_temp.vues(v_surv, 'intervention_proche', v_case) = 1,
    'la surveillante voit tout le bloc');
  perform pg_temp.verdict(pg_temp.vues(v_agent, 'intervention_proche', v_case) = 0,
    'l''agent de stérilisation ne voit pas le programme des patients');

  -- ===== 2. Un plateau encore en stérilisation =============================
  perform pg_temp.verdict(pg_temp.vues(v_instru, 'plateau_en_sterilisation', v_case) = 1,
    'l''équipe est alertée : aucun plateau ORT stérile, un en stérilisation');
  perform pg_temp.verdict(pg_temp.vues(v_agent, 'plateau_en_sterilisation', v_case) = 1,
    'la stérilisation est alertée elle aussi — c''est elle qui peut accélérer');
  perform set_config('request.jwt.claims', json_build_object('sub', v_agent, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select message into v_msg from public.vigilances() where genre = 'plateau_en_sterilisation' and intervention_id = v_case;
  execute 'reset role';
  perform pg_temp.verdict(v_msg not ilike '%' || v_nom || '%' and v_msg like '%ORT%',
    'le message à la stérilisation nomme la spécialité, jamais le patient');
  perform pg_temp.verdict(pg_temp.vues(v_chir, 'plateau_en_sterilisation', v_case) = 0,
    'le chirurgien n''est pas le destinataire d''une alerte logistique');

  update public.boites set statut = 'sterile', date_expiration = now() + interval '10 days'
   where id = (select id from public.boites where type = 'ORT' order by code desc limit 1);
  perform pg_temp.verdict(pg_temp.vues(v_instru, 'plateau_en_sterilisation', v_case) = 0,
    'CONTRÔLE POSITIF : un plateau stérile disponible éteint l''alerte');

  -- ===== 3. La salle suit l'acte ===========================================
  -- Sur une base fraîchement semée, l'historique synthétique du jour se termine
  -- « plus tard aujourd'hui » tant qu'il n'est pas midi : la salle aurait alors
  -- un acte clos dans le futur, et la relance ne partirait pas. La suite ne doit
  -- pas dépendre de l'heure à laquelle on la lance : ces actes reculent d'un jour.
  update public.interventions
     set heure_debut = heure_debut - interval '1 day', heure_fin = heure_fin - interval '1 day'
   where salle_id = v_salle and id <> v_case and heure_fin > now() - interval '1 hour';
  update public.salles set statut = 'libre' where id = v_salle;
  update public.interventions set statut = 'en_cours', heure_debut = now() - interval '2 hours' where id = v_case;
  -- La clôture garde ses propres règles, même ici : un Sign Out complet.
  insert into public.checklist_oms (intervention_id, moment, items, complete)
  values (v_case, 'sign_out', '{}'::jsonb, true);
  update public.interventions set statut = 'terminee', heure_fin = now() - interval '30 minutes' where id = v_case;
  perform pg_temp.verdict((select statut from public.salles where id = v_salle) = 'nettoyage',
    'l''acte terminé met la salle en nettoyage, automatiquement');
  perform pg_temp.verdict(pg_temp.vues(v_surv, 'salle_non_nettoyee', v_salle) = 1,
    'vingt minutes après, la surveillante est alertée : salle non déclarée propre');
  perform pg_temp.verdict(pg_temp.vues(v_pans, 'salle_non_nettoyee', v_salle) = 0,
    'l''alerte de relance va à la surveillante, pas au panseur');

  perform pg_temp.verdict(
    pg_temp.essayer(v_chir, format('select public.valider_nettoyage(%L, %L)', v_salle, '{"dechets": true, "surfaces": true, "sol": true, "equipements": true, "linge": true}')) is not null,
    'le chirurgien ne valide pas le nettoyage');
  -- 1.9 : la salle se libère par sa checklist complète, plus d''un seul geste.
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, format('select public.declarer_salle_propre(%L)', v_salle)) like '%checklist%',
    'l''ancienne déclaration en un geste est refusée');
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, format('select public.valider_nettoyage(%L, %L)', v_salle, '{"dechets": true}')) like '%incomplète%',
    'une checklist incomplète ne libère pas la salle');
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, format('select public.valider_nettoyage(%L, %L)', v_salle, '{"dechets": true, "surfaces": true, "sol": true, "equipements": true, "linge": true}')) is null,
    'CONTRÔLE POSITIF : le panseur valide la checklist de nettoyage');
  perform pg_temp.verdict((select statut from public.salles where id = v_salle) = 'libre'
      and pg_temp.vues(v_surv, 'salle_non_nettoyee', v_salle) = 0,
    'la salle redevient libre et l''alerte s''éteint');
  perform pg_temp.verdict(
    pg_temp.essayer(v_pans, format('select public.valider_nettoyage(%L, %L)', v_salle, '{"dechets": true, "surfaces": true, "sol": true, "equipements": true, "linge": true}')) like '%pas en nettoyage%',
    'une salle déjà libre ne se « nettoie » pas deux fois');

  perform set_config('request.jwt.claims', '', true);
end;
$suite$;

select ligne from resultat order by ligne;

do $verdict$
declare v_echecs integer;
begin
  select count(*) into v_echecs from resultat where ligne like 'FAIL%';
  if v_echecs > 0 then
    raise exception '% assertion(s) en échec', v_echecs;
  end if;
  raise notice 'vigilances : toutes les assertions passent';
end;
$verdict$;

rollback;
