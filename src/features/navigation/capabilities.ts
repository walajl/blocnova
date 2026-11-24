import type { AppRole } from '@/types/domain';

/**
 * Qui fait quoi, côté écran.
 *
 * Ce fichier ne protège rien : la base refuse déjà chaque geste au mauvais rôle,
 * et c'est elle qui fait autorité. Il sert à ne pas PROPOSER un geste que la
 * base refusera — ce qui est une question de métier, pas de sécurité.
 *
 * L'écran d'intervention n'avait aucune notion de rôle. Il montrait donc au
 * chirurgien le scan des plateaux, la déclaration des consommables, le compteur
 * per-opératoire et « patient prêt » : quatre gestes qui appartiennent à
 * l'instrumentiste et au panseur. Le chirurgien qui en touchait un recevait
 * « Rôle non autorisé à … » — un refus exact, au plus mauvais moment, pour une
 * action qu'on n'aurait jamais dû lui montrer.
 *
 * Les listes ci-dessous recopient exactement les `has_role(...)` des fonctions
 * correspondantes. `scripts/verify/capacites.sql` compare les deux et échoue si
 * elles divergent : une copie qui dérive en silence serait pire que pas de copie
 * du tout.
 */
export type Capability =
  | 'planifier'        // planifier_intervention, creer_patient, ajouter_document_patient
  | 'scanner'          // scanner_boite
  | 'declarer'         // declarer_consommables
  | 'compter'          // enregistrer_consommation, enregistrer_comptage_final
  | 'checklist'        // enregistrer_checklist
  | 'cloturer'         // close_intervention
  | 'signer'           // valider_compte_rendu, signer_compte_rendu_operatoire
  | 'steriliser'       // demarrer_cycle, verifier_boite
  | 'composer'         // creer_boite, cloturer_cycle, joindre_trace_cycle
  | 'oms'              // enregistrer_checklist_oms
  | 'remarquer'        // envoyer_remarque
  | 'poste'            // prendre_poste
  | 'nettoyer'         // declarer_salle_propre
  | 'temps'            // enregistrer_temps_operatoire
  | 'anomalie'         // declarer_anomalie
  | 'resoudre'         // resoudre_anomalie
  | 'empreinte'        // enregistrer_empreinte, oublier_empreintes, journaliser_reconnaissance
  | 'statistiques'     // statistiques_pilote
  | 'absences'         // marquer_absence, annuler_absence
  | 'message'          // envoyer_message
  | 'retourner'        // etape_retraitement('retour')
  | 'retraiter'        // etape_retraitement, les autres étapes
  | 'bloquer'          // bloquer_boite
  | 'remettre'         // remettre_en_service
  | 'signaler'         // signaler_non_conformite
  | 'assigner'         // assigner_anomalie (et cloturer_anomalie, avec la personne chargée)
  | 'liberer'          // cloturer_cycle_attente_bi, lire_indicateur_biologique
  | 'ranger'           // ranger_boite
  | 'stock'            // entree_stock, inventaire_stock, seuil_stock, creer_materiel
  | 'controler'        // controler_materiel
  | 'tracer'           // enregistrer_implant, enregistrer_prelevement
  | 'gardes'           // planifier_garde, annuler_garde
  | 'reserver'         // reserver_boite, annuler_reservation, remplacer_boite
  | 'retard'           // declarer_retard
  | 'anonymiser';      // anonymiser_patients

