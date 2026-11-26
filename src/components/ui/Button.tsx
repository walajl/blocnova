import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  type GestureResponderEvent,
  type PressableProps,
  type ViewStyle,
} from 'react-native';
import { useRef } from 'react';

import { Row } from './Layout';
import { color, radius, space, touchTarget } from '@/theme/tokens';

import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  label: string;
  variant?: ButtonVariant;
  loading?: boolean;
  /** Stretches to the container width. Default for primary actions on phones. */
  block?: boolean;
  /**
   * Lets a long label run onto a second line instead of being cut.
   *
   * For choices whose whole name must stay readable — an acte, with its
   * duration — on a phone too narrow to hold it on one line.
   */
  wrap?: boolean;
  style?: ViewStyle;
}

const variantStyles: Record<ButtonVariant, { background: string; foreground: string; border: string }> = {
  primary: { background: color.primary, foreground: color.onPrimary, border: color.primary },
  secondary: { background: color.surfaceContainerLowest, foreground: color.primary, border: color.outlineVariant },
  danger: { background: color.tertiaryContainer, foreground: color.onTertiary, border: color.tertiaryContainer },
};

/**
 * Primary interactive control.
 *
 * Height is floored at 44px because staff operate this wearing surgical gloves, often
 * one-handed and in a hurry. A mis-tap here is a safety event rather than an
 * inconvenience, so the target size is treated as a hard constraint.
 *
 * While `loading`, the button reports `busy` to assistive technology and stops
 * accepting presses — a double-submitted intervention closure is not recoverable by
 * the user.
 */
export function Button({
  label,
  variant = 'primary',
  loading = false,
  block = false,
  wrap = false,
  disabled,
  style,
  ...rest
}: ButtonProps) {
  const { background, foreground, border } = variantStyles[variant];
  const inactive = disabled || loading;
  const scale = useRef(new Animated.Value(1)).current;

  // The web has no native animation module; asking for it only logs a warning.
  const useNativeDriver = Platform.OS !== 'web';

  const handlePressIn = (e: GestureResponderEvent) => {
    Animated.spring(scale, { toValue: 0.96, useNativeDriver, speed: 20 }).start();
    rest.onPressIn?.(e);
  };

  const handlePressOut = (e: GestureResponderEvent) => {
    Animated.spring(scale, { toValue: 1, useNativeDriver, speed: 20, bounciness: 10 }).start();
    rest.onPressOut?.(e);
  };

  return (
    // The wrapper is what the parent lays out, so the caller's `style` (flex,
    // margins) belongs here; on the inner Pressable a `flex: 1` did nothing.
    <Animated.View style={[styles.wrapper, block && styles.block, style, { transform: [{ scale }] }]}>
      <Pressable
        accessibilityRole="button"
        aria-disabled={!!inactive} aria-busy={loading}
        disabled={inactive}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: background, borderColor: border },
          pressed && !inactive && styles.pressed,
          inactive && styles.inactive,
        ]}
        {...rest}
        // After the spread, so a caller's handler cannot silently drop the
        // animation; both handlers still call the caller's own.
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
      >
        <Row style={styles.content}>
          {loading ? <ActivityIndicator color={foreground} size="small" accessibilityLabel={label} /> : null}
          <Text
            variant="labelLg"
            numberOfLines={wrap ? 2 : 1}
            style={[styles.label, wrap && styles.labelWrapped, { color: foreground }]}
          >
            {label}
          </Text>
        </Row>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: radius.xl,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  // A button is never wider than what holds it. Without this a long label kept
  // its full width and ran off a phone's screen: the acte choices of the
  // programme were cut at the right edge.
  wrapper: {
    maxWidth: '100%',
  },
  block: {
    alignSelf: 'stretch',
  },
  content: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: space.sm,
  },
  label: {
    flexShrink: 1,
  },
  labelWrapped: {
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
  inactive: {
    opacity: 0.5,
  },
});
