/**
 * Domain types.
 *
 * Hand-written for now because `src/types/database.ts` is generated from a live
 * database, which needs Docker. These mirror the migrations and will be
 * narrowed to the generated row types once that is available.
 */

export const APP_ROLES = [
  'chef_service',
  'surveillant',
  'chirurgien',
  'instrumentiste',
  'panseur',
  'agent_sterilisation',
  // Carnet du 19/09 : consulte tout le programme opératoire, n'écrit rien.
  'resident',
  // 2.3 : comptes, rôles et réglages ; aucune donnée patient.
  'administrateur',
] as const;

export type AppRole = (typeof APP_ROLES)[number];

export interface Profile {
  id: string;
  matricule: string;
  nom: string;
  prenom: string;
  role: AppRole;
  service_id: string | null;
  actif: boolean;
}

/** The five roles involved in patient care. Excludes agent_sterilisation. */
export const CARE_TEAM_ROLES: readonly AppRole[] = [
  'chef_service',
  'surveillant',
  'chirurgien',
  'instrumentiste',
  'panseur',
  // Mirrors is_care_team(): the résident reads the programme and the cases.
  'resident',
];

export function isCareTeam(role: AppRole | null | undefined): boolean {
  return role != null && CARE_TEAM_ROLES.includes(role);
}

/**
 * Sign-in address for a staff matricule.
 *
 * GoTrue authenticates by email but staff know their matricule, so the address
 * is derived deterministically rather than looked up. A lookup would need an
 * endpoint readable before authentication, which is a staff directory anyone
 * could enumerate.
 */
export function matriculeToEmail(matricule: string): string {
  return `${matricule.trim().toLowerCase()}@blocnova.local`;
}
