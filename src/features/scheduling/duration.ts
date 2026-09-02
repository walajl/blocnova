import model from './duration-model.json';

export interface DurationInput {
  acteCode: string;
  surgeonId: string | null;
  /** ASA physical status, 1–5. Defaults to 2 when unrecorded. */
  scoreAsa?: number | null;
  urgence?: boolean;
}

export interface DurationPrediction {
  minutes: number;
  /** Per-factor multipliers, so the interface can explain the number. */
  factors: { label: string; multiplier: number }[];
}

/**
 * Predicted operative duration, in minutes.
 *
 * A ridge regression on log(duration), trained offline and exported as
 * coefficients. Inference is this arithmetic: no server, no Python at the
 * bedside, nothing to keep running or pay for.
 *
 * Working in log space makes the effects multiplicative, which is how surgical
 * duration actually behaves — a slower surgeon is slower by a proportion, not
 * by a fixed number of minutes — and it keeps every coefficient readable as a
 * factor a clinician can be shown and can disagree with.
 */
export function predictDuration(input: DurationInput): DurationPrediction | null {
  const coefficients = model.coefficients as Record<string, number>;

  const acteKey = `acte:${input.acteCode}`;
  // A procedure the model has never seen gets no prediction at all. Guessing
  // from the intercept alone would produce a confident number with nothing
  // behind it, which is worse than admitting ignorance.
  if (!(acteKey in coefficients)) return null;

  // Surgeons below the training threshold were pooled during fitting, so an
  // unfamiliar one falls back to that bucket rather than being ignored.
  const surgeonKey = `surgeon:${input.surgeonId ?? ''}`;
  const surgeonCoef = coefficients[surgeonKey] ?? coefficients['surgeon:__other__'] ?? 0;

  const asaSteps = (input.scoreAsa ?? 2) - 2;
  const urgence = input.urgence ? 1 : 0;

  const z =
    model.intercept +
    coefficients[acteKey] +
    surgeonCoef +
    coefficients.asa * asaSteps +
    coefficients.urgence * urgence;

  const factors = [
    { label: 'Acte', multiplier: Math.exp(coefficients[acteKey]) },
    { label: 'Chirurgien', multiplier: Math.exp(surgeonCoef) },
    { label: 'ASA', multiplier: Math.exp(coefficients.asa * asaSteps) },
    { label: 'Urgence', multiplier: Math.exp(coefficients.urgence * urgence) },
  ];

  return { minutes: Math.exp(z), factors };
}

/** Measured quality of the model, for display and for the report. */
export const durationModelMetrics = model.metrics;
export const durationModelVersion = `${model.model}@${model.version}`;
