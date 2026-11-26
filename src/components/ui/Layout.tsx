import { Children, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native';

import { useTranslation } from '@/i18n';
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
      tabIndex={0}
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
    <Row style={[styles.grid, { gap }]}>
      {items.map((child, index) => (
        <View key={index} style={[styles.gridItem, { flexBasis: minColumnWidth }]}>
          {child}
        </View>
      ))}
    </Row>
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
    <Row style={styles.split}>
      <View style={{ flex: primaryFlex, gap: space.md }}>{primary}</View>
      <View style={{ flex: secondaryFlex, gap: space.md }}>{secondary}</View>
    </Row>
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

/**
 * Une rangée qui respecte le sens de lecture.
 *
 * Il a d'abord existé ici un conteneur unique portant `direction: 'rtl'`, sur
 * l'idée que Yoga inverserait alors `flexDirection: 'row'` pour tout ce qu'il
 * contient. C'est vrai sur le web et sur iOS. Ça ne l'est pas sur Android :
 * `LayoutShadowNode` n'expose aucune propriété `direction` — vérifié dans les
 * sources d'React Native 0.86 — et la déclaration Flow de ce style porte
 * l'annotation `@platform ios`. Le typage TypeScript, lui, ne la porte pas,
 * donc rien ne signalait que le correctif ne s'appliquait pas là où l'essentiel
 * du personnel travaille : l'APK.
 *
 * Sur Android, le seul levier est `I18nManager.forceRTL`, qui exige un
 * redémarrage de l'application pour prendre effet — inacceptable pour un simple
 * bouton de langue, et impossible ici sans `expo-updates`.
 *
 * D'où ce composant : l'inversion est explicite, donc identique sur les trois
 * plateformes, vérifiable dans le navigateur, et sans redémarrage.
 */
export function Row({
  children,
  style,
  reverse = false,
  ...rest
}: ViewProps & {
  children?: ReactNode;
  /** Inverse la rangée en plus du sens de lecture. */
  reverse?: boolean;
}) {
  const { isRTL } = useTranslation();
  // Un XOR : en arabe une rangée déjà inversée redevient naturelle.
  const flexDirection = isRTL !== reverse ? 'row-reverse' : 'row';
  // La direction est posée après `style` : une feuille de styles qui déclare
  // `flexDirection: 'row'` ne doit pas reprendre le dessus sur le sens de
  // lecture, sinon la conversion d'un écran serait silencieusement sans effet.
  return (
    <View {...rest} style={[style, { flexDirection }]}>
      {children}
    </View>
  );
}

/**
 * Le sens d'une rangée, pour les éléments qui ne peuvent pas être un `Row`.
 *
 * `Pressable` et `Card` portent eux-mêmes leur `flexDirection` : les envelopper
 * dans un `Row` ajouterait un conteneur sans rôle, et déplacerait la zone
 * tactile. On leur ajoute donc directement le sens de lecture dans leur tableau
 * de styles. Même règle que `Row`, même XOR.
 */
export function useRowDirection(reverse = false): { flexDirection: 'row' | 'row-reverse' } {
  const { isRTL } = useTranslation();
  return { flexDirection: isRTL !== reverse ? 'row-reverse' : 'row' };
}
