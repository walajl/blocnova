import { APP_ROLES, CARE_TEAM_ROLES, isCareTeam, matriculeToEmail } from '../domain';

describe('roles', () => {
  it('defines the six profiles from the manuel d\'utilisation', () => {
    // The six from the manual, the résident the client's notebook added, and the
    // administrateur of the Fiche (2.3).
    expect(APP_ROLES).toHaveLength(8);
    expect([...APP_ROLES].sort()).toEqual([
      'administrateur',
      'agent_sterilisation',
      'chef_service',
      'chirurgien',
      'instrumentiste',
      'panseur',
      'resident',
      'surveillant',
    ]);
  });

  it('excludes the sterilisation agent from the care team', () => {
    // This mirrors the RLS policy exactly. If the two ever disagree, the UI
    // would offer a screen the database returns nothing for.
    expect(isCareTeam('agent_sterilisation')).toBe(false);
    expect(CARE_TEAM_ROLES).not.toContain('agent_sterilisation');
    expect(CARE_TEAM_ROLES).toHaveLength(6);
  });

  it('includes every clinical role in the care team, never the agent or the administrator', () => {
    for (const role of APP_ROLES) {
      expect(isCareTeam(role)).toBe(role !== 'agent_sterilisation' && role !== 'administrateur');
    }
  });

  it('treats an absent role as outside the care team', () => {
    // auth_role() returns NULL for a malformed token; the client must fail the
    // same way rather than defaulting to access.
    expect(isCareTeam(null)).toBe(false);
    expect(isCareTeam(undefined)).toBe(false);
  });
});

describe('matriculeToEmail', () => {
  it('derives the sign-in address from the matricule', () => {
    expect(matriculeToEmail('BN-10001')).toBe('bn-10001@blocnova.local');
  });

  it('normalises case and stray whitespace', () => {
    // Staff type this on a phone keyboard, often with autocapitalisation and a
    // trailing space from autocomplete.
    expect(matriculeToEmail('  bn-10001  ')).toBe('bn-10001@blocnova.local');
    expect(matriculeToEmail('Bn-10001')).toBe('bn-10001@blocnova.local');
  });

  it('matches the addresses created by the database seed', () => {
    // seed.sql builds these as lower(matricule) || '@blocnova.local'; if the
    // two ever diverge, every seeded account becomes unreachable.
    for (const n of [1, 6, 12]) {
      const matricule = `BN-100${String(n).padStart(2, '0')}`;
      expect(matriculeToEmail(matricule)).toBe(`${matricule.toLowerCase()}@blocnova.local`);
    }
  });
});
