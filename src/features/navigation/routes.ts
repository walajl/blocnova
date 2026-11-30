import type { MaterialCommunityIcons } from '@expo/vector-icons';

import type { TranslationKey } from '@/i18n';
import type { AppRole } from '@/types/domain';

export type NavIcon = keyof typeof MaterialCommunityIcons.glyphMap;

export interface NavItem {
  /** Route path under the (app) group. */
  href: string;
  labelKey: TranslationKey;
  /** Outline icons, as in the maquette du 24/11. */
  icon: NavIcon;
  /**
   * In the top bar on a PC (the search field, the scan button), so the rail
   * keeps the maquette's list; on a phone it goes with the others in the tabs.
   */
  barre?: true;
}

const DASHBOARD: NavItem = { href: '/', labelKey: 'navDashboard', icon: 'view-dashboard-outline' };
// Le programme lu par ceux qui opèrent : l'agenda des interventions.
const PROGRAMME_LU: NavItem = { href: '/agenda', labelKey: 'navProgrammeOperatoire', icon: 'calendar-month-outline' };
// Composer le programme est le premier geste du circuit, et il n'existait pas.
const PROGRAMME: NavItem = { href: '/programme', labelKey: 'navProgrammeOperatoire', icon: 'calendar-month-outline' };
const MES_INTERVENTIONS: NavItem = { href: '/interventions', labelKey: 'navMesInterventions', icon: 'asterisk' };
const INTERVENTIONS: NavItem = { href: '/interventions', labelKey: 'navInterventions', icon: 'asterisk' };
// Toutes les boîtes, leur statut et leur fiche, pour chaque rôle.
const BOITES_OPERATOIRES: NavItem = { href: '/boites', labelKey: 'navBoitesOperatoires', icon: 'cube-outline' };
const CYCLES: NavItem = { href: '/sterilisation/cycles', labelKey: 'navCycles', icon: 'autorenew' };
const BOITES_STERILISATION: NavItem = { href: '/sterilisation', labelKey: 'navBoites', icon: 'cube-outline' };
const STERILISATION: NavItem = { href: '/sterilisation', labelKey: 'navSterilisation', icon: 'spray-bottle' };
const SUPERVISION: NavItem = { href: '/supervision', labelKey: 'navSupervision', icon: 'view-grid-outline' };
const TRACABILITE: NavItem = { href: '/tracabilite', labelKey: 'navTracabilite', icon: 'shield-check-outline' };
const ALERTES: NavItem = { href: '/alertes', labelKey: 'navAlertes', icon: 'bell-outline' };
// Suivies jusqu'à leur clôture (priorité 1, 1.8).
const NON_CONFORMITES: NavItem = { href: '/non-conformites', labelKey: 'navNonConformites', icon: 'alert-octagon-outline' };
// La relève : ce que l'équipe suivante doit savoir, sur un écran (1.9).
const RELEVE: NavItem = { href: '/releve', labelKey: 'navReleve', icon: 'account-switch-outline' };
// Qui a fait quoi et quand : lecture réservée au chef de service par la base.
const JOURNAL: NavItem = { href: '/journal', labelKey: 'navJournal', icon: 'history' };
// 2.0 : stock des consommables, matériel suivi (endoscopes, équipements), gardes.
const STOCKS: NavItem = { href: '/stocks', labelKey: 'navStocks', icon: 'package-variant-closed' };
const MATERIEL: NavItem = { href: '/materiel', labelKey: 'navMateriel', icon: 'stethoscope' };
const GARDES: NavItem = { href: '/gardes', labelKey: 'navGardes', icon: 'calendar-account-outline' };
// Fiche § 8 : apprendre les instruments et les gestes, sans rien enregistrer.
const FORMATION: NavItem = { href: '/formation', labelKey: 'navFormation', icon: 'school-outline' };
const MESSAGES: NavItem = { href: '/messages', labelKey: 'navMessages', icon: 'message-text-outline' };
const RAPPORTS: NavItem = { href: '/rapports', labelKey: 'navRapports', icon: 'file-document-outline' };
const SETTINGS: NavItem = { href: '/settings', labelKey: 'navSettings', icon: 'cog-outline' };
// The server's health (backups, size), for a hospital that runs it untouched.
const SYSTEME: NavItem = { href: '/systeme', labelKey: 'navSysteme', icon: 'server' };
const PERSONNEL: NavItem = { href: '/personnel', labelKey: 'navPersonnel', icon: 'account-group-outline' };
// Les chiffres d'un pilote en conditions réelles, agrégés et sans patient.
const STATISTIQUES: NavItem = { href: '/statistiques', labelKey: 'navPilote', icon: 'chart-box-outline' };
// Carnet, point 12 : retrouver un patient, un acte, une boîte, un instrument,
// une salle, un collègue ou une équipe, depuis n'importe quel rôle.
const RECHERCHE: NavItem = { href: '/recherche', labelKey: 'navRecherche', icon: 'magnify', barre: true };
// Scanner une boîte ouvre sa fiche, depuis n'importe quel rôle.
const SCANNER: NavItem = { href: '/scanner', labelKey: 'navScanner', icon: 'qrcode-scan', barre: true };

/**
 * What each role sees, in the maquette's order: the dashboard first, settings
 * last, the search field and the scanner in the top bar.
 *
 * This is presentation only. It decides what is worth drawing, never what a
 * user may reach: row level security already returns nothing for data outside
 * a role's remit, so an agent de stérilisation who typed /interventions
 * directly would get an empty screen rather than a leak. Keeping the two
 * concerns separate is deliberate — a navigation bug must not become a
 * confidentiality bug.
 */
