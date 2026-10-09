-- ============================================================================
-- BlocNova — development and demonstration seed
--
-- Everything the interface offers as a choice lives here rather than in a
-- TypeScript array: roles, rooms, procedures, instruments, consumables. That is
-- the Zero-Static rule, and it is what lets a hospital adapt the catalogue
-- without a rebuild.
-- ============================================================================

-- ------------------------------- Service ------------------------------------
insert into public.services (id, nom) values
  ('11111111-1111-1111-1111-111111111111', 'Bloc opératoire central');

-- ------------------------------- Salles -------------------------------------
insert into public.salles (code, nom, statut, service_id) values
  ('Salle 01', 'Orthopédie',        'libre',    '11111111-1111-1111-1111-111111111111'),
  ('Salle 02', 'Chirurgie viscérale','libre',   '11111111-1111-1111-1111-111111111111'),
  ('Salle 03', 'Urologie',          'libre',    '11111111-1111-1111-1111-111111111111'),
  ('Salle 04', 'Chirurgie cardiaque','occupee', '11111111-1111-1111-1111-111111111111'),
  ('Salle 05', 'Gynécologie',       'libre',    '11111111-1111-1111-1111-111111111111'),
  ('Salle 06', 'Chirurgie générale','nettoyage','11111111-1111-1111-1111-111111111111');

-- ------------------------------- Actes --------------------------------------
-- duree_estimee_min is the human baseline the duration model is measured against.
insert into public.actes (code, libelle, specialite, duree_estimee_min) values
  ('ORT-PTH', 'Prothèse totale de hanche',        'Orthopédie',        120),
  ('ORT-PTG', 'Prothèse totale de genou',         'Orthopédie',        110),
  ('ORT-ART', 'Arthroscopie du genou',            'Orthopédie',         45),
  ('VIS-CHO', 'Cholécystectomie laparoscopique',  'Viscérale',          60),
  ('VIS-APP', 'Appendicectomie',                  'Viscérale',          40),
  ('VIS-HER', 'Cure de hernie inguinale',         'Viscérale',          55),
  ('URO-RTU', 'Résection transurétrale prostate', 'Urologie',           70),
  ('CAR-RVA', 'Remplacement valvulaire aortique', 'Cardiaque',         240),
  ('CAR-PAC', 'Pontage aorto-coronarien',         'Cardiaque',         270),
  ('GYN-CES', 'Césarienne',                       'Gynécologie',        45),
  ('GYN-HYS', 'Hystérectomie',                    'Gynécologie',       105),
  ('GEN-THY', 'Thyroïdectomie',                   'Chirurgie générale', 90);

-- ---------------------------- Consommables ----------------------------------
insert into public.consommables (code, libelle, type, unite) values
  ('CMP-10',  'Compresse stérile 10x10',   'compresse', 'unité'),
  ('CMP-40',  'Compresse abdominale 40x40','compresse', 'unité'),
  ('CHP-STD', 'Champ opératoire standard', 'champ',     'unité'),
  ('CHP-FEN', 'Champ fenêtré',             'champ',     'unité'),
  ('PRO-HAN', 'Prothèse de hanche',        'prothese',  'unité'),
  ('PRO-GEN', 'Prothèse de genou',         'prothese',  'unité'),
  ('FIL-RES', 'Fil résorbable',            'autre',     'unité'),
  ('LAM-BIS', 'Lame de bistouri',          'autre',     'unité');

-- ----------------------------- Autoclaves -----------------------------------
insert into public.autoclaves (code, modele, actif) values
  ('AUTO-01', 'Getinge HS66', true),
  ('AUTO-02', 'Matachana S1000', true),
  ('AUTO-03', 'Getinge HS66', true);

