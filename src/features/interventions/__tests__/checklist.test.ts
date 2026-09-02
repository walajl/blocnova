import {
  EMPTY_CHECKLIST,
  formatPatientAge,
  reconcileChecklist,
  type ChecklistFlags,
} from '../types';

const withFlags = (over: Partial<ChecklistFlags>): ChecklistFlags => ({ ...EMPTY_CHECKLIST, ...over });

describe('reconcileChecklist', () => {
  it('toggles the flag that was pressed', () => {
    expect(reconcileChecklist(EMPTY_CHECKLIST, 'salle_prete').salle_prete).toBe(true);
    expect(reconcileChecklist(withFlags({ salle_prete: true }), 'salle_prete').salle_prete).toBe(false);
  });

  it('clears every reportable concern when "rien à signaler" is set', () => {
    // A record claiming nothing happened *and* that the surgeon was alerted is
    // unreadable afterwards, and an incident review cannot resolve it.
    const before = withFlags({ probleme: true, alerte_chirurgien: true, acte_annule: true });
    const after = reconcileChecklist(before, 'rien_a_signaler');

    expect(after.rien_a_signaler).toBe(true);
    expect(after.probleme).toBe(false);
    expect(after.alerte_chirurgien).toBe(false);
    expect(after.acte_annule).toBe(false);
  });

  it.each(['probleme', 'alerte_chirurgien', 'acte_annule'] as const)(
    'clears "rien à signaler" when %s is reported',
    (flag) => {
      const after = reconcileChecklist(withFlags({ rien_a_signaler: true }), flag);
      expect(after[flag]).toBe(true);
      expect(after.rien_a_signaler).toBe(false);
    },
  );

  it('leaves the readiness confirmations compatible with "rien à signaler"', () => {
    // Room ready and nothing to report is a perfectly ordinary combination;
    // only the escalating flags conflict.
    const after = reconcileChecklist(withFlags({ rien_a_signaler: true }), 'salle_prete');
    expect(after.salle_prete).toBe(true);
    expect(after.rien_a_signaler).toBe(true);
  });

  it('un-setting the last concern does not silently claim nothing happened', () => {
    // Clearing "problème" must not auto-set "rien à signaler": that would put
    // words in the operator's mouth about a case that had an issue.
    const after = reconcileChecklist(withFlags({ probleme: true }), 'probleme');
    expect(after.probleme).toBe(false);
    expect(after.rien_a_signaler).toBe(false);
  });

  it('does not mutate the input', () => {
    const before = withFlags({ probleme: true });
    reconcileChecklist(before, 'rien_a_signaler');
    expect(before.probleme).toBe(true);
  });
});

describe('formatPatientAge', () => {
  it('returns null when the birth date is unknown', () => {
    expect(formatPatientAge(null)).toBeNull();
  });

  it('does not count a birthday that has not happened yet this year', () => {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear() - 40, now.getMonth(), now.getDate() + 1);
    expect(formatPatientAge(tomorrow.toISOString())).toBe('39 ans');
  });

  it('counts a birthday that has already passed this year', () => {
    const now = new Date();
    const yesterday = new Date(now.getFullYear() - 40, now.getMonth(), now.getDate() - 1);
    expect(formatPatientAge(yesterday.toISOString())).toBe('40 ans');
  });
});
