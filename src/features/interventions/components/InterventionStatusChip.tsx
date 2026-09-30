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
  planifiee: { tone: 'neutral', glyph: '○', labelKey: 'interStatusPlanifiee' },
  patient_pret: { tone: 'info', glyph: '→', labelKey: 'interStatusPatientPret' },
  en_cours: { tone: 'warning', glyph: '◉', labelKey: 'interStatusEnCours' },
  terminee: { tone: 'success', glyph: '✓', labelKey: 'interStatusTerminee' },
  annulee: { tone: 'danger', glyph: '✕', labelKey: 'interStatusAnnulee' },
};

export function InterventionStatusChip({ statut }: { statut: InterventionStatus }) {
  const { t } = useTranslation();
  const style = STATUS_STYLE[statut];
  return <StatusChip label={t(style.labelKey)} tone={style.tone} glyph={style.glyph} />;
}
