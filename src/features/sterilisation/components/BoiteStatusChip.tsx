import { StatusChip, type StatusTone } from '@/components/ui';
import { useTranslation, type TranslationKey } from '@/i18n';

import { daysUntilExpiry, EXPIRY_WARNING_DAYS, type Boite, type BoxStatus } from '../types';

/**
 * Tone and glyph for each tray state.
 *
 * Every entry carries a glyph as well as a colour. Status here is a
 * patient-safety signal — sterile against contaminated — and roughly one man in
 * twelve cannot reliably separate the two by hue alone.
 */
const STATUS_STYLE: Record<BoxStatus, { tone: StatusTone; glyph: string; labelKey: TranslationKey }> = {
  en_composition: { tone: 'neutral', glyph: '○', labelKey: 'boxEnComposition' },
  a_steriliser: { tone: 'info', glyph: '→', labelKey: 'boxASteriliser' },
  en_cours_sterilisation: { tone: 'info', glyph: '↻', labelKey: 'boxEnCoursSterilisation' },
  sterile: { tone: 'success', glyph: '✓', labelKey: 'boxSterile' },
  en_utilisation: { tone: 'info', glyph: '◉', labelKey: 'boxEnUtilisation' },
  contamine: { tone: 'danger', glyph: '✕', labelKey: 'boxContamine' },
  perime: { tone: 'danger', glyph: '!', labelKey: 'boxPerime' },
  // Physico-chimique conforme, indicateur biologique pas encore lu : pas stérile.
  en_attente_liberation: { tone: 'warning', glyph: '⧗', labelKey: 'boxEnAttenteLiberation' },
  indisponible: { tone: 'danger', glyph: '⊘', labelKey: 'boxIndisponible' },
};

export function BoiteStatusChip({ boite }: { boite: Pick<Boite, 'statut' | 'date_expiration'> }) {
  const { t } = useTranslation();
  const style = STATUS_STYLE[boite.statut];

  // A sterile tray past its date is not sterile in practice, whatever the
  // column says. Showing it as expired is the safe reading, and it also
  // surfaces the case where a scheduled job has not yet run.
  if (boite.statut === 'sterile') {
    const days = daysUntilExpiry(boite);
    if (days !== null && days < 0) {
      return <StatusChip label={t('sterilExpired')} tone="danger" glyph="!" />;
    }
    if (days !== null && days <= EXPIRY_WARNING_DAYS) {
      return <StatusChip label={t('sterilExpiresInDays', { count: days })} tone="warning" glyph="!" />;
    }
  }

  return <StatusChip label={t(style.labelKey)} tone={style.tone} glyph={style.glyph} />;
}
