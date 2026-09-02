import { MaterialIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

/**
 * Placeholder for a module that has not been built yet.
 *
 * States that plainly rather than rendering an empty list. In a clinical
 * interface an empty list is a claim — "there is nothing scheduled today" — and
 * staff would be right to believe it.
 */
export function ModulePending({ title }: { title: string }) {
  const { t } = useTranslation();

  return (
    <View style={styles.container}>
      <MaterialIcons name="construction" size={40} color={color.outline} />
      <Text variant="titleMd" tone="onSurface" style={styles.centered}>
        {title}
      </Text>
      <Text variant="labelSm" tone="onSurfaceVariant" style={styles.centered}>
        {t('modulePending').toUpperCase()}
      </Text>
      <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.centered}>
        {t('modulePendingDetail')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flex: 1,
    gap: space.sm,
    justifyContent: 'center',
    padding: space.xl,
  },
  centered: { textAlign: 'center' },
});
