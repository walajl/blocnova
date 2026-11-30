import { MaterialIcons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { ACQUITTEMENT_REFUSE, useAcquitterAlerte, useOpenAlerts } from '@/features/alerts/hooks/useAlerts';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

/**
 * Full-screen alert for the surgeon.
 *
 * Deliberately impossible to miss and impossible to dismiss by accident: it
 * covers the screen, and it clears only when someone explicitly acknowledges
 * it. A surgeon looking at the field is not watching for a toast in a corner,
 * and an alert that can be swiped away by a stray glove is not an alert.
 *
 * Only critical alerts take over the screen, and personal calls to the room
 * (« patient prêt » : come and scrub), which are addressed to one person and
 * are time-critical for them. Escalating everything else would make the
 * takeover routine, and a routine interruption gets ignored.
 */
export function AlertOverlay() {
  const { t } = useTranslation();
  const { data: alerts } = useOpenAlerts();
  const acquitter = useAcquitterAlerte();

  const critical =
    (alerts ?? []).find((a) => a.severite === 'critique') ?? (alerts ?? []).find((a) => a.personnelle);
  const appel = critical?.severite !== 'critique';
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!critical) return;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(pulse, { toValue: 0, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [critical, pulse]);

  if (!critical) return null;

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      style={[StyleSheet.absoluteFill, styles.overlay]}
    >
      <View style={styles.content}>
        {/* Only the icon pulses. Fading the whole overlay would let the screen
            behind bleed through the message, which is unreadable at a glance —
            the opposite of what an alert is for. */}
        <Animated.View
          style={{ opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }}
        >
          <MaterialIcons name="warning" size={72} color={color.onTertiary} />
        </Animated.View>
        <Text variant="displayLg" style={styles.title}>
          {t(appel ? 'alertCallTitle' : 'alertTitle')}
        </Text>
        <Text variant="titleMd" role="none" style={styles.message}>
          {critical.message}
        </Text>
        <Text variant="monoData" style={styles.time}>
          {new Date(critical.created_at).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis' })}
        </Text>

        {/* Secondary variant: its foreground is dark, which is legible on the
            white background below. The primary variant would render white text
            on white. */}
        <Button
          label={t('alertAcknowledge')}
          variant="secondary"
          loading={acquitter.isPending}
          onPress={() => acquitter.mutate(critical.id)}
          style={styles.button}
        />
        {acquitter.error ? (
          <Text variant="bodyMd" role="alert" style={styles.time}>
            {acquitter.error.message === ACQUITTEMENT_REFUSE ? t('alertAckRefused') : acquitter.error.message}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    alignItems: 'center',
    backgroundColor: color.tertiaryContainer,
    justifyContent: 'center',
    // Above every screen, including any modal a user happened to have open.
    zIndex: 9999,
  },
  content: { alignItems: 'center', gap: space.md, maxWidth: 560, padding: space.xl },
  title: { color: color.onTertiary, textAlign: 'center' },
  message: { color: color.onTertiary, textAlign: 'center' },
  time: { color: color.tertiaryFixed },
  button: {
    backgroundColor: color.surfaceContainerLowest,
    borderColor: color.surfaceContainerLowest,
    marginTop: space.md,
    paddingHorizontal: space.xl,
  },
});