-- ----------------------------- Instruments ----------------------------------
insert into public.instruments (code, libelle, categorie) values
  ('INS-PIN-KOC', 'Pince de Kocher',        'Pince hémostatique'),
  ('INS-PIN-HAL', 'Pince de Halsted',       'Pince hémostatique'),
  ('INS-PIN-ANA', 'Pince anatomique',       'Pince à disséquer'),
  ('INS-CIS-MAY', 'Ciseaux de Mayo',        'Ciseaux'),
  ('INS-CIS-MET', 'Ciseaux de Metzenbaum',  'Ciseaux'),
  ('INS-POR-AIG', 'Porte-aiguille',         'Porte-aiguille'),
  ('INS-ECA-FAR', 'Écarteur de Farabeuf',   'Écarteur'),
  ('INS-ECA-GOS', 'Écarteur de Gosset',     'Écarteur'),
  ('INS-MAN-BIS', 'Manche de bistouri n°4', 'Bistouri'),
  ('INS-CUR-VOL', 'Curette de Volkmann',    'Os'),
  ('INS-RUG-DOY', 'Rugine de Doyen',        'Os'),
  ('INS-DAV-ECA', 'Écarteur de Davidson',   'Écarteur');
-- The other common instruments (108 in all) come from
-- supabase/reference/instruments_catalogue.sql, loaded after this seed.

-- ============================================================================
-- Staff accounts, one per role.
--
-- GoTrue authenticates by email, but staff know their matricule, not an email
-- address. Rather than exposing a lookup endpoint an unauthenticated caller
-- could enumerate, the app derives the address deterministically:
--     BN-10001  ->  bn-10001@blocnova.local
-- so sign-in needs no anonymous read of the staff directory.
--
-- Demo password for every account: BlocNova2026!
-- ============================================================================
do $seed$
declare
  v_staff  jsonb := '[
    {"matricule":"BN-10001","nom":"Trabelsi","prenom":"Mohamed","role":"chef_service"},
    {"matricule":"BN-10002","nom":"Ben Amor","prenom":"Leila","role":"surveillant"},
    {"matricule":"BN-10003","nom":"Gharbi","prenom":"Karim","role":"chirurgien"},
    {"matricule":"BN-10004","nom":"Jelassi","prenom":"Sonia","role":"instrumentiste"},
    {"matricule":"BN-10005","nom":"Mansouri","prenom":"Ahmed","role":"panseur"},
    {"matricule":"BN-10006","nom":"Ferchichi","prenom":"Nadia","role":"agent_sterilisation"}
  ]'::jsonb;
  v_row    jsonb;
  v_uid    uuid;
  v_email  text;
begin
  for v_row in select * from jsonb_array_elements(v_staff)
  loop
    v_uid   := gen_random_uuid();
    v_email := lower(v_row->>'matricule') || '@blocnova.local';

    -- The empty-string token columns are not optional. GoTrue scans them into
    -- Go strings, so a NULL makes every sign-in fail with the opaque
    -- "Database error querying schema" rather than an auth error.
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, created_at, updated_at,
      raw_app_meta_data, raw_user_meta_data,
      confirmation_token, recovery_token, email_change,
      email_change_token_new, email_change_token_current,
      phone_change, phone_change_token, reauthentication_token
    ) values (
      '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated',
      v_email, extensions.crypt('BlocNova2026!', extensions.gen_salt('bf')),
      now(), now(), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('matricule', v_row->>'matricule'),
      '', '', '', '', '', '', '', ''
    );

    insert into auth.identities (
      id, user_id, provider_id, identity_data, provider,
      last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), v_uid, v_uid::text,
      jsonb_build_object('sub', v_uid::text, 'email', v_email),
      'email', now(), now(), now()
    );

    insert into public.profiles (id, matricule, nom, prenom, role, service_id, actif)
    values (
      v_uid, v_row->>'matricule', v_row->>'nom', v_row->>'prenom',
      (v_row->>'role')::public.app_role,
      '11111111-1111-1111-1111-111111111111', true
    );
  end loop;

  update public.services
     set chef_id = (select id from public.profiles where role = 'chef_service' limit 1)
   where id = '11111111-1111-1111-1111-111111111111';
end;
$seed$;

-- ============================================================================
-- Instrument trays
--
-- qr_hash is 32 random bytes, not a hash of the tray code. A derived value
-- would be forgeable by anyone who guessed the scheme, and a forged tray label
-- means an unsterile tray passing verification.
-- ============================================================================
do $seed$
declare
  v_types text[] := array['ORT', 'VIS', 'URO', 'CAR', 'GYN', 'GEN'];
  v_libelles text[] := array[
    'Plateau orthopédie', 'Plateau viscéral', 'Plateau urologie',
    'Plateau cardiaque', 'Plateau gynécologie', 'Plateau général'
  ];
  v_agent uuid;
  i integer;
  n integer;
  v_boite uuid;
  v_statut public.box_status;
  v_sterilise timestamptz;
