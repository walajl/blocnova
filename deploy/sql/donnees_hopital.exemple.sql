-- ============================================================================
-- BlocNova — données propres à l'hôpital, chargées une fois à l'installation.
--
-- Copiez ce fichier en donnees_hopital.sql, remplacez les exemples par les
-- vôtres, puis : bash deploy/scripts/installer-base.sh deploy/sql/donnees_hopital.sql
--
-- Salles, blocs, équipes, actes, consommables et autoclaves ne se créent pas
-- depuis l'application : pour en ajouter, ajoutez la ligne ici et rechargez le
-- fichier (guide, étape 5). Aucun patient ici, jamais.
-- Les instruments (570) sont déjà chargés par le catalogue ; les boîtes et
-- leur composition se créent dans l'application (Stérilisation → Nouvelle boîte).
-- « on conflict do nothing » : certaines lignes (aiguilles, lames) sont déjà
-- créées par les migrations ; le fichier peut aussi être relancé sans doublon.
-- ============================================================================

-- Le service. Le premier chef de service y est rattaché.
insert into public.services (nom) values
  ('Bloc opératoire central')
on conflict do nothing;

-- Les blocs, puis leurs salles. statut : 'libre' au départ.
insert into public.blocs (code, nom) values
  ('Bloc A', 'Bloc opératoire A')
on conflict do nothing;

insert into public.salles (code, nom, statut, service_id, bloc_id)
select v.code, v.nom, 'libre', (select id from public.services order by nom limit 1),
       (select id from public.blocs where code = v.bloc)
  from (values
    ('Salle 01', 'Orthopédie',          'Bloc A'),
    ('Salle 02', 'Chirurgie viscérale', 'Bloc A')
  ) v(code, nom, bloc)
on conflict do nothing;

-- Les équipes, pour la relève (une remarque laissée à une équipe).
insert into public.equipes (nom) values
  ('Équipe A'), ('Équipe B')
on conflict do nothing;

-- Les actes. duree_estimee_min : la durée habituelle, en minutes.
insert into public.actes (code, libelle, specialite, duree_estimee_min) values
  ('VIS-CHO', 'Cholécystectomie laparoscopique', 'Viscérale',   60),
  ('ORT-PTH', 'Prothèse totale de hanche',       'Orthopédie', 120)
on conflict do nothing;

-- Les consommables comptés en salle. type : compresse, champ, prothese,
-- aiguille, lame ou autre. Les compresses, aiguilles et lames sont rapprochées
-- au comptage final. Stock, seuil et prix se saisissent ensuite dans Stocks.
insert into public.consommables (code, libelle, type, unite) values
  ('CMP-10',  'Compresse stérile 10x10', 'compresse', 'unité'),
  ('AIG-SUT', 'Aiguille serties de suture', 'aiguille', 'unité'),
  ('LAM-11',  'Lame de bistouri n° 11',  'lame',      'unité')
on conflict do nothing;

-- Les autoclaves de la stérilisation.
insert into public.autoclaves (code, modele, actif) values
  ('AUTO-01', 'Modèle à préciser', true)
on conflict do nothing;
