-- ============================================================================
-- BlocNova — messages (1.7), attaqués rôle par rôle. Tout est annulé.
-- ============================================================================
\set ON_ERROR_STOP on
begin;

\echo '=== messages ==='

create temporary table resultat(ligne text) on commit drop;

create function pg_temp.verdict(p_ok boolean, p_nom text) returns void
language sql as $$
  insert into resultat values ((case when p_ok then 'PASS  ' else 'FAIL  ' end) || p_nom);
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

create function pg_temp.compter(p_sub uuid, p_sql text) returns integer
language plpgsql as $$
declare v_n integer;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute 'select count(*) from (' || p_sql || ') q' into v_n;
  execute 'reset role';
  return v_n;
end;
$$;

do $suite$
declare
  v_instru uuid; v_agent uuid; v_chir uuid; v_resident uuid; v_surv uuid;
  v_equipe uuid; v_boite uuid; v_msg text; v_id uuid;
begin
  select id into v_instru   from public.profiles where role = 'instrumentiste' and actif order by matricule limit 1;
  select id into v_agent    from public.profiles where role = 'agent_sterilisation' and actif order by matricule limit 1;
  select id into v_chir     from public.profiles where role = 'chirurgien' and actif order by matricule limit 1;
  select id into v_resident from public.profiles where role = 'resident' and actif order by matricule limit 1;
  select id into v_surv     from public.profiles where role = 'surveillant' and actif order by matricule limit 1;
  select id into v_boite    from public.boites order by code limit 1;

  -- L'instrumentiste signale une boîte incomplète à l'agent.
  v_msg := pg_temp.essayer(v_instru, format(
    'select public.envoyer_message(%L, p_destinataire_id => %L, p_boite_id => %L)',
    'Boîte incomplète : il manque la pince de Kocher.', v_agent, v_boite));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : l''instrumentiste écrit à l''agent' || coalesce(' — ' || v_msg, ''));

  perform pg_temp.verdict(pg_temp.compter(v_agent, 'select 1 from public.messages where created_at = now()') = 1, 'l''agent lit le message qui lui est adressé');
  perform pg_temp.verdict(pg_temp.compter(v_instru, 'select 1 from public.messages where created_at = now()') = 1, 'l''auteur relit le sien');
  perform pg_temp.verdict(pg_temp.compter(v_chir, 'select 1 from public.messages where created_at = now()') = 0, 'un tiers ne le lit pas');

  perform pg_temp.verdict(
    pg_temp.essayer(v_resident, format('select public.envoyer_message(%L, p_destinataire_id => %L)', 'Bonjour', v_agent)) is not null,
    'le résident n''écrit pas');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('insert into public.messages (auteur_id, destinataire_id, corps) values (%L, %L, %L)', v_instru, v_agent, 'direct')) is not null,
    'pas d''écriture directe dans la table');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('insert into public.messages (auteur_id, destinataire_id, corps) values (%L, %L, %L)', v_chir, v_agent, 'usurpé')) is not null,
    'ni au nom d''un autre');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.envoyer_message(%L, p_destinataire_id => %L)', 'moi', v_instru)) is not null,
    'pas de message à soi-même');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.envoyer_message(%L)', 'à personne')) is not null,
    'un destinataire est requis');
  perform pg_temp.verdict(
    pg_temp.essayer(v_instru, format('select public.envoyer_message(%L, p_destinataire_id => %L)', '   ', v_agent)) is not null,
    'un message vide est refusé');

  -- Lu : par son destinataire seulement.
  select id into v_id from public.messages where destinataire_id = v_agent limit 1;
  perform pg_temp.essayer(v_chir, format('select public.marquer_message_lu(%L)', v_id));
  perform pg_temp.verdict((select lu_at from public.messages where id = v_id) is null, 'un tiers ne le marque pas lu');
  perform pg_temp.essayer(v_agent, format('select public.marquer_message_lu(%L)', v_id));
  perform pg_temp.verdict((select lu_at from public.messages where id = v_id) is not null, 'CONTRÔLE POSITIF : son destinataire le marque lu');

  -- À une équipe : ses membres le lisent, les autres non.
  insert into public.equipes (nom) values ('Équipe de vérification messages') returning id into v_equipe;
  update public.profiles set equipe_id = v_equipe where id = v_agent;
  v_msg := pg_temp.essayer(v_surv, format('select public.envoyer_message(%L, p_equipe_id => %L)', 'Relève à 19 h', v_equipe));
  perform pg_temp.verdict(v_msg is null, 'CONTRÔLE POSITIF : la surveillante écrit à une équipe' || coalesce(' — ' || v_msg, ''));
  perform pg_temp.verdict(pg_temp.compter(v_agent, 'select 1 from public.messages where equipe_id is not null') = 1, 'un membre de l''équipe le lit');
  perform pg_temp.verdict(pg_temp.compter(v_chir, 'select 1 from public.messages where equipe_id is not null') = 0, 'un non-membre ne le lit pas');

  perform pg_temp.verdict(
    pg_temp.essayer(v_agent, 'select * from public.activite_recente(5)') is null,
    'CONTRÔLE POSITIF : l''agent lit les dernières activités');
end;
$suite$;

select ligne from resultat;
do $fin$
begin
  if exists (select 1 from resultat where ligne like 'FAIL%') then
    raise exception 'messages : au moins une assertion échoue';
  end if;
  raise notice 'messages : toutes les assertions passent';
end;
$fin$;
rollback;
