-- ============================================================================
-- BlocNova — catalogue de référence des instruments chirurgicaux courants
--
-- Les instruments qu'on retrouve dans les boîtes des blocs tunisiens, de la
-- chirurgie générale à l'orthopédie, la gynécologie-obstétrique, l'urologie, le
-- vasculaire, le thoracique et la cœlioscopie, sous leurs noms français d'usage.
-- Chaque hôpital garde la main : il ajoute les siens, et ce fichier n'efface ni
-- ne renomme jamais rien (`on conflict do nothing`).
--
-- À charger après les migrations et avant `instruments_reference.sql`, dont
-- les empreintes se rattachent à ces codes.
-- ============================================================================
begin;

insert into public.instruments (code, libelle, categorie) values
  -- Bistouris
  ('INS-MAN-BI3', 'Manche de bistouri n°3',               'Bistouri'),
  ('INS-MAN-BIS', 'Manche de bistouri n°4',               'Bistouri'),
  ('INS-MAN-BI7', 'Manche de bistouri n°7',               'Bistouri'),

  -- Ciseaux
  ('INS-CIS-MAY', 'Ciseaux de Mayo',                      'Ciseaux'),
  ('INS-CIS-MET', 'Ciseaux de Metzenbaum',                'Ciseaux'),
  ('INS-CIS-FIL', 'Ciseaux à fils',                       'Ciseaux'),
  ('INS-CIS-IRI', 'Ciseaux à iris',                       'Ciseaux'),
  ('INS-CIS-POT', 'Ciseaux de Potts',                     'Ciseaux'),
  ('INS-CIS-STE', 'Ciseaux de Stevens',                   'Ciseaux'),
  ('INS-CIS-NEL', 'Ciseaux de Nelson',                    'Ciseaux'),
  ('INS-CIS-LIS', 'Ciseaux de Lister',                    'Ciseaux'),
  ('INS-CIS-EPI', 'Ciseaux à épisiotomie',                'Ciseaux'),
  ('INS-CIS-DUB', 'Ciseaux de Dubois (cordon)',           'Ciseaux'),

  -- Pinces hémostatiques et clamps
  ('INS-PIN-KOC', 'Pince de Kocher',                      'Pince hémostatique'),
  ('INS-PIN-HAL', 'Pince de Halsted',                     'Pince hémostatique'),
  ('INS-PIN-KEL', 'Pince de Kelly',                       'Pince hémostatique'),
  ('INS-PIN-CRI', 'Pince de Crile',                       'Pince hémostatique'),
  ('INS-PIN-PEA', 'Pince de Péan',                        'Pince hémostatique'),
  ('INS-PIN-BEN', 'Pince de Bengolea',                    'Pince hémostatique'),
  ('INS-PIN-JLF', 'Pince de Jean-Louis Faure',            'Pince hémostatique'),
  ('INS-PIN-LER', 'Pince de Leriche',                     'Pince hémostatique'),
  ('INS-PIN-MIX', 'Pince de Mixter',                      'Pince hémostatique'),
  ('INS-CLA-SAT', 'Clamp de Satinsky',                    'Clamp'),
  ('INS-CLA-DEB', 'Clamp de DeBakey',                     'Clamp'),
  ('INS-CLA-BUL', 'Clamp bulldog',                        'Clamp'),
  ('INS-CLA-DOY', 'Clamp intestinal de Doyen',            'Clamp'),

  -- Pinces de préhension
  ('INS-PIN-ALL', 'Pince d''Allis',                       'Pince de préhension'),
  ('INS-PIN-BAB', 'Pince de Babcock',                     'Pince de préhension'),
  ('INS-PIN-DUV', 'Pince de Duval',                       'Pince de préhension'),
  ('INS-PIN-CHA', 'Pince de Chaput',                      'Pince de préhension'),
  ('INS-PIN-POZ', 'Pince de Pozzi',                       'Pince de préhension'),
  ('INS-PIN-MUS', 'Pince de Museux',                      'Pince de préhension'),
  ('INS-PIN-BAC', 'Pince à champ de Backhaus',            'Pince de préhension'),
  ('INS-PIN-CHE', 'Pince de Chéron (à badigeon)',         'Pince de préhension'),
  ('INS-PIN-FOE', 'Pince de Foerster',                    'Pince de préhension'),
  ('INS-PIN-RAN', 'Pince de Randall',                     'Pince de préhension'),

  -- Pinces à disséquer
  ('INS-PIN-ANA', 'Pince anatomique',                     'Pince à disséquer'),
  ('INS-PIN-GRI', 'Pince à griffes',                      'Pince à disséquer'),
  ('INS-PIN-ADS', 'Pince d''Adson',                       'Pince à disséquer'),
  ('INS-PIN-ADG', 'Pince d''Adson à griffes',             'Pince à disséquer'),
  ('INS-PIN-DBK', 'Pince de DeBakey',                     'Pince à disséquer'),
  ('INS-PIN-RES', 'Pince de Resano',                      'Pince à disséquer'),
  ('INS-PIN-GER', 'Pince de Gerald',                      'Pince à disséquer'),
  ('INS-PIN-BAY', 'Pince à baïonnette',                   'Pince à disséquer'),
  ('INS-PIN-BIP', 'Pince bipolaire',                      'Pince à disséquer'),

  -- Porte-aiguilles
  ('INS-POR-AIG', 'Porte-aiguille',                       'Porte-aiguille'),
  ('INS-POR-CRW', 'Porte-aiguille de Crile-Wood',         'Porte-aiguille'),
  ('INS-POR-MAT', 'Porte-aiguille de Mathieu',            'Porte-aiguille'),
  ('INS-POR-CAS', 'Porte-aiguille de Castroviejo',        'Porte-aiguille'),

  -- Écarteurs et valves
  ('INS-ECA-FAR', 'Écarteur de Farabeuf',                 'Écarteur'),
  ('INS-ECA-GOS', 'Écarteur de Gosset',                   'Écarteur'),
  ('INS-DAV-ECA', 'Écarteur de Davidson',                 'Écarteur'),
  ('INS-ECA-LAN', 'Écarteur de Langenbeck',               'Écarteur'),
  ('INS-ECA-VOL', 'Écarteur de Volkmann',                 'Écarteur'),
  ('INS-ECA-RIC', 'Écarteur de Richardson',               'Écarteur'),
  ('INS-ECA-DEA', 'Écarteur de Deaver',                   'Écarteur'),
  ('INS-ECA-BAL', 'Écarteur de Balfour',                  'Écarteur'),
  ('INS-ECA-WEI', 'Écarteur de Weitlaner',                'Écarteur'),
  ('INS-ECA-GEL', 'Écarteur de Gelpi',                    'Écarteur'),
  ('INS-ECA-BEC', 'Écarteur de Beckman',                  'Écarteur'),
  ('INS-ECA-FIN', 'Écarteur de Finochietto',              'Écarteur'),
  ('INS-ECA-HOH', 'Écarteur de Hohmann',                  'Écarteur'),
  ('INS-ECA-SEN', 'Écarteur de Senn-Miller',              'Écarteur'),
  ('INS-ECA-ROU', 'Écarteur de Roux',                     'Écarteur'),
  ('INS-ECA-OLL', 'Écarteur d''Ollier',                   'Écarteur'),
  ('INS-VAL-DOY', 'Valve de Doyen',                       'Écarteur'),
  ('INS-VAL-MAL', 'Lame malléable',                       'Écarteur'),
  ('INS-VAL-VAG', 'Valve vaginale',                       'Écarteur'),
  ('INS-SPE-VAG', 'Spéculum vaginal',                     'Écarteur'),

  -- Os et orthopédie
  ('INS-CUR-VOL', 'Curette de Volkmann',                  'Os'),
  ('INS-RUG-DOY', 'Rugine de Doyen',                      'Os'),
  ('INS-RUG-FAR', 'Rugine de Farabeuf',                   'Os'),
  ('INS-OST-LAM', 'Ostéotome de Lambotte',                'Os'),
  ('INS-GOU-OSS', 'Gouge',                                'Os'),
  ('INS-MAI-CHI', 'Maillet',                              'Os'),
  ('INS-DAV-FAR', 'Davier de Farabeuf',                   'Os'),
  ('INS-DAV-LAM', 'Davier de Lambotte',                   'Os'),
  ('INS-CSA-LIS', 'Cisaille de Liston',                   'Os'),
  ('INS-PIN-GOU', 'Pince gouge',                          'Os'),
  ('INS-PIN-KER', 'Pince de Kerrison',                    'Os'),
  ('INS-PIN-CBR', 'Pince coupe-broche',                   'Os'),
  ('INS-RAP-OSS', 'Râpe à os',                            'Os'),
  ('INS-SCI-GIG', 'Scie de Gigli',                        'Os'),
  ('INS-TOU-ORT', 'Tournevis orthopédique',               'Os'),
  ('INS-COS-TOM', 'Costotome',                            'Os'),
  ('INS-RAP-COT', 'Rapprocheur de côtes',                 'Os'),

  -- Gynécologie, obstétrique, urologie
  ('INS-CUR-REC', 'Curette utérine de Récamier',          'Gynécologie-urologie'),
  ('INS-HYS-MET', 'Hystéromètre',                         'Gynécologie-urologie'),
  ('INS-BOU-HEG', 'Bougie de Hegar',                      'Gynécologie-urologie'),
  ('INS-BEN-URE', 'Béniqué',                              'Gynécologie-urologie'),

  -- Aspiration
  ('INS-CAN-YAN', 'Canule d''aspiration de Yankauer',     'Aspiration'),
  ('INS-CAN-POO', 'Canule de Poole',                      'Aspiration'),
  ('INS-CAN-FRA', 'Canule de Frazier',                    'Aspiration'),

  -- Cœlioscopie
  ('INS-COE-T10', 'Trocart 10 mm',                        'Cœlioscopie'),
  ('INS-COE-T05', 'Trocart 5 mm',                         'Cœlioscopie'),
  ('INS-COE-OPT', 'Optique 30°',                          'Cœlioscopie'),
  ('INS-COE-VER', 'Aiguille de Veress',                   'Cœlioscopie'),
  ('INS-COE-PRE', 'Pince à préhension cœlioscopique',     'Cœlioscopie'),
  ('INS-COE-CIS', 'Ciseaux cœlioscopiques',               'Cœlioscopie'),
  ('INS-COE-CRO', 'Crochet coagulateur',                  'Cœlioscopie'),
  ('INS-COE-BIP', 'Pince bipolaire cœlioscopique',        'Cœlioscopie'),
  ('INS-COE-CLI', 'Applicateur de clips',                 'Cœlioscopie'),
  ('INS-COE-ASP', 'Canule d''aspiration-lavage',          'Cœlioscopie'),

  -- Divers
  ('INS-SON-CAN', 'Sonde cannelée',                       'Divers'),
  ('INS-STY-BOU', 'Stylet boutonné',                      'Divers'),
  ('INS-DIS-PEN', 'Dissecteur de Penfield',               'Divers'),
  ('INS-CUP-INO', 'Cupule',                               'Divers'),
  ('INS-HAR-REN', 'Haricot',                              'Divers')
on conflict (code) do nothing;

commit;
