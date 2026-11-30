import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { useTranslation } from '@/i18n';
import { color, type as typeRamp, type ColorToken, type TypeToken } from '@/theme/tokens';

export interface TextProps extends RNTextProps {
  /** Step on the type ramp. Defaults to body copy. */
  variant?: TypeToken;
  /** Colour role. Defaults to primary body text. */
  tone?: ColorToken;
}

/**
 * Every piece of text in the app goes through here.
 *
 * Wrapping React Native's `Text` is what keeps the type ramp enforceable: screens
 * choose a semantic step rather than inventing font sizes, so the vertical rhythm
 * cannot drift as the app grows. It also applies Arabic text alignment centrally,
 * so no screen has to remember to handle it.
 */
// Titles are headings for screen readers (WCAG 1.3.1): a screen's title is an h1, a section
// or card title an h2, so headings can be jumped between. A text that only looks like a title
// (the clock, a tagline) passes role="none".
const NIVEAU_TITRE: Partial<Record<TypeToken, 1 | 2>> = { headlineLg: 1, headlineMd: 1, titleMd: 2 };

export function Text({ variant = 'bodyMd', tone = 'onSurface', style, ...rest }: TextProps) {
  const { isRTL } = useTranslation();
  const niveau = rest.role || rest.accessibilityRole ? undefined : NIVEAU_TITRE[variant];

  return (
    <RNText
      style={[typeRamp[variant], { color: color[tone], textAlign: isRTL ? 'right' : 'left' }, style]}
      {...rest}
      // After the spread: a caller's `role={undefined}` must not erase the heading
      // and leave a stray aria-level behind.
      role={niveau ? 'heading' : rest.role}
      {...(niveau ? { 'aria-level': niveau } : null)}
    />
  );
}
