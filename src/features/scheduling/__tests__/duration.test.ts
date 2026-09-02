import { durationModelMetrics, predictDuration } from '../duration';
import reference from './reference-predictions.json';

/**
 * The model is fitted in Python and evaluated in TypeScript, so a porting
 * mistake would be invisible: the app would keep producing plausible-looking
 * minute figures that simply were not the model's. These cases carry the
 * Python predictions verbatim, regenerated whenever the model is retrained.
 */
describe('predictDuration', () => {
  it.each(reference)(
    'matches the Python model for $acteCode (ASA $scoreAsa, urgence $urgence)',
    ({ acteCode, surgeonId, scoreAsa, urgence, expected }) => {
      const result = predictDuration({ acteCode, surgeonId, scoreAsa, urgence });
      expect(result).not.toBeNull();
      expect(result!.minutes).toBeCloseTo(expected, 4);
    },
  );

  it('falls back to the pooled bucket for an unfamiliar surgeon', () => {
    const known = predictDuration({ acteCode: reference[0].acteCode, surgeonId: reference[0].surgeonId, scoreAsa: 2 });
    const unknown = predictDuration({ acteCode: reference[0].acteCode, surgeonId: 'nobody', scoreAsa: 2 });
    expect(unknown).not.toBeNull();
    // A surgeon the model has not seen must still get a usable estimate, just
    // without a personal adjustment.
    expect(unknown!.minutes).toBeGreaterThan(0);
    expect(unknown!.minutes).not.toBeCloseTo(known!.minutes, 6);
  });

  it('returns null for a procedure the model has never seen', () => {
    // Guessing from the intercept would produce a confident number with
    // nothing behind it, which is worse than admitting ignorance.
    expect(predictDuration({ acteCode: 'XXX-INVENTED', surgeonId: null })).toBeNull();
  });

  it('predicts longer for a sicker patient and for an emergency', () => {
    const base = predictDuration({ acteCode: reference[0].acteCode, surgeonId: reference[0].surgeonId, scoreAsa: 2 })!;
    const sicker = predictDuration({ acteCode: reference[0].acteCode, surgeonId: reference[0].surgeonId, scoreAsa: 4 })!;
    const urgent = predictDuration({ acteCode: reference[0].acteCode, surgeonId: reference[0].surgeonId, scoreAsa: 2, urgence: true })!;

    expect(sicker.minutes).toBeGreaterThan(base.minutes);
    expect(urgent.minutes).toBeGreaterThan(base.minutes);
  });

  it('exposes the per-factor multipliers so a prediction can be explained', () => {
    const result = predictDuration({ acteCode: reference[0].acteCode, surgeonId: reference[0].surgeonId, scoreAsa: 3, urgence: true })!;
    const labels = result.factors.map((f) => f.label);
    expect(labels).toEqual(['Acte', 'Chirurgien', 'ASA', 'Urgence']);
    // A clinician asking "why 240 minutes?" must get an answer, not a number.
    expect(result.factors.every((f) => f.multiplier > 0)).toBe(true);
  });

  it('beats the catalogue estimate it is meant to replace', () => {
    // If the model does not improve on what the hospital already plans with,
    // it has no business being deployed.
    expect(durationModelMetrics.mae_model_min).toBeLessThan(durationModelMetrics.mae_baseline_min);
    expect(durationModelMetrics.n_test).toBeGreaterThan(100);
  });
});