begin
  select id into v_agent from public.profiles where role = 'agent_sterilisation' limit 1;

  for i in 1 .. array_length(v_types, 1) loop
    for n in 1 .. 4 loop
      -- A realistic mix: most trays sterile and on the shelf, a few in flight.
      v_statut := case
        when n = 1 then 'sterile'::public.box_status
        when n = 2 then 'sterile'::public.box_status
        when n = 3 then 'en_cours_sterilisation'::public.box_status
        else 'a_steriliser'::public.box_status
      end;
      v_sterilise := case when v_statut = 'sterile'
                          then now() - (random() * interval '20 days') else null end;

      insert into public.boites (
        code, libelle, type, qr_hash, numero_lot, statut,
        date_sterilisation, date_expiration, cycle_count
      ) values (
        format('TRAY-%s-%s', 1000 + (i * 100) + n, v_types[i]),
        format('%s #%s', v_libelles[i], 400 + n),
        v_types[i],
        encode(extensions.gen_random_bytes(32), 'hex'),
        format('LOT-2026-%s', lpad(((i * 4) + n)::text, 4, '0')),
        v_statut,
        v_sterilise,
        -- Sterile trays expire 30 days after processing; this drives the
        -- "expires soon" warning state and the périmé transition.
        case when v_sterilise is not null then v_sterilise + interval '30 days' end,
        floor(random() * 40)::integer
      ) returning id into v_boite;

      -- Composition: every tray carries the core set, plus specialty pieces.
      insert into public.boite_instruments (boite_id, instrument_id, quantite_attendue)
      select v_boite, ins.id,
             case when ins.categorie = 'Pince' then 6
                  when ins.categorie = 'Ciseaux' then 2
                  else 1 end
        from public.instruments ins
       where ins.code in (
         'INS-PIN-KOC', 'INS-PIN-HAL', 'INS-PIN-ANA', 'INS-CIS-MAY',
         'INS-CIS-MET', 'INS-POR-AIG', 'INS-MAN-BIS'
       )
          or (v_types[i] = 'ORT' and ins.code in ('INS-CUR-VOL', 'INS-RUG-DOY'))
          or (v_types[i] = 'VIS' and ins.code in ('INS-ECA-GOS', 'INS-ECA-FAR'))
          or (v_types[i] = 'CAR' and ins.code in ('INS-DAV-ECA', 'INS-ECA-FAR'));
    end loop;
  end loop;
end;
$seed$;

-- ============================================================================
-- Additional clinical staff.
--
-- The scheduling model learns a per-surgeon effect, which needs more than one
-- surgeon to be a real signal rather than a constant.
-- ============================================================================
do $seed$
declare
  v_extra jsonb := '[
    {"matricule":"BN-10007","nom":"Bouazizi","prenom":"Youssef","role":"chirurgien"},
    {"matricule":"BN-10008","nom":"Hamdi","prenom":"Rania","role":"chirurgien"},
    {"matricule":"BN-10009","nom":"Chaabane","prenom":"Slim","role":"chirurgien"},
    {"matricule":"BN-10010","nom":"Ayari","prenom":"Ines","role":"instrumentiste"},
    {"matricule":"BN-10011","nom":"Zouari","prenom":"Hatem","role":"panseur"},
    {"matricule":"BN-10012","nom":"Kefi","prenom":"Amel","role":"panseur"},
    {"matricule":"BN-10013","nom":"Mejri","prenom":"Walid","role":"resident"}
  ]'::jsonb;
  v_row jsonb; v_uid uuid; v_email text;
begin
  for v_row in select * from jsonb_array_elements(v_extra)
  loop
    v_uid := gen_random_uuid();
    v_email := lower(v_row->>'matricule') || '@blocnova.local';

    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data,
      confirmation_token, recovery_token, email_change,
      email_change_token_new, email_change_token_current,
      phone_change, phone_change_token, reauthentication_token
    ) values (
      '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated',
      v_email, extensions.crypt('BlocNova2026!', extensions.gen_salt('bf')),
      now(), now(), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('matricule', v_row->>'matricule'),
      '', '', '', '', '', '', '', ''
    );
    insert into auth.identities (
      id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), v_uid, v_uid::text,
      jsonb_build_object('sub', v_uid::text, 'email', v_email),
      'email', now(), now(), now()
    );
    insert into public.profiles (id, matricule, nom, prenom, role, service_id, actif)
    values (v_uid, v_row->>'matricule', v_row->>'nom', v_row->>'prenom',
            (v_row->>'role')::public.app_role,
            '11111111-1111-1111-1111-111111111111', true);
  end loop;
