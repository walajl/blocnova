import { derniereHeureTunis, heureTunis, jourTunis, partiesTunis } from '../tunis';

// Instants are written with their offset: the results must not depend on the zone
// of the machine running the tests.
describe('heures de Tunis', () => {
  it("donne le jour de Tunis, même quand il est encore la veille en UTC", () => {
    expect(jourTunis(new Date('2026-09-08T23:30:00Z'))).toBe('2026-09-09');
  });

  it('place une heure saisie sur le jour de Tunis', () => {
    expect(heureTunis('2026-09-09', 8, 5).toISOString()).toBe('2026-09-09T07:05:00.000Z');
  });

  it("lit l'heure murale de Tunis", () => {
    expect(partiesTunis(new Date('2026-09-09T03:30:00Z'))).toEqual({ a: '2026', mo: '09', j: '09', h: '04', mi: '30' });
  });

  it('« 23:40 » tapé à 00:20 est la veille, pas un instant futur', () => {
    const maintenant = new Date('2026-09-09T00:20:00+01:00');
    expect(derniereHeureTunis(23, 40, maintenant).toISOString()).toBe(new Date('2026-09-08T23:40:00+01:00').toISOString());
  });

  it("une heure déjà passée aujourd'hui reste aujourd'hui", () => {
    const maintenant = new Date('2026-09-09T10:00:00+01:00');
    expect(derniereHeureTunis(8, 30, maintenant).toISOString()).toBe(new Date('2026-09-09T08:30:00+01:00').toISOString());
  });

  it("quelques minutes d'avance d'une horloge ne font pas un lendemain", () => {
    const maintenant = new Date('2026-09-09T10:00:00+01:00');
    expect(derniereHeureTunis(10, 5, maintenant).toISOString()).toBe(new Date('2026-09-09T10:05:00+01:00').toISOString());
  });
});
