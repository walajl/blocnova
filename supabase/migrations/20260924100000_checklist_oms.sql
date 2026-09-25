-- ============================================================================
-- BlocNova — la checklist OMS « Sécurité du patient au bloc opératoire »
--
-- Le carnet du 19/09 confie au panseur et à l'instrumentiste la checklist OMS,
-- et subordonne la fermeture de l'intervention à un compte des compresses juste.
-- C'est exactement la structure de la checklist de l'OMS, reprise en France par
-- la HAS : trois temps de pause, et le dernier — avant la sortie de salle —
-- contient le décompte des instruments, compresses et aiguilles.
--
--   Sign In   avant l'induction anesthésique
--   Time Out  avant l'incision
--   Sign Out  avant la sortie du patient de la salle
--
-- La clôture exige désormais un Sign Out complet. Il remplace la « checklist de
-- fin d'intervention » maison, qui ne vérifiait qu'une case sans contenu.
--
-- Les items vivent dans une table, pas dans le code de l'application : c'est la
-- règle Zero-Static du projet, et c'est aussi ce qui permettra à un hôpital
-- d'adapter la liste à sa propre version sans recompiler l'APK.
-- ============================================================================

create table if not exists public.checklist_oms_items (
  moment      text     not null check (moment in ('sign_in', 'time_out', 'sign_out')),
  cle         text     not null,
  ordre       smallint not null,
  libelle_fr  text     not null,
  libelle_ar  text     not null,
  primary key (moment, cle)
);

alter table public.checklist_oms_items enable row level security;
alter table public.checklist_oms_items force row level security;

drop policy if exists checklist_oms_items_select on public.checklist_oms_items;
create policy checklist_oms_items_select on public.checklist_oms_items
  for select to authenticated using (public.auth_role() is not null);

insert into public.checklist_oms_items (moment, cle, ordre, libelle_fr, libelle_ar) values
  ('sign_in',  'identite_confirmee',   1, 'Identité du patient, intervention, site et consentement confirmés', 'تأكيد هوية المريض والعملية والموضع والموافقة'),
  ('sign_in',  'site_marque',          2, 'Site opératoire marqué (ou sans objet)',                             'تحديد موضع العملية (أو لا ينطبق)'),
  ('sign_in',  'anesthesie_verifiee',  3, 'Matériel et médicaments d''anesthésie vérifiés',                     'التحقق من معدات وأدوية التخدير'),
  ('sign_in',  'oxymetre',             4, 'Oxymètre de pouls en place et fonctionnel',                          'مقياس التأكسج في مكانه ويعمل'),
  ('sign_in',  'allergie_verifiee',    5, 'Allergies connues vérifiées',                                         'التحقق من الحساسية المعروفة'),
  ('sign_in',  'risque_intubation',    6, 'Risque d''intubation difficile évalué',                               'تقييم خطر صعوبة التنبيب'),
  ('sign_in',  'risque_saignement',    7, 'Risque de saignement > 500 ml évalué',                                'تقييم خطر النزيف أكثر من 500 مل'),
  ('time_out', 'equipe_presentee',     1, 'Membres de l''équipe présentés (nom et fonction)',                   'تقديم أعضاء الفريق (الاسم والوظيفة)'),
  ('time_out', 'patient_site_confirmes', 2, 'Patient, site et intervention confirmés à voix haute',              'تأكيد المريض والموضع والعملية بصوت مسموع'),
  ('time_out', 'antibioprophylaxie',   3, 'Antibioprophylaxie faite dans les 60 minutes (ou sans objet)',        'الوقاية بالمضادات الحيوية خلال 60 دقيقة (أو لا ينطبق)'),
  ('time_out', 'evenements_critiques', 4, 'Événements critiques anticipés par l''équipe',                         'توقع الأحداث الحرجة من قبل الفريق'),
  ('time_out', 'sterilite_confirmee',  5, 'Stérilité du matériel confirmée (indicateurs)',                       'تأكيد تعقيم المعدات (المؤشرات)'),
  ('time_out', 'imagerie_disponible',  6, 'Imagerie essentielle disponible (ou sans objet)',                     'توفر التصوير الأساسي (أو لا ينطبق)'),
  ('sign_out', 'intervention_enregistree', 1, 'Nom de l''intervention enregistré',                              'تسجيل اسم العملية'),
  ('sign_out', 'comptage_correct',     2, 'Compte des instruments, compresses et aiguilles correct',             'عدّ الأدوات والضمادات والإبر صحيح'),
  ('sign_out', 'prelevements_etiquetes', 3, 'Prélèvements étiquetés (ou sans objet)',                           'وسم العينات (أو لا ينطبق)'),
  ('sign_out', 'problemes_materiel',   4, 'Problèmes de matériel signalés (ou aucun)',                           'الإبلاغ عن مشاكل المعدات (أو لا يوجد)'),
  ('sign_out', 'consignes_postop',     5, 'Consignes post-opératoires transmises',                               'نقل التعليمات ما بعد العملية')
on conflict (moment, cle) do update
  set ordre = excluded.ordre, libelle_fr = excluded.libelle_fr, libelle_ar = excluded.libelle_ar;

create table if not exists public.checklist_oms (
  id              uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references public.interventions(id) on delete cascade,
  moment          text not null check (moment in ('sign_in', 'time_out', 'sign_out')),
  items           jsonb not null default '{}'::jsonb,
  complete        boolean not null default false,
  valide_par      uuid references public.profiles(id),
  valide_at       timestamptz,
  created_at      timestamptz not null default now(),
  unique (intervention_id, moment)
);

create index if not exists idx_checklist_oms_valide_par on public.checklist_oms (valide_par);

alter table public.checklist_oms enable row level security;
alter table public.checklist_oms force row level security;