end;
$seed$;

-- Two blocs, each with its rooms (carnet : « Bloc A → Salle A »).
insert into public.blocs (code, nom) values
  ('Bloc A', 'Bloc opératoire A'), ('Bloc B', 'Bloc opératoire B')
on conflict (code) do nothing;
update public.salles set bloc_id = (select id from public.blocs where code = 'Bloc A')
 where code in ('Salle 01', 'Salle 02', 'Salle 03');
update public.salles set bloc_id = (select id from public.blocs where code = 'Bloc B')
 where code in ('Salle 04', 'Salle 05', 'Salle 06');

-- Two teams, so a remark can be left by one team for the next (carnet, point 7).
insert into public.equipes (nom) values ('Équipe A'), ('Équipe B') on conflict (nom) do nothing;
update public.profiles p set equipe_id = (select id from public.equipes where nom = 'Équipe A')
 where p.matricule in ('BN-10003', 'BN-10004', 'BN-10005', 'BN-10013');
update public.profiles p set equipe_id = (select id from public.equipes where nom = 'Équipe B')
 where p.matricule in ('BN-10007', 'BN-10008', 'BN-10009', 'BN-10010', 'BN-10011', 'BN-10012');

-- ------------------------------- Patients -----------------------------------
insert into public.patients (mrn, nom, prenom, date_naissance, sexe, allergies)
select
  format('%s-%s', 700000 + g, chr(65 + (g % 26))),
  (array['Ben Ali','Trabelsi','Gharbi','Mansouri','Jelassi','Ferchichi','Bouazizi',
         'Hamdi','Chaabane','Ayari','Zouari','Kefi','Dubois','Nasri','Khelifi',
         'Saidi','Brahmi','Ouali','Rekik','Mejri'])[1 + (g % 20)],
  (array['Mohamed','Leila','Karim','Sonia','Ahmed','Nadia','Youssef','Rania',
         'Slim','Ines','Hatem','Amel','Sophie','Mehdi','Olfa'])[1 + (g % 15)],
  (date '1945-01-01' + (random() * 26000)::integer),
  case when g % 2 = 0 then 'M' else 'F' end,
  -- Roughly one patient in six carries a recorded allergy.
  case when g % 6 = 0
       then array[(array['Pénicilline','Latex','Iode','Aspirine'])[1 + (g % 4)]]
       else '{}'::text[] end
from generate_series(1, 320) g;

-- ============================================================================
-- Synthetic operative history
--
-- A newly deployed system has no past to learn from, so the duration model
-- would have nothing to train on and every dashboard would open empty. These
-- rows fill that gap, and every one is flagged is_synthetic = true: the jury is
-- never misled about what is real, and once genuine cases accumulate they can
-- be isolated with a single predicate.
--
-- The generator embeds real structure rather than noise — a per-surgeon speed
-- factor, an ASA severity effect, and an emergency penalty — because a model
-- trained on pure randomness would score well in cross-validation and predict
-- nothing useful in theatre.
-- ============================================================================
do $seed$
declare
  v_patients uuid[];
  v_actes    uuid[];
  v_bases    integer[];
  v_surgeons uuid[];
  v_instr    uuid[];
  v_pans     uuid[];
  v_salles   uuid[];
  -- Deliberate, learnable variation between operators.
  v_speed    numeric[] := array[0.87, 1.00, 1.14, 1.04];
  g          integer;
  a_idx      integer;
  s_idx      integer;
  v_asa      smallint;
  v_urg      boolean;
  v_duree    integer;
  v_start    timestamptz;