const PAR_CAPACITE: Record<Capability, readonly AppRole[]> = {
  planifier:  ['chef_service', 'surveillant'],
  // Carnet du 19/09 : le panseur peut tenir le poste d'instrumentiste pour un
  // acte, il scanne donc aussi. Le chef de service ne manipule plus de plateau.
  scanner:    ['instrumentiste', 'panseur', 'surveillant'],
  // Le chef de service ne compte pas les compresses : il n'est plus ici.
  declarer:   ['panseur', 'instrumentiste', 'surveillant'],
  compter:    ['panseur', 'instrumentiste', 'surveillant'],
  // Checklist d'incidents (problème, alerte chirurgien, acte annulé).
  checklist:  ['panseur', 'instrumentiste', 'surveillant'],
  // Checklist OMS : le panseur et l'instrumentiste, eux seuls.
  oms:        ['panseur', 'instrumentiste'],
  // « Si le compte des compresses est bon → fermeture » : ceux qui comptent.
  cloturer:   ['panseur', 'instrumentiste', 'surveillant'],
  // Le chirurgien signe son acte — la base vérifie en plus que c'est le sien.
  signer:     ['chirurgien'],
  // Le chef de service consulte l'état des boîtes, il ne stérilise pas.
  steriliser: ['agent_sterilisation', 'instrumentiste', 'surveillant'],
  composer:   ['agent_sterilisation', 'surveillant'],
  // Remarques et passation : toute l'équipe soignante.
  remarquer:  ['chirurgien', 'instrumentiste', 'panseur', 'surveillant', 'chef_service', 'resident'],
  // Choisir son poste avant l'acte.
  poste:      ['instrumentiste', 'panseur'],
  // Ceux qui sont en salle déclarent qu'elle est propre après l'acte.
  nettoyer:   ['panseur', 'instrumentiste', 'surveillant'],
  // Carnet, point 13 : le temps d'opération est mis par l'instrumentiste et le
  // chirurgien (la base vérifie en plus que c'est l'acte de ce chirurgien).
  temps:      ['chirurgien', 'instrumentiste'],
  // Point 10 : le panseur et l'instrumentiste déclarent et gèrent l'anomalie.
  anomalie:   ['panseur', 'instrumentiste'],
  resoudre:   ['panseur', 'instrumentiste', 'surveillant'],
  // Point 5 : ceux qui composent les boîtes apprennent les instruments à l'IA
  // et confirment ce qu'elle propose.
  empreinte:  ['agent_sterilisation', 'surveillant'],
  // Les chiffres d'un pilote : ceux qui en rendent compte.
  statistiques: ['chef_service', 'surveillant'],
  // Carnet du 15/10 : la surveillante tient les absences du personnel.
  absences: ['surveillant'],
  // Tout le monde écrit, sauf le résident qui n'écrit nulle part.
  message: ['chef_service', 'surveillant', 'chirurgien', 'instrumentiste', 'panseur', 'agent_sterilisation'],
  retourner: ['agent_sterilisation', 'instrumentiste', 'panseur', 'surveillant'],
  retraiter: ['agent_sterilisation', 'surveillant'],
  bloquer: ['agent_sterilisation', 'instrumentiste', 'panseur', 'surveillant', 'chef_service'],
  remettre: ['agent_sterilisation', 'surveillant', 'chef_service'],
  signaler: ['chef_service', 'surveillant', 'chirurgien', 'instrumentiste', 'panseur', 'agent_sterilisation'],
  assigner: ['chef_service', 'surveillant'],
  liberer: ['agent_sterilisation', 'surveillant'],
  ranger: ['agent_sterilisation', 'instrumentiste', 'panseur', 'surveillant'],
  // 2.0 : la surveillante et le chef tiennent le stock et le parc de matériel.
  stock: ['chef_service', 'surveillant'],
  controler: ['instrumentiste', 'panseur', 'agent_sterilisation', 'surveillant'],
  tracer: ['chirurgien', 'instrumentiste', 'panseur', 'surveillant'],
  gardes: ['surveillant'],
  retard: ['chef_service', 'surveillant', 'chirurgien', 'instrumentiste', 'panseur'],
  // La durée de conservation des dossiers se décide au niveau du service.
  anonymiser: ['chef_service'],
  reserver: ['chef_service', 'surveillant', 'instrumentiste', 'panseur'],
};

/** Ce rôle peut-il faire ce geste ? Sans rôle résolu, non — jamais « peut-être ». */
export function peut(role: AppRole | null, capacite: Capability): boolean {
  if (!role) return false;
  return PAR_CAPACITE[capacite].includes(role);
}

/** Exposé pour la suite de vérification, qui le confronte aux gardes SQL. */
export const CAPACITES = PAR_CAPACITE;
