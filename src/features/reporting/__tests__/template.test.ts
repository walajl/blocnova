import { esc, fmtDate, fmtDateTime } from '../format';
import { renderCompteRendu } from '../template';
import type { CompteRenduData } from '../types';

const base: CompteRenduData = {
  intervention: {
    id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    date: '2026-03-09T08:00:00Z',
    debut: '2026-03-09T08:05:00Z',
    fin: '2026-03-09T10:20:00Z',
    duree_min: 135,
    statut: 'terminee',
    urgence: false,
    score_asa: 3,
    position: 'Décubitus dorsal',
  },
  patient: {
    mrn: '700123-A',
    nom: 'Trabelsi',
    prenom: 'Leila',
    date_naissance: '1968-04-02T00:00:00Z',
    allergies: ['Pénicilline'],
  },
  acte: { code: 'ORT-PTH', libelle: 'Prothèse totale de hanche', specialite: 'Orthopédie' },
  salle: 'Salle 1',
  equipe: { chirurgien: 'Gharbi Karim', instrumentiste: 'Jelassi Sonia', panseur: 'Mansouri Ahmed', anesthesiste: null },
  plateaux: [{ code: 'TRAY-1101-ORT', libelle: 'Plateau orthopédie', sterilise_le: '2026-03-08T06:00:00Z', lot: 'LOT-2026-0007', scanne_le: '2026-03-09T08:02:00Z' }],
  consommables: [{ libelle: 'Compresse stérile 10x10', initial: 20, restant: 6, utilise: 14 }],
  checklists: [],
  alertes: [],
};

const render = (d: CompteRenduData = base) =>
  renderCompteRendu(d, 'Dr Karim Gharbi', '2026-03-09T11:00:00Z');

describe('renderCompteRendu', () => {
  it('produces identical output for identical input', () => {
    // An operative report is a legal document. Regenerating it years later
    // must yield the same text, so it can be diffed against an archived copy.
    expect(render()).toBe(render());
  });

  it('does not depend on the current time', () => {
    const first = render();
    jest.useFakeTimers().setSystemTime(new Date('2031-01-01T00:00:00Z'));
    const later = render();
    jest.useRealTimers();
    expect(later).toBe(first);
  });

  it('carries the patient identity and the signature', () => {
    const html = render();
    expect(html).toContain('TRABELSI');
    expect(html).toContain('700123-A');
    expect(html).toContain('Dr Karim Gharbi');
  });

  it('shows allergies prominently rather than in the body text', () => {
    expect(render()).toContain('class="allergy"');
    const none = render({ ...base, patient: { ...base.patient, allergies: [] } });
    expect(none).toContain('Aucune connue');
    expect(none).not.toContain('class="allergy"');
  });

  it('carries the tray traceability into the document', () => {
    // The chain that makes a later recall answerable has to survive into the
    // record, not only live in the database.
    const html = render();
    expect(html).toContain('TRAY-1101-ORT');
    expect(html).toContain('LOT-2026-0007');
  });

  it('reports the reconciled counts', () => {
    const html = render();
    expect(html).toMatch(/Compresse stérile 10x10[\s\S]*?20[\s\S]*?6[\s\S]*?14/);
  });

  it('states that nothing was recorded rather than staying silent', () => {
    // Silence is ambiguous in a clinical record: it could mean nothing
    // happened, or that nobody wrote it down.
    expect(render()).toContain('Aucun incident consigné');
  });

  it('lists incidents explicitly when they occurred', () => {
    const html = render({
      ...base,
      checklists: [{ phase: 'avant_intervention', salle_prete: true, instrumentiste_prete: true, probleme: true, alerte_chirurgien: true, acte_annule: false, rien_a_signaler: false, commentaire: 'Saignement inattendu' }],
      alertes: [{ severite: 'critique', message: 'Chirurgien demandé', le: '2026-03-09T09:15:00Z' }],
    });
    expect(html).toContain('Problème signalé');
    expect(html).toContain('Alerte chirurgien');
    expect(html).toContain('Saignement inattendu');
    expect(html).toContain('Chirurgien demandé');
    expect(html).not.toContain('Aucun incident consigné');
  });

  it('renders missing values as a dash, never as null or undefined', () => {
    const sparse = render({
      ...base,
      salle: null,
      intervention: { ...base.intervention, debut: null, fin: null, duree_min: null, position: null, score_asa: null },
      equipe: { chirurgien: null, instrumentiste: null, panseur: null, anesthesiste: null },
      plateaux: [],
      consommables: [],
    });
    expect(sparse).not.toMatch(/null|undefined|NaN/);
    expect(sparse).toContain('Aucun plateau enregistré');
  });

  it('escapes free text so a name cannot inject markup', () => {
    // Patient and comment fields are typed by staff and end up in a rendered
    // document; unescaped they would corrupt or forge the report.
    const html = render({
      ...base,
      patient: { ...base.patient, nom: '<script>alert(1)</script>', prenom: 'A & B' },
    });
    expect(html).not.toContain('<script>');
    // Surnames are uppercased before escaping, so the escaped form is
    // &lt;SCRIPT&gt;. What matters is that no live tag survives.
    expect(html.toLowerCase()).toContain('&lt;script&gt;');
    expect(html).toContain('A &amp; B');
    expect(html).not.toMatch(/<script|onerror=|javascript:/i);
  });
});

describe('formatters', () => {
  it('writes dates as dd/mm/yyyy regardless of machine locale', () => {
    // 03/09 and 09/03 are different days; a locale default must not decide
    // which one a legal record means.
    expect(fmtDate('2026-03-09T08:00:00Z')).toMatch(/^\d{2}\/\d{2}\/2026$/);
    expect(fmtDate('2026-03-09T12:00:00Z').startsWith('09/03')).toBe(true);
  });

  it('writes the Tunis wall clock, whatever zone the machine is set to', () => {
    const tz = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      // 23:30 on the 8th in New York is 04:30 on the 9th in Tunis.
      expect(fmtDateTime('2026-09-09T03:30:00Z')).toBe('09/09/2026 04:30');
    } finally {
      process.env.TZ = tz;
    }
  });

  it('returns a dash for absent or unparseable dates', () => {
    expect(fmtDate(null)).toBe('—');
    expect(fmtDate('not-a-date')).toBe('—');
    expect(fmtDateTime(undefined)).toBe('—');
  });

  it('escapes the characters that would break the document', () => {
    expect(esc('<b>&"')).toBe('&lt;b&gt;&amp;&quot;');
    expect(esc(null)).toBe('');
  });
});