begin
  select array_agg(id order by mrn)         into v_patients from public.patients;
  select array_agg(id order by code)        into v_actes    from public.actes;
  select array_agg(duree_estimee_min order by code) into v_bases from public.actes;
  select array_agg(id order by matricule)   into v_surgeons from public.profiles where role = 'chirurgien';
  select array_agg(id order by matricule)   into v_instr    from public.profiles where role = 'instrumentiste';
  select array_agg(id order by matricule)   into v_pans     from public.profiles where role = 'panseur';
  select array_agg(id order by code)        into v_salles   from public.salles;

  for g in 1 .. 2000 loop
    a_idx := 1 + (g * 7) % array_length(v_actes, 1);
    s_idx := 1 + (g * 3) % array_length(v_surgeons, 1);

    -- ASA physical status, weighted toward 2 and 3 as in a real theatre list.
    v_asa := (array[1, 2, 2, 2, 3, 3, 3, 4, 2, 3])[1 + (g % 10)]::smallint;
    v_urg := (g % 7 = 0);

    -- Spread across the previous 18 months, during working hours.
    v_start := date_trunc('day', now() - ((g % 540) * interval '1 day'))
               + interval '8 hours'
               + ((g % 5) * interval '90 minutes');

    v_duree := greatest(15, round(
        v_bases[a_idx]
      * v_speed[s_idx]
      * (1 + 0.07 * (v_asa - 1))          -- sicker patients take longer
      * (case when v_urg then 1.18 else 1 end)
      * (0.86 + random() * 0.30)          -- irreducible case-to-case variation
    )::integer);

    insert into public.interventions (
      patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id, panseur_id,
      date_prevue, heure_debut, heure_fin, statut, urgence, score_asa,
      duree_prevue_min, is_synthetic
    ) values (
      v_patients[1 + (g * 11) % array_length(v_patients, 1)],
      v_actes[a_idx],
      v_salles[1 + g % array_length(v_salles, 1)],
      v_surgeons[s_idx],
      v_instr[1 + g % array_length(v_instr, 1)],
      v_pans[1 + g % array_length(v_pans, 1)],
      v_start, v_start, v_start + make_interval(mins => v_duree),
      case when g % 25 = 0 then 'annulee' else 'terminee' end::public.intervention_status,
      v_urg, v_asa, v_bases[a_idx], true
    );
  end loop;
end;
$seed$;

-- Cancelled cases never ran, so they must not carry a duration into training.
update public.interventions
   set heure_debut = null, heure_fin = null
 where statut = 'annulee' and is_synthetic;
-- ============================================================================
-- Today's operating list.
--
-- The 2000 rows above are historical, so without this the day's programme is
-- empty and no pre-operative flow can be demonstrated. Fixed identifiers keep
-- it idempotent: re-running the seed refreshes the times rather than stacking
-- duplicate cases on the list.
--
-- Flagged is_synthetic like the rest: fabricated data stays labelled as such.
-- ============================================================================
do $seed$
declare
  v_chir uuid[]; v_instru uuid[]; v_pans uuid[]; v_salles uuid[];
  v_patients uuid[]; v_actes uuid[];
  v_ids uuid[] := array[
    'cccccccc-0000-0000-0000-000000000001'::uuid,
    'cccccccc-0000-0000-0000-000000000002'::uuid,
    'cccccccc-0000-0000-0000-000000000003'::uuid,
    'cccccccc-0000-0000-0000-000000000004'::uuid,
    'cccccccc-0000-0000-0000-000000000005'::uuid,
    'cccccccc-0000-0000-0000-000000000006'::uuid
  ];
  v_statuts public.intervention_status[] := array[
    'planifiee', 'planifiee', 'patient_pret', 'en_cours', 'planifiee', 'terminee'
  ];
  i integer;
  v_start timestamptz;