const NAV_BY_ROLE: Record<AppRole, NavItem[]> = {
  chef_service: [DASHBOARD, PROGRAMME, SUPERVISION, INTERVENTIONS, BOITES_OPERATOIRES, STERILISATION, TRACABILITE, STATISTIQUES, STOCKS, MATERIEL, ALERTES, NON_CONFORMITES, RELEVE, GARDES, MESSAGES, PERSONNEL, JOURNAL, SYSTEME, SCANNER, RECHERCHE, FORMATION, SETTINGS],
  surveillant: [DASHBOARD, PROGRAMME, SUPERVISION, INTERVENTIONS, BOITES_OPERATOIRES, STERILISATION, TRACABILITE, STATISTIQUES, STOCKS, MATERIEL, ALERTES, NON_CONFORMITES, RELEVE, GARDES, MESSAGES, PERSONNEL, SYSTEME, SCANNER, RECHERCHE, FORMATION, SETTINGS],
  chirurgien: [DASHBOARD, PROGRAMME_LU, MES_INTERVENTIONS, BOITES_OPERATOIRES, TRACABILITE, ALERTES, NON_CONFORMITES, GARDES, MESSAGES, SCANNER, RECHERCHE, FORMATION, SETTINGS],
  instrumentiste: [DASHBOARD, MES_INTERVENTIONS, SCANNER, BOITES_OPERATOIRES, MATERIEL, TRACABILITE, ALERTES, NON_CONFORMITES, RELEVE, GARDES, MESSAGES, RECHERCHE, FORMATION, SETTINGS],
  panseur: [DASHBOARD, MES_INTERVENTIONS, SCANNER, BOITES_OPERATOIRES, MATERIEL, ALERTES, NON_CONFORMITES, RELEVE, GARDES, MESSAGES, RECHERCHE, FORMATION, SETTINGS],
  // Deliberately no clinical routes: this role has no business in the
  // operative record, and the database enforces the same boundary. Its
  // dashboard shows trays and cycles only.
  agent_sterilisation: [DASHBOARD, CYCLES, SCANNER, BOITES_STERILISATION, MATERIEL, TRACABILITE, ALERTES, NON_CONFORMITES, RELEVE, GARDES, MESSAGES, RAPPORTS, RECHERCHE, FORMATION, SETTINGS],
  // Carnet du 19/09 : le résident consulte tout le programme (le tableau de
  // bord le lui montre dans l'ordre acte, heure, salle, chirurgien,
  // instrumentiste) et les dossiers. Il n'a aucun écran d'action.
  resident: [DASHBOARD, INTERVENTIONS, ALERTES, GARDES, SCANNER, RECHERCHE, FORMATION, SETTINGS],
  // 2.3 : les comptes, le journal sans les tables patient, les réglages. Aucun écran clinique.
  administrateur: [DASHBOARD, PERSONNEL, JOURNAL, SYSTEME, SETTINGS],
};

/**
 * Bottom tabs hold four items at most. French labels are long ("Interventions",
 * "Stérilisation") and a fifth tab left each one about 70px: every label came
 * out truncated. Roles with more destinations get three tabs and a "Plus" tab
 * that lists the rest. The PC sidebar always shows everything.
 */
export const MAX_TABS = 4;
export const MORE: NavItem = { href: '/menu', labelKey: 'navMore', icon: 'dots-horizontal' };

export function splitTabs(items: NavItem[]): { tabs: NavItem[]; more: NavItem[] } {
  if (items.length <= MAX_TABS) return { tabs: items, more: [] };
  return { tabs: items.slice(0, MAX_TABS - 1), more: items.slice(MAX_TABS - 1) };
}

export function navItemsForRole(role: AppRole | null): NavItem[] {
  return role ? NAV_BY_ROLE[role] : [];
}

/**
 * The translation key naming the screen at `path`, for the page title (WCAG 2.4.2): the
 * longest menu entry the path falls under, so /interventions/123 is titled « Interventions ».
 */
export function titrePourChemin(path: string): TranslationKey | null {
  if (path === '/sign-in') return 'authWelcome';
  if (path === '/server-setup') return 'settingsServerAddress';
  let meilleur: NavItem | null = null;
  for (const item of Object.values(NAV_BY_ROLE).flat()) {
    const dedans = item.href === '/' ? path === '/' : path === item.href || path.startsWith(`${item.href}/`);
    if (dedans && (!meilleur || item.href.length > meilleur.href.length)) meilleur = item;
  }
  return meilleur?.labelKey ?? null;
}

/** Where a role lands after signing in: its dashboard, whose content is its own. */
export function landingRouteForRole(role: AppRole | null): string {
  return navItemsForRole(role)[0]?.href ?? '/settings';
}

/** The translation key naming a role, for the rail's « Espace … » and the avatar. */
export const ROLE_LABEL: Record<AppRole, TranslationKey> = {
  chef_service: 'roleChefService',
  surveillant: 'roleSurveillant',
  chirurgien: 'roleChirurgien',
  instrumentiste: 'roleInstrumentiste',
  panseur: 'rolePanseur',
  agent_sterilisation: 'roleAgentSterilisation',
  resident: 'roleResident',
  administrateur: 'roleAdministrateur',
};
