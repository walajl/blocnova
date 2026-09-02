import { Children, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';

import { space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

/**
 * Page container.
 *
 * Fills the available width rather than centring a narrow column: on a ward PC
 * the point is to see more at once. Padding tightens on phones where screen
 * space is the scarce resource.
 */
export function Screen({
  children,
  scroll = true,
  style,
}: {
  children: ReactNode;
  /** Disable when the screen hosts its own FlatList, which must scroll itself. */
  scroll?: boolean;
  style?: ViewStyle;
}) {
  const { gutter } = useTheme();
  const padding = { padding: gutter, gap: space.md };

  if (!scroll) {
    return <View style={[styles.fill, padding, style]}>{children}</View>;
  }

  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={[padding, style]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

/**
 * Responsive column layout.
 *
 * Sized with flexbox rather than by measuring the container: each child gets
 * `flexBasis: minColumnWidth` and `flexGrow: 1`, so the row fits as many
 * columns as will hold that width and stretches them to fill the remainder.
 *
 * This is deliberate. Computing widths from the window would be wrong — the
 * 240px sidebar means window width and content width differ — and measuring
 * with `onLayout` costs a frame where the grid renders single-column before
 * reflowing. Letting flexbox resolve it against the real container is exact,
 * synchronous, and adapts to the sidebar for free.
 */
export function Grid({
  children,
  minColumnWidth = 280,
  gap = space.md,
}: {
  children: ReactNode;
  /** Narrowest a column may be before the row wraps. */
  minColumnWidth?: number;
  gap?: number;
}) {
  const items = Children.toArray(children);

  return (
    <View style={[styles.grid, { gap }]}>
      {items.map((child, index) => (
        <View key={index} style={[styles.gridItem, { flexBasis: minColumnWidth }]}>
          {child}
        </View>
      ))}
    </View>
  );
}

/**
 * Two panes side by side on a wide screen, stacked on a narrow one.
 *
 * Used where two things are read together — a tray's details beside its
 * verification matrix — so an operator on a PC is not scrolling between
 * information they need at the same moment.
 */
export function SplitView({
  primary,
  secondary,
  /** Fraction of the width given to the primary pane on wide screens. */
  primaryFlex = 1,
  secondaryFlex = 1,
}: {
  primary: ReactNode;
  secondary: ReactNode;
  primaryFlex?: number;
  secondaryFlex?: number;
}) {
  const { size } = useTheme();
  const sideBySide = size === 'expanded' || size === 'wide';

  if (!sideBySide) {
    return (
      <View style={styles.stack}>
        {primary}
        {secondary}
      </View>
    );
  }

  return (
    <View style={styles.split}>
      <View style={{ flex: primaryFlex, gap: space.md }}>{primary}</View>
      <View style={{ flex: secondaryFlex, gap: space.md }}>{secondary}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  // maxWidth keeps a lone child from overflowing a container narrower than
  // minColumnWidth, which happens on small phones.
  gridItem: { flexGrow: 1, maxWidth: '100%' },
  stack: { gap: space.md },
  split: { alignItems: 'flex-start', flexDirection: 'row', gap: space.lg },
});
