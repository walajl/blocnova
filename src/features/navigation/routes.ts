import type { MaterialIcons } from '@expo/vector-icons';

import type { TranslationKey } from '@/i18n';
import type { AppRole } from '@/types/domain';

export interface NavItem {
  /** Route path under the (app) group. */
  href: string;
  labelKey: TranslationKey;
  icon: keyof typeof MaterialIcons.glyphMap;
}

const DASHBOARD: NavItem = { href: '/', labelKey: 'navDashboard', icon: 'dashboard' };
const AGENDA: NavItem = { href: '/agenda', labelKey: 'navAgenda', icon: 'event-note' };
const INTERVENTIONS: NavItem = { href: '/interventions', labelKey: 'navInterventions', icon: 'medical-services' };
const STERILISATION: NavItem = { href: '/sterilisation', labelKey: 'navSterilisation', icon: 'sanitizer' };
const SUPERVISION: NavItem = { href: '/supervision', labelKey: 'navSupervision', icon: 'grid-view' };
// Composer le programme est le premier geste du circuit, et il n'existait pas.
const PROGRAMME: NavItem = { href: '/programme', labelKey: 'navProgramme', icon: 'edit-calendar' };
const TRACABILITE: NavItem = { href: '/tracabilite', labelKey: 'recallTitle', icon: 'fact-check' };
const ALERTES: NavItem = { href: '/alertes', labelKey: 'navAlertes', icon: 'notifications' };
const SETTINGS: NavItem = { href: '/settings', labelKey: 'navSettings', icon: 'settings' };
const PERSONNEL: NavItem = { href: '/personnel', labelKey: 'navPersonnel', icon: 'manage-accounts' };
// Carnet, point 12 : retrouver un patient, un acte, une boîte, un instrument,
// une salle, un collègue ou une équipe, depuis n'importe quel rôle.
const RECHERCHE: NavItem = { href: '/recherche', labelKey: 'navRecherche', icon: 'search' };
// Les chiffres d'un pilote en conditions réelles, agrégés et sans patient.
// Scanner une boîte ouvre sa fiche, depuis n'importe quel rôle.
const SCANNER: NavItem = { href: '/scanner', labelKey: 'navScanner', icon: 'qr-code-scanner' };
const STATISTIQUES: NavItem = { href: '/statistiques', labelKey: 'navPilote', icon: 'insights' };

/**
 * What each role sees.
 *
 * This is presentation only. It decides what is worth drawing, never what a
 * user may reach: row level security already returns nothing for data outside
 * a role's remit, so an agent de stérilisation who typed /interventions
 * directly would get an empty screen rather than a leak. Keeping the two
 * concerns separate is deliberate — a navigation bug must not become a
 * confidentiality bug.
 */
const NAV_BY_ROLE: Record<AppRole, NavItem[]> = {
  chef_service: [DASHBOARD, PROGRAMME, SUPERVISION, INTERVENTIONS, STERILISATION, SCANNER, TRACABILITE, STATISTIQUES, ALERTES, RECHERCHE, PERSONNEL, SETTINGS],
  surveillant: [DASHBOARD, PROGRAMME, SUPERVISION, INTERVENTIONS, STERILISATION, SCANNER, TRACABILITE, STATISTIQUES, ALERTES, RECHERCHE, PERSONNEL, SETTINGS],
  chirurgien: [AGENDA, INTERVENTIONS, SCANNER, ALERTES, RECHERCHE, SETTINGS],
  instrumentiste: [INTERVENTIONS, SCANNER, STERILISATION, ALERTES, RECHERCHE, SETTINGS],
  panseur: [INTERVENTIONS, SCANNER, ALERTES, RECHERCHE, SETTINGS],
  // Deliberately no clinical routes: this role has no business in the
  // operative record, and the database enforces the same boundary.
  agent_sterilisation: [STERILISATION, SCANNER, ALERTES, RECHERCHE, SETTINGS],
  // Carnet du 19/09 : le résident consulte tout le programme (le tableau de
  // bord le lui montre dans l'ordre acte, heure, salle, chirurgien,
  // instrumentiste) et les dossiers. Il n'a aucun écran d'action.
  resident: [DASHBOARD, INTERVENTIONS, SCANNER, ALERTES, RECHERCHE, SETTINGS],
};

/**
 * Bottom tabs hold four items at most. French labels are long ("Interventions",
 * "Stérilisation") and a fifth tab left each one about 70px: every label came
 * out truncated. Roles with more destinations get three tabs and a "Plus" tab
 * that lists the rest. The PC sidebar always shows everything.
 */
export const MAX_TABS = 4;
export const MORE: NavItem = { href: '/menu', labelKey: 'navMore', icon: 'more-horiz' };

export function splitTabs(items: NavItem[]): { tabs: NavItem[]; more: NavItem[] } {
  if (items.length <= MAX_TABS) return { tabs: items, more: [] };
  return { tabs: items.slice(0, MAX_TABS - 1), more: items.slice(MAX_TABS - 1) };
}

export function navItemsForRole(role: AppRole | null): NavItem[] {
  return role ? NAV_BY_ROLE[role] : [];
}

/** Where a role lands after signing in. */
export function landingRouteForRole(role: AppRole | null): string {
  return navItemsForRole(role)[0]?.href ?? '/settings';
}
