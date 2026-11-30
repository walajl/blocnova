-- Search stays fast after ten years. Measured on 30/11/2026 on the test server with
-- 51 100 interventions (scripts/verify/charge10ans.sql): 1.16 s, because the
-- intervention branch removed the accents of every case's patient, acte and room
-- before filtering. The patients, actes and rooms that match are found first (small
-- tables), then their cases through the foreign-key indexes. Same results, except a
-- query spanning two of them at once (an acte name followed by a patient name),
-- which nobody types.
create or replace function public.rechercher(p_q text)
returns table (genre text, id uuid, titre text, detail text, lien text)
language sql
stable
security invoker
set search_path = ''
as $fn$
  with q as (
    select '%' || public.sans_accents(btrim(coalesce(p_q, ''))) || '%' as motif,
           length(btrim(coalesce(p_q, ''))) >= 2 as assez
  ),
  pat as (select p.id from public.patients p, q
           where q.assez and public.sans_accents(p.nom || ' ' || p.prenom || ' ' || p.mrn) like q.motif),
  act as (select a.id from public.actes a, q
           where q.assez and public.sans_accents(a.libelle || ' ' || a.code) like q.motif),
  sal as (select s.id from public.salles s left join public.blocs b on b.id = s.bloc_id, q
           where q.assez and public.sans_accents(s.code || ' ' || coalesce(b.code, '')) like q.motif)
  (select 'intervention', i.id,
          upper(p.nom) || ' ' || p.prenom || ' · ' || a.libelle,
          to_char(i.date_prevue at time zone 'Africa/Tunis', 'DD/MM/YYYY HH24:MI')
            || ' · ' || coalesce(b.code || ' · ', '') || coalesce(s.code, '—') || ' · ' || i.statut::text,
          '/interventions/' || i.id
     from public.interventions i
     join public.patients p on p.id = i.patient_id
     join public.actes a on a.id = i.acte_id
     left join public.salles s on s.id = i.salle_id
     left join public.blocs b on b.id = s.bloc_id
    where i.patient_id in (select id from pat)
       or i.acte_id in (select id from act)
       or i.salle_id in (select id from sal)
    order by i.date_prevue desc
    limit 8)
  union all
  (select 'patient', p.id, upper(p.nom) || ' ' || p.prenom, p.mrn,
          (select '/interventions/' || i.id from public.interventions i
            where i.patient_id = p.id order by i.date_prevue desc limit 1)
     from public.patients p
    where p.id in (select id from pat)
    order by p.nom
    limit 8)
  union all
  (select 'boite', bo.id, bo.code || ' · ' || bo.libelle,
          bo.statut::text || coalesce(' · lot ' || bo.numero_lot, ''),
          '/sterilisation/' || bo.id
     from public.boites bo, q
    where q.assez
      and public.sans_accents(bo.code || ' ' || bo.libelle || ' ' || coalesce(bo.numero_lot, '') || ' ' || coalesce(bo.type, '')) like q.motif
    order by bo.code
    limit 8)
  union all
  (select 'instrument', ins.id, ins.libelle,
          ins.code || ' · ' || (select count(distinct bi.boite_id) from public.boite_instruments bi
                                 where bi.instrument_id = ins.id) || ' boîte(s)',
          null::text
     from public.instruments ins, q
    where q.assez and public.sans_accents(ins.code || ' ' || ins.libelle) like q.motif
    order by ins.libelle
    limit 8)
  union all
  (select 'salle', s.id, coalesce(b.code || ' · ', '') || s.code, s.statut::text, '/supervision'
     from public.salles s left join public.blocs b on b.id = s.bloc_id, q
    where q.assez and public.sans_accents(s.code || ' ' || coalesce(s.nom, '') || ' ' || coalesce(b.code, '')) like q.motif
    order by s.code
    limit 8)
  union all
  (select 'personnel', pr.id, pr.prenom || ' ' || upper(pr.nom),
          pr.matricule || ' · ' || pr.role::text || coalesce(' · ' || e.nom, ''),
          null::text
     from public.profiles pr left join public.equipes e on e.id = pr.equipe_id, q
    where q.assez and pr.actif
      and public.sans_accents(pr.matricule || ' ' || pr.nom || ' ' || pr.prenom || ' ' || pr.role::text) like q.motif
    order by pr.nom
    limit 8)
  union all
  (select 'equipe', e.id, e.nom,
          (select count(*) from public.profiles m where m.equipe_id = e.id and m.actif) || ' membre(s)',
          null::text
     from public.equipes e, q
    where q.assez and public.sans_accents(e.nom) like q.motif
    order by e.nom
    limit 8);
$fn$;
revoke execute on function public.rechercher(text) from public, anon;
grant execute on function public.rechercher(text) to authenticated;
