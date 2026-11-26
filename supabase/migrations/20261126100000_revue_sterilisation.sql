-- Code review of 26/11/2026, sterilisation: the checks could be walked around.

-- 1 and 2. Trays change state only through the functions that check them.
--
-- intervention_boites_write and boites_write let clinicians write these tables
-- directly: an instrumentiste could POST a contaminated, expired or reserved tray
-- into a case (skipping scanner_boite_intervention), and an agent could PATCH a
-- contaminated tray, or one awaiting its biological indicator, straight to
-- « sterile » (skipping reprocessing, the autoclave and the indicator). Every
-- function that writes these tables is SECURITY DEFINER and the app never writes
-- them directly, so the direct grants go; reading stays as it was.
revoke insert, update, delete, truncate on public.intervention_boites from anon, authenticated;
revoke insert, update, delete, truncate on public.boites from anon, authenticated;

-- 4. A consumable line deleted from a planned case goes back into the stock.
--
-- The stock trigger only fired on insert and update, so declaring 10 compresses
-- and deleting the line left the stock 10 short with no movement recorded.
create or replace function public.stock_apres_suppression()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if coalesce(old.quantite_initiale, 0) <> 0 then
    update public.consommables set stock = stock + old.quantite_initiale where id = old.consommable_id;
    insert into public.stock_mouvements (consommable_id, sens, quantite, intervention_id, fait_par)
    values (old.consommable_id, case when old.quantite_initiale > 0 then 'entree' else 'sortie' end,
            abs(old.quantite_initiale), old.intervention_id, (select auth.uid()));
  end if;
  return old;
end;
$fn$;

drop trigger if exists trg_stock_apres_suppression on public.intervention_consommables;
create trigger trg_stock_apres_suppression
  after delete on public.intervention_consommables
  for each row execute function public.stock_apres_suppression();

-- A line cannot change item: the stock movement would stay on the old one.
create or replace function public.guard_consommable_fixe()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if (select auth.uid()) is not null and new.consommable_id is distinct from old.consommable_id then
    raise exception 'Une ligne de consommable ne change pas d''article : supprimez-la et déclarez l''autre.'
      using errcode = '42501';
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_guard_consommable_fixe on public.intervention_consommables;
create trigger trg_guard_consommable_fixe
  before update of consommable_id on public.intervention_consommables
  for each row execute function public.guard_consommable_fixe();
