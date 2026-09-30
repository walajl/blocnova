import { View, StyleSheet, type ViewProps } from 'react-native';

import { color, radius, space } from '@/theme/tokens';

export interface CardProps extends ViewProps {
  /** Removes inner padding when the card hosts its own edge-to-edge content. */
  flush?: boolean;
  /**
   * Draws a 4px accent bar on the leading edge. Used to mark the item that currently
   * demands attention — the next intervention, the active phase — without resorting
   * to colour alone.
   */
  accent?: 'primary' | 'error' | 'warning' | null;
}

/**
 * A surface container.
 *
 * Depth is communicated with a hairline outline and a tonal fill rather than shadow.
 * Heavy drop shadows read as consumer-app polish; in a clinical interface they add
 * visual noise without adding information.
 */
export function Card({ flush = false, accent = null, style, children, ...rest }: CardProps) {
  return (
    <View
      style={[
        styles.card,
        !flush && styles.padded,
        accent === 'primary' && styles.accentPrimary,
        accent === 'error' && styles.accentError,
        accent === 'warning' && styles.accentWarning,
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.surfaceContainerLowest,
    borderColor: color.outlineVariant,
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
  },
  padded: {
    padding: space.md,
  },
  accentPrimary: {
    borderLeftColor: color.primary,
    borderLeftWidth: 4,
  },
  accentError: {
    borderLeftColor: color.error,
    borderLeftWidth: 4,
  },
  accentWarning: {
    borderLeftColor: color.warning,
    borderLeftWidth: 4,
  },
});
