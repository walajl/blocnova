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
 * instants sont écrits à l'heure de Tunis (+01:00), à l'est de Greenwich, où la
 * confusion se voit. Changer process.env.TZ dans Jest n'a aucun effet : ces tests
 * ne passaient que sur un poste réglé sur Tunis (échec sur GitHub, en UTC, 30/11).
 */
import { bornesDuJour } from '../services/interventions';

// Every instant is written with its offset: the result must not depend on the zone of
// the machine running the tests (GitHub runs them in UTC, this PC in Tunis time).
const tunis = (local: string) => new Date(`${local}+01:00`);

describe('bornesDuJour', () => {
  it('rend la date du calendrier telle que le personnel la lit', () => {
    // 00h30 le 9 septembre à Tunis. En UTC il est encore le 8.
    expect(bornesDuJour(tunis('2026-09-09T00:30:00')).dateLocale).toBe('2026-09-09');
  });

  it('borne la journée sur minuit à Tunis, pas sur minuit UTC', () => {
    const { debut, fin } = bornesDuJour(tunis('2026-09-09T14:00:00'));
    expect(debut.toISOString()).toBe(tunis('2026-09-09T00:00:00').toISOString());
    expect(fin.toISOString()).toBe(tunis('2026-09-10T00:00:00').toISOString());
  });

  it('inclut une intervention de 00h30, que le décalage UTC excluait', () => {
    const { debut, fin } = bornesDuJour(tunis('2026-09-09T08:00:00'));
    const casDeNuit = tunis('2026-09-09T00:30:00');
    expect(casDeNuit >= debut && casDeNuit < fin).toBe(true);
  });

  it('exclut la fin de la veille et le début du lendemain', () => {
    const { debut, fin } = bornesDuJour(tunis('2026-09-09T08:00:00'));
    expect(tunis('2026-09-08T23:30:00') >= debut).toBe(false);
    expect(tunis('2026-09-10T00:30:00') < fin).toBe(false);
  });

  it('garde la journée de Tunis quand il est encore la veille ailleurs', () => {
    // 23h30 le 8 à New York = 04h30 le 9 à Tunis.
    const { dateLocale, debut, fin } = bornesDuJour(new Date('2026-09-09T03:30:00Z'));
    expect(dateLocale).toBe('2026-09-09');
    expect(debut.toISOString()).toBe('2026-09-08T23:00:00.000Z');
    expect(fin.toISOString()).toBe('2026-09-09T23:00:00.000Z');
  });

  it('couvre exactement vingt-quatre heures', () => {
    const { debut, fin } = bornesDuJour(tunis('2026-09-09T08:00:00'));
    expect(fin.getTime() - debut.getTime()).toBe(24 * 60 * 60 * 1000);
  });
});
