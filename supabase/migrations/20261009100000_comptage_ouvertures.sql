-- ============================================================================
-- BlocNova — le comptage des compresses tel qu'il se fait au bloc
--
-- Carnet : « Pendant l'intervention, on écrit combien on a ouvert de
-- compresses, et ça s'ajoute à la quantité de départ. Au comptage final, on a
-- le total ouvert, et on met combien il y en a sur la table et dans le paquet :
-- ça doit être égal, exactement. »
--
-- C'est le compte chirurgical classique : départ + ajouts = sur table + paquet.
-- Jusqu'ici, chaque appui pendant l'acte comptait une compresse UTILISÉE, et la
-- clôture comparait ce journal à « départ − restant ». Le journal reste (il est
-- en ajout seul, rejouable hors ligne, auditable) ; il compte désormais les
-- compresses OUVERTES en cours d'acte, et chaque ajout s'additionne au total
-- ouvert (`quantite_initiale`). Le compte final porte deux nombres : ce qui est
-- sur la table, ce qui reste dans le paquet. Leur somme doit égaler le total
-- ouvert, sinon la clôture est refusée et dit sur quel consommable.
-- ============================================================================

alter table public.intervention_consommables
  add column if not exists quantite_sur_table integer
    constraint sur_table_positive check (quantite_sur_table is null or quantite_sur_table >= 0);

comment on column public.intervention_consommables.quantite_initiale is
  'Total ouvert : la quantité déclarée au départ, plus chaque ajout fait pendant l''acte.';
comment on column public.intervention_consommables.quantite_sur_table is
  'Compte final : compresses retrouvées sur la table (utilisées).';

-- Chaque ajout du journal s'additionne au total ouvert. Un ajout pour un
-- consommable non déclaré n'a rien à augmenter : la clôture le refuse déjà
-- (« consommable journalisé sans déclaration »).
create or replace function public.cumuler_ouverture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  update public.intervention_consommables
     set quantite_initiale = quantite_initiale + new.quantite,
         updated_at        = now()
   where intervention_id = new.intervention_id
     and consommable_id  = new.consommable_id;
  return new;
end;
$fn$;

drop trigger if exists trg_cumuler_ouverture on public.intervention_consommations;
create trigger trg_cumuler_ouverture
  after insert on public.intervention_consommations
  for each row execute function public.cumuler_ouverture();

-- Le compte final : la quantité restante dans le paquet ET le nombre sur la table.
create or replace function public.enregistrer_comptage_final(
  p_intervention_id uuid,
  p_lignes jsonb
)
returns setof public.intervention_consommables
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_attendu integer;
  v_distinct integer;
  v_touche  integer;
  v_absent  text;
begin
  if not public.has_role('panseur', 'instrumentiste', 'surveillant') then
    raise exception 'Rôle non autorisé à enregistrer le comptage final.' using errcode = '42501';
  end if;

  if p_lignes is null or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Aucune ligne de comptage transmise.' using errcode = 'P0001';
  end if;

  -- Toute ligne porte ses deux nombres : une ligne muette effacerait un compte.
  if exists (
    select 1 from jsonb_array_elements(p_lignes) l
     where l->>'quantite_restante' is null
        or l->>'quantite_sur_table' is null
        or l->>'consommable_id' is null
  ) then
    raise exception 'Chaque ligne doit porter un consommable, le nombre sur la table et le nombre dans le paquet.'
      using errcode = 'P0001';
  end if;

  select count(*), count(distinct l->>'consommable_id')
    into v_attendu, v_distinct
    from jsonb_array_elements(p_lignes) l;

  if v_attendu <> v_distinct then
    raise exception 'Comptage contradictoire : le même consommable est déclaré plusieurs fois.'
      using errcode = 'P0001';
  end if;

  select string_agg(c.libelle, ', ')
    into v_absent
    from jsonb_array_elements(p_lignes) l
    join public.consommables c on c.id = (l->>'consommable_id')::uuid
   where not exists (
     select 1 from public.intervention_consommables ic
      where ic.intervention_id = p_intervention_id
        and ic.consommable_id = (l->>'consommable_id')::uuid
   );

  if v_absent is not null then
    raise exception 'Consommable non déclaré pour cette intervention : %.', v_absent
      using errcode = 'P0001';
  end if;

  update public.intervention_consommables ic
     set quantite_restante  = (l->>'quantite_restante')::integer,
         quantite_sur_table = (l->>'quantite_sur_table')::integer,
         -- L'auteur vient de la session, jamais de la charge utile.
         comptage_par = (select auth.uid()),
         comptage_at  = now()
    from jsonb_array_elements(p_lignes) l
   where ic.intervention_id = p_intervention_id
     and ic.consommable_id = (l->>'consommable_id')::uuid;

  get diagnostics v_touche = row_count;

  if v_touche <> v_attendu then
    raise exception 'Comptage partiel : % ligne(s) demandée(s), % enregistrée(s).',
      v_attendu, v_touche using errcode = 'P0001';
  end if;

  return query
    select ic.* from public.intervention_consommables ic
     where ic.intervention_id = p_intervention_id
     order by ic.consommable_id;
end;
$fn$;
revoke execute on function public.enregistrer_comptage_final(uuid, jsonb) from public, anon;
grant execute on function public.enregistrer_comptage_final(uuid, jsonb) to authenticated;

-- La règle de clôture : sur la table + dans le paquet = total ouvert, exactement.
create or replace function public.verifier_comptage_reconcilie(p_intervention_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_missing integer;
  v_orphan  text;
  v_row     record;
begin
  select count(*) into v_missing
    from public.intervention_consommables ic
   where ic.intervention_id = p_intervention_id
     and (ic.quantite_restante is null or ic.quantite_sur_table is null);

  if v_missing > 0 then
    raise exception 'Comptage incomplet : % consommable(s) sans compte final (sur la table et dans le paquet).', v_missing
      using errcode = 'P0001';
  end if;

  select string_agg(distinct c.libelle, ', ')
    into v_orphan
    from public.intervention_consommations icons
    join public.consommables c on c.id = icons.consommable_id
   where icons.intervention_id = p_intervention_id
     and not exists (
       select 1 from public.intervention_consommables ic
        where ic.intervention_id = icons.intervention_id
          and ic.consommable_id  = icons.consommable_id
     );

  if v_orphan is not null then
    raise exception
      'Consommable journalisé sans déclaration : %. Le comptage est incomplet.', v_orphan
      using errcode = 'P0001';
  end if;

  for v_row in
    select c.libelle, ic.quantite_initiale as ouvert,
           ic.quantite_sur_table as sur_table, ic.quantite_restante as paquet
      from public.intervention_consommables ic
      join public.consommables c on c.id = ic.consommable_id
     where ic.intervention_id = p_intervention_id
  loop
    if v_row.sur_table + v_row.paquet <> v_row.ouvert then
      raise exception
        'Écart de comptage sur % : % ouvert(s), % sur la table + % dans le paquet = %. Recomptage requis.',
        v_row.libelle, v_row.ouvert, v_row.sur_table, v_row.paquet, v_row.sur_table + v_row.paquet
        using errcode = 'P0001';
    end if;
  end loop;
end;
$fn$;

-- Les actes déjà clos ont été comptés sous l'ancienne règle, réconciliés :
-- ce qui manquait au paquet était utilisé, donc sur la table.
update public.intervention_consommables ic
   set quantite_sur_table = ic.quantite_initiale - ic.quantite_restante
  from public.interventions i
 where i.id = ic.intervention_id
   and i.statut = 'terminee'
   and ic.quantite_restante is not null
   and ic.quantite_sur_table is null;
