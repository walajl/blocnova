/**
 * Les bornes de la journée de bloc.
 *
 * Ce fichier existe parce que la règle a été retournée dans les deux sens :
 * d'abord `toISOString()` envoyé au service Spring, qui recevait la date UTC —
 * donc la veille passé minuit à Tunis ; puis, en corrigeant, une chaîne
 * « 2026-09-09 » comparée à une colonne `timestamptz`, que PostgreSQL convertit
 * dans le fuseau de la base (UTC, vérifié) et non dans celui du bloc.
 *
 * Les deux formes sont donc nécessaires et ne sont pas interchangeables. Les
 * tests fixent le fuseau à Africa/Tunis, à l'est de Greenwich, où la confusion
 * se voit.
 */
import { bornesDuJour } from '../services/interventions';

describe('bornesDuJour', () => {
  const TZ = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'Africa/Tunis';
  });
  afterAll(() => {
    process.env.TZ = TZ;
  });

  it('rend la date du calendrier telle que le personnel la lit', () => {
    // 00h30 le 9 septembre à Tunis. En UTC il est encore le 8.
    const nuit = new Date(2026, 8, 9, 0, 30);
    expect(bornesDuJour(nuit).dateLocale).toBe('2026-09-09');
  });

  it('borne la journée sur minuit local, pas sur minuit UTC', () => {
    const { debut, fin } = bornesDuJour(new Date(2026, 8, 9, 14, 0));
    // Minuit local encadre bien la journée du personnel.
    expect(debut.getFullYear()).toBe(2026);
    expect(debut.getMonth()).toBe(8);
    expect(debut.getDate()).toBe(9);
    expect(debut.getHours()).toBe(0);
    expect(fin.getDate()).toBe(10);
    expect(fin.getHours()).toBe(0);
  });

  it('inclut une intervention de 00h30, que le décalage UTC excluait', () => {
    const { debut, fin } = bornesDuJour(new Date(2026, 8, 9, 8, 0));
    const casDeNuit = new Date(2026, 8, 9, 0, 30);
    expect(casDeNuit >= debut && casDeNuit < fin).toBe(true);
  });

  it('exclut la fin de la veille et le début du lendemain', () => {
    const { debut, fin } = bornesDuJour(new Date(2026, 8, 9, 8, 0));
    expect(new Date(2026, 8, 8, 23, 30) >= debut).toBe(false);
    expect(new Date(2026, 8, 10, 0, 30) < fin).toBe(false);
  });

  it("garde la journée de Tunis sur un appareil réglé sur un autre fuseau", () => {
    const avant = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      // 23h30 à New York le 8 = 04h30 le 9 à Tunis.
      const { dateLocale, debut, fin } = bornesDuJour(new Date('2026-09-09T03:30:00Z'));
      expect(dateLocale).toBe('2026-09-09');
      expect(debut.toISOString()).toBe('2026-09-08T23:00:00.000Z');
      expect(fin.toISOString()).toBe('2026-09-09T23:00:00.000Z');
    } finally {
      process.env.TZ = avant;
    }
  });

  it('couvre exactement vingt-quatre heures', () => {
    const { debut, fin } = bornesDuJour(new Date(2026, 8, 9, 8, 0));
    expect(fin.getTime() - debut.getTime()).toBe(24 * 60 * 60 * 1000);
  });
});
