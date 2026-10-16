-- ============================================================================
-- BlocNova — le dessin du catalogue à côté du nom de l'instrument
--
-- Le catalogue Holtex que le service a donné comme liste de référence dessine
-- presque chaque article. L'IA n'en apprend rien (mesuré le 16/10/2026,
-- ml/instruments/catalogue/) ; l'agent, si : quand l'IA propose « Pince de
-- Kocher », le dessin à côté dit d'un coup d'œil si c'est bien celle-là, et
-- dans « Apprendre », quel instrument photographier.
--
-- Les dessins sont ceux de Holtex : ils restent dans la base de l'hôpital,
-- lisibles du seul personnel connecté, jamais dans le code ni sur un site
-- public. Ils se chargent depuis le PDF de l'hôpital
-- (ml/instruments/catalogue/dessins_sql.py), pas depuis l'application.
-- ============================================================================

create table if not exists public.instrument_dessins (
  instrument_id uuid primary key references public.instruments(id) on delete cascade,
  mime          text not null check (mime = 'image/jpeg'),
  contenu       text not null check (length(contenu) <= 200000), -- base64, 150 Ko
  source        text not null check (length(btrim(source)) between 1 and 200),
  created_at    timestamptz not null default now()
);

alter table public.instrument_dessins enable row level security;
alter table public.instrument_dessins force row level security;
-- Lecture par tout le personnel connecté, comme le catalogue ; aucune écriture
-- depuis l'application.
drop policy if exists instrument_dessins_select on public.instrument_dessins;
create policy instrument_dessins_select on public.instrument_dessins
  for select to authenticated using (public.auth_role() is not null);
revoke all on public.instrument_dessins from anon;
revoke insert, update, delete on public.instrument_dessins from authenticated;
