import { StatusChip, type StatusTone } from '@/components/ui';
import { useTranslation, type TranslationKey } from '@/i18n';

import type { InterventionStatus } from '../types';

/**
 * Each state carries a glyph as well as a tone, so the status survives being
 * read by someone who cannot separate the colours.
 */
export const STATUS_STYLE: Record<
  InterventionStatus,
  { tone: StatusTone; glyph: string; labelKey: TranslationKey }
> = {
  // Maquette du 24/11 : « À venir » en bleu avec une horloge, « En cours » en vert.
  planifiee: { tone: 'info', glyph: '◷', labelKey: 'interStatusPlanifiee' },
  patient_pret: { tone: 'warning', glyph: '→', labelKey: 'interStatusPatientPret' },
  en_cours: { tone: 'success', glyph: '▶', labelKey: 'interStatusEnCours' },
  terminee: { tone: 'success', glyph: '✓', labelKey: 'interStatusTerminee' },
  annulee: { tone: 'danger', glyph: '✕', labelKey: 'interStatusAnnulee' },
};

export function InterventionStatusChip({ statut }: { statut: InterventionStatus }) {
  const { t } = useTranslation();
  const style = STATUS_STYLE[statut];
  return <StatusChip label={t(style.labelKey)} tone={style.tone} glyph={style.glyph} />;
}
