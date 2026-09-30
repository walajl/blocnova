import { StyleSheet } from 'react-native';

import { Row } from './Layout';
import { color, radius, space } from '@/theme/tokens';

import { Text } from './Text';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/**
 * Low-saturation background carrying high-saturation text, so a chip stays legible
 * without competing with the content around it.
 */
const toneStyles: Record<StatusTone, { background: string; foreground: string }> = {
  success: { background: color.primaryFixed, foreground: color.onPrimaryFixed },
  warning: { background: color.warningContainer, foreground: color.onWarningContainer },
  danger: { background: color.errorContainer, foreground: color.onErrorContainer },
  info: { background: color.secondaryContainer, foreground: color.onSecondaryFixed },
  neutral: { background: color.surfaceContainerHigh, foreground: color.onSurfaceVariant },
};

export interface StatusChipProps {
  label: string;
  tone?: StatusTone;
  /**
   * Short glyph rendered before the label — a checkmark, a warning sign.
   *
   * Status must never be carried by colour alone: roughly one man in twelve has a
   * colour vision deficiency, and "sterile" versus "contaminated" is not a
   * distinction to leave to hue.
   */
  glyph?: string;
}

export function StatusChip({ label, tone = 'neutral', glyph }: StatusChipProps) {
  const { background, foreground } = toneStyles[tone];

  return (
    <Row style={[styles.chip, { backgroundColor: background }]}>
      {glyph ? (
        <Text variant="labelSm" style={{ color: foreground }}>
          {glyph}
        </Text>
      ) : null}
      <Text variant="labelSm" numberOfLines={1} style={{ color: foreground }}>
        {label.toUpperCase()}
      </Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: radius.full,
    flexDirection: 'row',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
});
