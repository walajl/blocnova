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
export function Text({ variant = 'bodyMd', tone = 'onSurface', style, ...rest }: TextProps) {
  const { isRTL } = useTranslation();

  return (
    <RNText
      style={[typeRamp[variant], { color: color[tone], textAlign: isRTL ? 'right' : 'left' }, style]}
      {...rest}
    />
  );
}
