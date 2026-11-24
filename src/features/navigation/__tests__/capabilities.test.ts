/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CAPACITES, type Capability } from '../capabilities';

/**
 * `scripts/verify/capacites.sql` compare le contrat aux gardes `has_role(...)`
 * de la base. Ce test compare le même contrat à `capabilities.ts` : les deux
 * moitiés ensemble ferment la boucle écran ↔ base.
 */
const FONCTION_VERS_CAPACITE: Record<string, Capability> = {
  planifier_intervention: 'planifier',
  scanner_boite_intervention: 'scanner',
  declarer_consommables: 'declarer',
  enregistrer_consommation: 'compter',
  enregistrer_comptage_final: 'compter',
  enregistrer_checklist: 'checklist',
  enregistrer_checklist_oms: 'oms',
  close_intervention: 'cloturer',
  valider_compte_rendu: 'signer',
  demarrer_cycle: 'steriliser',
  verifier_boite: 'steriliser',
  creer_boite: 'composer',
  cloturer_cycle: 'composer',
  prendre_poste: 'poste',
  declarer_salle_propre: 'nettoyer',
  enregistrer_temps_operatoire: 'temps',
  declarer_anomalie: 'anomalie',
  resoudre_anomalie: 'resoudre',
  enregistrer_empreinte: 'empreinte',
  oublier_empreintes: 'empreinte',
  journaliser_reconnaissance: 'empreinte',
  signaler_refus_cloture: 'cloturer',
  statistiques_pilote: 'statistiques',
  signer_compte_rendu_operatoire: 'signer',
  creer_patient: 'planifier',
  ajouter_document_patient: 'planifier',
  joindre_trace_cycle: 'composer',
  marquer_absence: 'absences',
  annuler_absence: 'absences',
  envoyer_message: 'message',
  compter_boite: 'compter',
  bloquer_boite: 'bloquer',
  remettre_en_service: 'remettre',
  signaler_non_conformite: 'signaler',
  assigner_anomalie: 'assigner',
  cloturer_cycle_attente_bi: 'liberer',
  lire_indicateur_biologique: 'liberer',
  valider_nettoyage: 'nettoyer',
  ranger_boite: 'ranger',
  entree_stock: 'stock',
  inventaire_stock: 'stock',
  seuil_stock: 'stock',
  creer_materiel: 'stock',
  controler_materiel: 'controler',
  remettre_materiel_en_service: 'remettre',
  enregistrer_implant: 'tracer',
  enregistrer_prelevement: 'tracer',
  planifier_garde: 'gardes',
  annuler_garde: 'gardes',
  reserver_boite: 'reserver',
  annuler_reservation: 'reserver',
  remplacer_boite: 'reserver',
  modifier_composition: 'composer',
  prendre_boite: 'retraiter',
  declarer_retard: 'retard',
  joindre_photo_anomalie: 'signaler',
  anonymiser_patients: 'anonymiser',
};

describe('capabilities.ts suit le contrat de capacites.sql', () => {
  const sql = readFileSync(join(__dirname, '../../../../scripts/verify/capacites.sql'), 'utf8');
  const contrat = [...sql.matchAll(/'([a-z_]+)',\s+'([a-z_,]+)'/g)].map((m) => [m[1], m[2]]);

  it('lit toutes les fonctions du contrat', () => {
    expect(contrat.map(([f]) => f).sort()).toEqual(Object.keys(FONCTION_VERS_CAPACITE).sort());
  });

  it.each(contrat)('%s', (fonction, roles) => {
    const capacite = FONCTION_VERS_CAPACITE[fonction];
    expect([...CAPACITES[capacite]].sort().join(',')).toBe(roles);
  });
});
