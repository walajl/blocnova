import { APP_ROLES, type AppRole } from '@/types/domain';

import { landingRouteForRole, MAX_TABS, navItemsForRole, splitTabs } from '../routes';

/**
 * Navigation is presentation, not security — row level security is what
 * actually withholds data. These tests still matter: they keep the two layers
 * agreeing, so a role never sees a tab leading somewhere the database will
 * return nothing from, which reads to staff as a broken app.
 */
describe('navItemsForRole', () => {
  // The dashboard ('/') is not among them since 1.7: each role sees its own,
  // and the agent's shows trays and cycles only.
  const CLINICAL_ROUTES = ['/agenda', '/interventions', '/supervision'];

  it('gives every role at least one destination', () => {
    for (const role of APP_ROLES) {
      expect(navItemsForRole(role).length).toBeGreaterThan(0);
    }
  });

  it('offers an agent de stérilisation no clinical routes', () => {
    const hrefs = navItemsForRole('agent_sterilisation').map((item) => item.href);

    for (const clinical of CLINICAL_ROUTES) {
      expect(hrefs).not.toContain(clinical);
    }
    expect(hrefs).toContain('/sterilisation');
  });

  it('gives the care team access to interventions', () => {
    const careTeam: AppRole[] = [
      'chef_service',
      'surveillant',
      'chirurgien',
      'instrumentiste',
      'panseur',
    ];

    for (const role of careTeam) {
      const hrefs = navItemsForRole(role).map((item) => item.href);
      expect(hrefs).toContain('/interventions');
    }
  });

  it('reserves the supervision grid for management', () => {
    for (const role of APP_ROLES) {
      const hasSupervision = navItemsForRole(role).some((item) => item.href === '/supervision');
      expect(hasSupervision).toBe(role === 'chef_service' || role === 'surveillant');
    }
  });

  it('reserves Personnel administration for management', () => {
    for (const role of APP_ROLES) {
      const hasPersonnel = navItemsForRole(role).some((item) => item.href === '/personnel');
      expect(hasPersonnel).toBe(role === 'chef_service' || role === 'surveillant' || role === 'administrateur');
    }
  });

  it('always offers settings, so the server address stays reachable', () => {
    for (const role of APP_ROLES) {
      const hrefs = navItemsForRole(role).map((item) => item.href);
      expect(hrefs).toContain('/settings');
    }
  });

  it('returns nothing when there is no role', () => {
    expect(navItemsForRole(null)).toEqual([]);
  });

  it('never lists the same destination twice', () => {
    for (const role of APP_ROLES) {
      const hrefs = navItemsForRole(role).map((item) => item.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
    }
  });
});

describe('landingRouteForRole', () => {
  it('lands each role on its own first destination', () => {
    for (const role of APP_ROLES) {
      expect(landingRouteForRole(role)).toBe(navItemsForRole(role)[0]?.href);
    }
  });

  it('lands every role on its own dashboard (maquette du 24/11)', () => {
    // A surgeon's dashboard opens on today's list, as the agenda did.
    for (const role of APP_ROLES) expect(landingRouteForRole(role)).toBe('/');
  });


  it('falls back to settings with no role, so a broken session is recoverable', () => {
    expect(landingRouteForRole(null)).toBe('/settings');
  });
});

describe('splitTabs', () => {
  it.each([...APP_ROLES])('never gives %s more than five bottom tabs, and loses no destination', (role) => {
    const items = navItemsForRole(role);
    const { tabs, more } = splitTabs(items);
    expect(tabs.length + (more.length > 0 ? 1 : 0)).toBeLessThanOrEqual(MAX_TABS);
    expect([...tabs, ...more]).toEqual(items);
  });
});

describe('menus 2.4', () => {
  it('gives Formation to every role but the administrator (Fiche § 8)', () => {
    for (const role of APP_ROLES) {
      const hrefs = navItemsForRole(role).map((item) => item.href);
      if (role === 'administrateur') expect(hrefs).not.toContain('/formation');
      else expect(hrefs).toContain('/formation');
    }
  });

  it('points every menu entry at a screen that exists', () => {
    const fs = require('node:fs') as typeof import('node:fs');
    const path = require('node:path') as typeof import('node:path');
    const app = path.join(__dirname, '..', '..', '..', '..', 'app', '(app)');
    for (const role of APP_ROLES) {
      for (const { href } of navItemsForRole(role)) {
        if (href === '/') continue;
        const base = path.join(app, ...href.slice(1).split('/'));
        const existe = [`${base}.tsx`, path.join(base, 'index.tsx')].some((f) => fs.existsSync(f));
        expect({ role, href, existe }).toEqual({ role, href, existe: true });
      }
    }
  });
});

describe('titrePourChemin', () => {
  // The page title (WCAG 2.4.2): the longest menu entry the path falls under.
  const { titrePourChemin } = require('../routes') as typeof import('../routes');
  it('names a screen, its sub-pages, and the two pages outside the menus', () => {
    expect(titrePourChemin('/')).toBe('navDashboard');
    expect(titrePourChemin('/stocks')).toBe('navStocks');
    expect(titrePourChemin('/sterilisation/nouveau')).toBe(titrePourChemin('/sterilisation'));
    expect(titrePourChemin('/sterilisation/cycles')).not.toBe(titrePourChemin('/sterilisation'));
    expect(titrePourChemin('/sign-in')).toBe('authWelcome');
    expect(titrePourChemin('/nulle-part')).toBeNull();
  });
});
