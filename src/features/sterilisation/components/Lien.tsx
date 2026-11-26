import { MaterialIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { Text, useRowDirection } from '@/components/ui';
import { color, space, touchTarget } from '@/theme/tokens';

/**
 * Une action secondaire, dite à voix basse : une icône, un mot, pas de cadre.
 *
 * Le bouton plein est réservé à ce qu'on vient faire sur l'écran. Ajouter une
 * photo à un instrument parmi douze, oublier, annuler : ces gestes doivent
 * rester à portée sans lui disputer l'attention. La cible garde ses 44 px, une
 * main gantée ne vise pas mieux un geste rare qu'un geste courant.
 */
export function Lien({
  label,
  icon,
  onPress,
  loading = false,
}: {
  label: string;
  icon: ComponentProps<typeof MaterialIcons>['name'];
  onPress: () => void;
  loading?: boolean;
}) {
  const rowDirection = useRowDirection();

  return (
    <Pressable
      accessibilityRole="button"
      aria-busy={loading} aria-disabled={loading}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [styles.lien, rowDirection, pressed && styles.appuye]}
    >
      {loading ? (
        <ActivityIndicator color={color.onSurfaceVariant} size="small" accessibilityLabel={label} />
      ) : (
        <MaterialIcons name={icon} size={20} color={color.onSurfaceVariant} />
      )}
      <Text variant="labelSm" tone="onSurfaceVariant">
        {label.toUpperCase()}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lien: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: space.xs,
    minHeight: touchTarget,
    paddingHorizontal: space.xs,
  },
  appuye: { opacity: 0.6 },
});