-- Lecture pour l'équipe soignante ; aucune écriture directe : tout passe par la
-- fonction ci-dessous, qui calcule `complete` elle-même. Un client qui écrirait
-- `complete = true` sans cocher un seul item ne doit rien pouvoir clôturer.
drop policy if exists checklist_oms_select on public.checklist_oms;
create policy checklist_oms_select on public.checklist_oms
  for select to authenticated using (public.is_care_team());

drop trigger if exists audit_checklist_oms on public.checklist_oms;
create trigger audit_checklist_oms
  after insert or update or delete on public.checklist_oms
  for each row execute function public.audit_trigger();

-- ----------------------------------------------------------------------------
-- Enregistrer un temps de la checklist.
--
-- `complete` est calculé ici, jamais reçu : il est vrai si et seulement si tous
-- les items du temps sont cochés. On peut enregistrer un temps partiellement —
-- la checklist se remplit au fil de l'acte — mais il ne compte comme fait que
-- complet.
--
-- Le Sign Out ne s'enregistre pas coché « compte correct » si le compte ne
-- l'est pas : la case est une attestation humaine, et elle ne doit pas pouvoir
-- contredire l'arithmétique que la base connaît déjà.
-- ----------------------------------------------------------------------------
create or replace function public.enregistrer_checklist_oms(
  p_intervention_id uuid,
  p_moment          text,
  p_items           jsonb
)
returns public.checklist_oms
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_moi      uuid := (select auth.uid());
  v_statut   public.intervention_status;
  v_manquant integer;
  v_row      public.checklist_oms;
begin
  if not public.has_role('panseur', 'instrumentiste') then
    raise exception 'La checklist OMS est remplie par le panseur ou l''instrumentiste.'
      using errcode = '42501';
  end if;

  if v_moi is null then
    raise exception 'Session requise.' using errcode = '42501';
  end if;

  if p_moment not in ('sign_in', 'time_out', 'sign_out') then
    raise exception 'Temps de checklist inconnu : %.', p_moment using errcode = 'P0001';
  end if;

  select statut into v_statut from public.interventions where id = p_intervention_id;
  if v_statut is null then
    raise exception 'Intervention introuvable.' using errcode = 'P0002';
  end if;
  if v_statut in ('terminee', 'annulee') then
    raise exception 'Intervention close : la checklist ne se modifie plus.' using errcode = 'P0001';
  end if;

  -- Le compte ne peut pas être attesté juste s'il ne l'est pas.
  if p_moment = 'sign_out' and coalesce((p_items ->> 'comptage_correct')::boolean, false) then
    begin
      perform public.verifier_comptage_reconcilie(p_intervention_id);
    exception when others then
      raise exception 'Compte incorrect : %', sqlerrm using errcode = 'P0001';
    end;
  end if;

  select count(*) into v_manquant
    from public.checklist_oms_items i
   where i.moment = p_moment
     and not coalesce((p_items ->> i.cle)::boolean, false);

  insert into public.checklist_oms (intervention_id, moment, items, complete, valide_par, valide_at)
  values (p_intervention_id, p_moment, coalesce(p_items, '{}'::jsonb), v_manquant = 0,
          v_moi, case when v_manquant = 0 then now() end)
  on conflict (intervention_id, moment) do update
    set items      = excluded.items,
        complete   = excluded.complete,
        valide_par = excluded.valide_par,
        valide_at  = excluded.valide_at
  returning * into v_row;

  return v_row;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- L'arithmétique du comptage, extraite de la clôture pour être partagée.
--
-- La checklist de sortie et la clôture posent la même question — le compte
-- est-il juste ? — et elles doivent y répondre avec le même code, sinon l'une
-- finira par dire oui quand l'autre dit non.
-- ----------------------------------------------------------------------------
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
     and ic.quantite_restante is null;

  if v_missing > 0 then
    raise exception 'Comptage incomplet : % consommable(s) sans quantité restante.', v_missing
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
    select c.libelle,
           ic.quantite_utilisee as declare_utilise,
           coalesce((
             select sum(icons.quantite)
               from public.intervention_consommations icons
              where icons.intervention_id = ic.intervention_id
                and icons.consommable_id  = ic.consommable_id
           ), 0) as journalise
      from public.intervention_consommables ic
      join public.consommables c on c.id = ic.consommable_id
     where ic.intervention_id = p_intervention_id
  loop
    if v_row.declare_utilise is distinct from v_row.journalise then
      raise exception
        'Écart de comptage sur % : % déclaré(s) utilisé(s), % journalisé(s). Recomptage requis.',
        v_row.libelle, v_row.declare_utilise, v_row.journalise
        using errcode = 'P0001';
    end if;
  end loop;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- La clôture : le compte juste, puis le Sign Out OMS complet.
--
-- L'ordre compte. Le refus d'écart de comptage est le message que le panseur
-- doit lire en premier ; une checklist manquante vient après.
-- ----------------------------------------------------------------------------
create or replace function public.verifier_cloture(p_intervention_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  perform public.verifier_comptage_reconcilie(p_intervention_id);

  if not exists (
    select 1 from public.checklist_oms
     where intervention_id = p_intervention_id
       and moment = 'sign_out'
       and complete
  ) then
    raise exception 'Checklist OMS de sortie (Sign Out) incomplète : clôture impossible.'
      using errcode = 'P0001';
  end if;
end;
$fn$;

revoke execute on function public.enregistrer_checklist_oms(uuid, text, jsonb) from public, anon;
grant execute on function public.enregistrer_checklist_oms(uuid, text, jsonb) to authenticated;
revoke execute on function public.verifier_comptage_reconcilie(uuid) from public, anon;
grant execute on function public.verifier_comptage_reconcilie(uuid) to authenticated;
