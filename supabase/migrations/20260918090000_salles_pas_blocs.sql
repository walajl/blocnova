-- ============================================================================
-- BlocNova — une salle n'est pas un bloc
--
-- Le modèle était juste et le vocabulaire faux, ce qui est la pire combinaison :
-- rien ne casse, et tout le monde lit de travers.
--
-- Le service « Bloc opératoire central » EST le bloc. Il contient six salles.
-- Or ces salles portaient les codes « Bloc 01 » … « Bloc 06 », si bien que
-- l'agenda affichait « 09:00 · Bloc 02 » — comme s'il existait six blocs
-- opératoires dans l'hôpital, et non six salles dans celui-ci. Un chirurgien
-- qui lit « Bloc 02 » comprend « l'autre bloc », pas « la salle 2 ».
--
-- Le champ `nom` portait déjà la spécialité (Orthopédie, Urologie…) et reste
-- inchangé : c'est bien l'affectation habituelle de la salle.
--
-- Seul `code` change, et il est affiché à cinq endroits de l'interface, tous
-- passant par `salle.code`. Rien d'autre à reprendre.
-- ============================================================================

update public.salles
   set code = 'Salle ' || ltrim(substring(code from 'Bloc\s+(\d+)'), '0')
 where code ~ '^Bloc\s+\d+$';

-- Le commentaire de colonne portait l'ancien exemple, et c'est la première
-- chose que lit quelqu'un qui découvre le schéma.
comment on column public.salles.code is
  'Identifiant court de la salle, tel qu''il est affiché au planning — « Salle 2 ».
   Le bloc opératoire lui-même est le service auquel la salle appartient.';

do $$
declare v_restant integer;
begin
  select count(*) into v_restant from public.salles where code like 'Bloc%';
  if v_restant > 0 then
    raise exception 'Renommage incomplet : % salle(s) portent encore « Bloc ».', v_restant;
  end if;
  raise notice 'Salles renommées : %', (select string_agg(code, ', ' order by code) from public.salles);
end;
$$;
