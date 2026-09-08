import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Row } from './Layout';

import { color, radius, space } from '@/theme/tokens';

import { Text } from './Text';

export interface MiniBarPoint {
  /** ISO date. Used for the axis ends and the accessible label. */
  label: string;
  value: number;
}

/**
 * A single-series column chart, drawn with Views.
 *
 * One series, so there is no legend and no categorical palette to assign — the
 * heading names what the bars are. Days with no operating are kept in the data
 * rather than dropped: a series that omits empty days draws a flat run across a
 * closed weekend and reads as steady activity.
 *
 * Every bar carries its own accessible label, and the tallest is labelled
 * directly, because a number on every column is noise at this size.
 */
export function MiniBars({
  data,
  height = 96,
  formatLabel,
}: {
  data: MiniBarPoint[];
  height?: number;
  formatLabel?: (label: string) => string;
}) {
  const [active, setActive] = useState<number | null>(null);

  if (data.length === 0) return null;

  const max = Math.max(...data.map((d) => d.value), 1);
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);
  const shown = active ?? peak;
  const fmt = formatLabel ?? ((l: string) => l);

  return (
    <View style={styles.wrap}>
      {/* The read-out sits above the plot so the bars never reflow when it
          changes; a tooltip that resizes the chart is worse than no tooltip. */}
      <Row style={styles.readout}>
        <Text variant="monoData" tone="onSurface">{data[shown].value}</Text>
        <Text variant="labelSm" tone="onSurfaceVariant">{fmt(data[shown].label)}</Text>
      </Row>

      {/* Le graphe et son axe restent en lecture gauche-droite, y compris en
          arabe : ils portent un axe temporel du plus ancien au plus récent, et
          l'inverser n'aiderait personne à lire une tendance. Seule la valeur
          au-dessus suit le sens de lecture. */}
      <View style={[styles.plot, { height }]}>
        {data.map((d, i) => {
          const h = Math.max(2, Math.round((d.value / max) * (height - 8)));
          const on = i === shown;
          return (
            <Pressable
              key={d.label}
              style={styles.slot}
              onPressIn={() => setActive(i)}
              onHoverIn={() => setActive(i)}
              onHoverOut={() => setActive(null)}
              accessibilityRole="text"
              accessibilityLabel={`${fmt(d.label)} : ${d.value}`}
            >
              {/* Anchored to the baseline with a rounded top; the 1px inset on
                  each side is the surface gap that keeps adjacent bars apart. */}
              <View
                style={[styles.bar, { height: h }, on && styles.barActive]}
              />
            </Pressable>
          );
        })}
      </View>

      <View style={styles.axis}>
        <Text variant="labelSm" tone="onSurfaceVariant">{fmt(data[0].label)}</Text>
        <Text variant="labelSm" tone="onSurfaceVariant">{fmt(data[data.length - 1].label)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  readout: { alignItems: 'baseline', flexDirection: 'row', gap: space.xs, minHeight: 20 },
  plot: { alignItems: 'flex-end', flexDirection: 'row' },
  slot: { flex: 1, justifyContent: 'flex-end', marginHorizontal: 1 },
  bar: {
    backgroundColor: color.primaryFixedDim,
    borderTopLeftRadius: radius.base,
    borderTopRightRadius: radius.base,
    width: '100%',
  },
  // The highlighted column darkens rather than changing hue: still one series.
  barActive: { backgroundColor: color.primary },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
});