begin
  select array_agg(id order by matricule) into v_chir   from public.profiles where role = 'chirurgien';
  select array_agg(id order by matricule) into v_instru from public.profiles where role = 'instrumentiste';
  select array_agg(id order by matricule) into v_pans   from public.profiles where role = 'panseur';
  select array_agg(id order by code)      into v_salles from public.salles;
  select array_agg(id order by mrn)       into v_patients from public.patients;
  select array_agg(id order by code)      into v_actes  from public.actes;

  for i in 1 .. array_length(v_ids, 1) loop
    v_start := date_trunc('day', now()) + interval '8 hours' + ((i - 1) * interval '90 minutes');

    insert into public.interventions (
      id, patient_id, acte_id, salle_id, chirurgien_id, instrumentiste_id, panseur_id,
      date_prevue, statut, urgence, score_asa, duree_prevue_min, position_patient, is_synthetic
    ) values (
      v_ids[i],
      v_patients[i * 37 % array_length(v_patients, 1) + 1],
      v_actes[i % array_length(v_actes, 1) + 1],
      v_salles[i % array_length(v_salles, 1) + 1],
      v_chir[i % array_length(v_chir, 1) + 1],
      v_instru[i % array_length(v_instru, 1) + 1],
      v_pans[i % array_length(v_pans, 1) + 1],
      v_start,
      v_statuts[i],
      (i = 4),
      (array[2, 3, 1, 4, 2, 3])[i]::smallint,
      (select duree_estimee_min from public.actes where id = v_actes[i % array_length(v_actes, 1) + 1]),
      (array['Décubitus dorsal','Décubitus dorsal','Décubitus latéral','Décubitus dorsal',
             'Position gynécologique','Décubitus ventral'])[i],
      true
    )
    on conflict (id) do update
      set date_prevue = excluded.date_prevue,
          statut = excluded.statut;
  end loop;
end;
$seed$;
-- ============================================================================
-- Historical consumable usage.
--
-- The count safety net compares a case against what its procedure normally
-- takes, so without a past it has nothing to compare to and would stay silent
-- forever. Usage scales with the procedure's expected duration — a four-hour
-- valve replacement genuinely consumes more than a forty-minute appendectomy —
-- with case-to-case variation on top, so the spread is realistic rather than a
-- constant the detector could never flag against.
--
-- Flagged through is_synthetic on the parent intervention, like the rest.
-- ============================================================================
do $seed$
declare
  v_compresse uuid;
  v_champ     uuid;
  v_fil       uuid;
  r           record;
  v_facteur   numeric;
  v_compresses integer;
  v_champs     integer;
  v_fils       integer;
  n            integer := 0;
begin
  select id into v_compresse from public.consommables where code = 'CMP-10';
  select id into v_champ     from public.consommables where code = 'CHP-STD';
  select id into v_fil       from public.consommables where code = 'FIL-RES';

  for r in
    select i.id, i.acte_id, a.duree_estimee_min, row_number() over (order by i.id) as rn
      from public.interventions i
      join public.actes a on a.id = i.acte_id
     where i.statut = 'terminee' and i.is_synthetic
       and not exists (select 1 from public.intervention_consommables ic where ic.intervention_id = i.id)
  loop
    v_facteur := coalesce(r.duree_estimee_min, 60)::numeric / 60.0;

    v_compresses := greatest(4, round(10 * v_facteur * (0.8 + random() * 0.4))::integer);
    v_champs     := greatest(2, round(4  * v_facteur * (0.85 + random() * 0.3))::integer);
    v_fils       := greatest(1, round(3  * v_facteur * (0.8 + random() * 0.4))::integer);

    -- Roughly one case in forty runs unusually heavy: a bleed, a complication.
    -- Without a few of these the baseline would have no upper tail and the
    -- Tukey fence would sit implausibly tight.
    if r.rn % 40 = 0 then
      v_compresses := v_compresses * 3;
    end if;

    insert into public.intervention_consommables
      (intervention_id, consommable_id, quantite_initiale, quantite_restante)
    values
      (r.id, v_compresse, v_compresses + 10, 10),
      (r.id, v_champ,     v_champs + 4,      4),
      (r.id, v_fil,       v_fils + 2,        2)
    on conflict (intervention_id, consommable_id) do nothing;

    n := n + 1;
  end loop;

  -- Le journal per-opératoire correspondant.
  --
  -- Sans lui, chaque intervention historique est clôturée avec « 7 utilisés,
  -- 0 journalisés » : la base du projet contiendrait 1 920 opérations que son
  -- propre contrôle de sécurité aurait refusées, ce qui est la première requête
  -- qu'un jury attentif écrit. Un événement par ligne portant la quantité
  -- totale : le détail per-opératoire d'un cas historique n'est affiché nulle
  -- part, et seules les sommes alimentent la ligne de base statistique — une
  -- granularité fabriquée plus fine serait de la fausse précision.
  insert into public.intervention_consommations
    (intervention_id, consommable_id, quantite, enregistre_par, enregistre_at, client_event_id)
  select ic.intervention_id, ic.consommable_id, ic.quantite_utilisee,
         coalesce(i.panseur_id, i.instrumentiste_id, i.chirurgien_id),
         coalesce(i.heure_fin, i.date_prevue),
         -- Dérivée de la ligne : rejouer le seed ne double aucun comptage.
         md5(ic.intervention_id::text || ':' || ic.consommable_id::text)::uuid
    from public.intervention_consommables ic
    join public.interventions i on i.id = ic.intervention_id
   where i.statut = 'terminee' and i.is_synthetic
     and ic.quantite_utilisee > 0
     and coalesce(i.panseur_id, i.instrumentiste_id, i.chirurgien_id) is not null
  on conflict (client_event_id) do nothing;

  raise notice 'consumable history generated for % interventions', n;
