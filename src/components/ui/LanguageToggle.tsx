import { Pressable, StyleSheet } from 'react-native';

import { Row } from './Layout';
import { localeLabels, useTranslation, type Locale } from '@/i18n';
import { color, radius, space, touchTarget } from '@/theme/tokens';

import { Text } from './Text';

/**
 * French / Arabic switch.
 *
 * Lives in the design system rather than on one screen because it is needed
 * before sign-in as well as after it. Staff who read Arabic cannot be asked to
 * navigate a French settings screen in order to reach the Arabic setting, which
 * is what happened while this control existed only behind the login.
 *
 * The current language is carried by fill and weight, not colour alone, so it
 * survives the harsh lighting and the colour-blind reader equally.
 */
export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale } = useTranslation();
  const codes = Object.keys(localeLabels) as Locale[];

  return (
    <Row style={styles.row} accessibilityRole="radiogroup">
      {codes.map((code) => {
        const active = code === locale;
        return (
          <Pressable
            key={code}
            onPress={() => setLocale(code)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            // The label is already the language's own name, so a screen reader
            // announcing it reaches the speaker of that language.
            accessibilityLabel={localeLabels[code]}
            style={({ pressed }) => [
              styles.option,
              compact && styles.optionCompact,
              active && styles.optionActive,
              pressed && styles.pressed,
            ]}
          >
            <Text
              variant="bodyMd"
              style={[styles.label, active && styles.labelActive]}
              numberOfLines={1}
            >
              {localeLabels[code]}
            </Text>
          </Pressable>
        );
      })}
    </Row>
  );
}

const styles = StyleSheet.create({
  row: {
    backgroundColor: color.surfaceContainer,
    borderRadius: radius.md,
    flexDirection: 'row',
    gap: 2,
    padding: 2,
  },
  option: {
    alignItems: 'center',
    borderRadius: radius.base,
    justifyContent: 'center',
    // Gloved hands: the switch is small but the target is not.
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  optionCompact: { paddingHorizontal: space.sm },
  optionActive: { backgroundColor: color.surfaceContainerLowest },
  pressed: { opacity: 0.7 },
  label: { color: color.onSurfaceVariant },
  labelActive: { color: color.onSurface },
});
