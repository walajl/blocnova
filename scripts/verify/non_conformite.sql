-- A non-conformity declared on a tray: « critique » alerts the surveillante, the other
-- levels do not, and the gravity the app sends is one the database accepts.
-- Runs inside a transaction and rolls back.
\set ON_ERROR_STOP on
begin;

\echo '=== non-conformités ==='
create temporary table resultat(ligne text) on commit drop;
grant insert, select on resultat to authenticated;
create function pg_temp.verdict(p_ok boolean, p_nom text) returns void language sql as $$
  insert into resultat values ((case when p_ok then 'PASS  ' else 'FAIL  ' end) || p_nom);
$$;

do $suite$
declare
  v_instru uuid; v_boite uuid; v_avant integer; v_apres integer;
begin
  select id into v_instru from public.profiles where role = 'instrumentiste' and actif limit 1;
  insert into public.boites (code, libelle, type, qr_hash) values ('NC-TEST-1', 'Boîte de test', 'test', md5(random()::text)) returning id into v_boite;
  select count(*) into v_avant from public.alertes where destinataire_role = 'surveillant';

  perform set_config('request.jwt.claims', json_build_object('sub', v_instru, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.signaler_non_conformite('materiel', 'Emballage déchiré', 'warning', v_boite, null);
  execute 'reset role';
  select count(*) into v_apres from public.alertes where destinataire_role = 'surveillant';
  perform pg_temp.verdict(v_apres = v_avant, 'une non-conformité « warning » n''alerte personne');

  execute 'set local role authenticated';
  perform public.signaler_non_conformite('materiel', 'Pince cassée', 'critique', v_boite, null);
  execute 'reset role';
  select count(*) into v_apres from public.alertes where destinataire_role = 'surveillant';
  perform pg_temp.verdict(v_apres = v_avant + 1, 'une non-conformité « critique » alerte la surveillante');
  perform pg_temp.verdict(
    exists (select 1 from public.alertes where destinataire_role = 'surveillant' and message like '%NC-TEST-1%Pince cassée%'
            and emetteur_id = v_instru and severite = 'warning'),
    'l''alerte nomme la boîte, signée par le déclarant, sans alarme plein écran');
  perform set_config('request.jwt.claims', '', true);
end;
$suite$;

select ligne from resultat order by ligne;
do $verdict$
begin
  if exists (select 1 from resultat where ligne like 'FAIL%') then
    raise exception 'non-conformités : assertion(s) en échec';
  end if;
  raise notice 'non-conformités : toutes les assertions passent';
end;
$verdict$;
rollback;
