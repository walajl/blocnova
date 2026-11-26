import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View, type ViewStyle } from 'react-native';

import { useTranslation } from '@/i18n';
import { color, radius, space } from '@/theme/tokens';

export interface SkeletonProps {
  width?: number | `${number}%`;
  height?: number;
  style?: ViewStyle;
}

/**
 * Placeholder shown while data loads.
 *
 * The project bans hardcoded placeholder rows, so every list renders this instead of
 * inventing example content. That matters beyond tidiness: fake patient names or
 * instrument counts appearing during a load are indistinguishable from real ones for
 * the moment they are on screen.
 */
export function Skeleton({ width = '100%', height = 16, style }: SkeletonProps) {
  const { t } = useTranslation();
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [pulse]);

  return (
    <Animated.View
      accessibilityRole="progressbar"
      accessibilityLabel={t('stateLoading')}
      style={[
        styles.block,
        { width, height, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0.8] }) },
        style,
      ]}
    />
  );
}

/** Convenience grouping for list placeholders. */
export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <View style={styles.list}>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} height={72} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    backgroundColor: color.surfaceContainerHigh,
    borderRadius: radius.base,
  },
  list: {
    gap: space.sm,
  },
});