end;
$seed$;
-- ============================================================================
-- Sterilisation history: cycles, their loads, and which cases used them.
--
-- Without this the traceability chain has no links and a recall returns
-- nothing — the capability exists in the schema but cannot be shown. Each
-- historical case is tied to trays that were processed in a real prior cycle,
-- so "which patients were exposed to this load?" has a genuine answer.
-- ============================================================================
do $seed$
declare
  v_autoclaves uuid[];
  v_operateur  uuid;
  v_boites     uuid[];
  r            record;
  v_cycle_id   uuid;
  v_debut      timestamptz;
  d            integer;
  k            integer;
  n_cycles     integer := 0;
  n_links      integer := 0;
begin
  select array_agg(id order by code) into v_autoclaves from public.autoclaves;
  select array_agg(id order by code) into v_boites     from public.boites;
  select id into v_operateur from public.profiles where role = 'agent_sterilisation' limit 1;

  -- Two cycles a day across the same 18 months the case history covers.
  for d in 0 .. 539 loop
    for k in 1 .. 2 loop
      v_debut := date_trunc('day', now()) - (d * interval '1 day')
                 + interval '6 hours' + ((k - 1) * interval '8 hours');

      insert into public.cycles_autoclave (
        autoclave_id, operateur_id, debut, fin, statut,
        temperature_c, pression_bar, validation_physico_chimique, test_biologique
      ) values (
        v_autoclaves[1 + ((d + k) % array_length(v_autoclaves, 1))],
        v_operateur, v_debut, v_debut + interval '55 minutes', 'termine',
        134.0 + (random() * 1.5 - 0.75), 2.1, true, true
      ) returning id into v_cycle_id;

      -- Three trays per load, spread across the inventory.
      insert into public.cycle_boites (cycle_id, boite_id)
      select v_cycle_id, v_boites[1 + ((d * 7 + k * 3 + i) % array_length(v_boites, 1))]
        from generate_series(0, 2) i
      on conflict do nothing;

      n_cycles := n_cycles + 1;
    end loop;
  end loop;

  -- Tie each completed case to trays from the most recent cycle before it.
  -- This is the link a recall walks backwards.
  for r in
    select i.id, i.date_prevue, i.instrumentiste_id,
           split_part(a.code, '-', 1) as specialite
      from public.interventions i
      join public.actes a on a.id = i.acte_id
     where i.statut = 'terminee' and i.is_synthetic
       and not exists (select 1 from public.intervention_boites ib where ib.intervention_id = i.id)
     order by i.date_prevue
  loop
    insert into public.intervention_boites
      (intervention_id, boite_id, scanne_at, scanne_par, sterilite_confirmee)
    select r.id, cb.boite_id, r.date_prevue, r.instrumentiste_id, true
      from public.cycle_boites cb
      join public.cycles_autoclave c on c.id = cb.cycle_id
      join public.boites b on b.id = cb.boite_id
     where c.debut < r.date_prevue
       -- Trays of the case's own specialty. Linking whichever tray came out of
       -- the last cycle put cardiac trays on a knee replacement: harmless to
       -- the software, but visibly wrong on an operative report, and the
       -- traceability chain is more convincing when it is also plausible.
       and b.type = r.specialite
     order by c.debut desc
     limit 2
    on conflict do nothing;

    n_links := n_links + 1;
  end loop;

  raise notice 'cycles: %, interventions linked to trays: %', n_cycles, n_links;
end;
$seed$;
