import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { Card, Screen, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { navItemsForRole, splitTabs } from '@/features/navigation/routes';
import { useTranslation } from '@/i18n';
import { color, space, touchTarget } from '@/theme/tokens';

/**
 * The destinations that did not fit in the phone's bottom tabs.
 *
 * Large rows rather than a popover: a gloved thumb needs the full width, and a
 * plain screen keeps the back gesture working as everywhere else.
 */
export default function MenuScreen() {
  const { role } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();
  const { more } = splitTabs(navItemsForRole(role));

  return (
    <Screen>
      <Text variant="headlineMd" tone="onSurface">{t('navMore')}</Text>
      <Card flush>
        {more.map((item, n) => (
          <Pressable
            key={item.href}
            accessibilityRole="link"
            onPress={() => router.replace(item.href as never)}
            style={[styles.row, rowDirection, n > 0 && styles.divider]}
          >
            <MaterialCommunityIcons name={item.icon} size={22} color={color.primary} />
            <Text variant="bodyLg" tone="onSurface" style={styles.flex}>{t(item.labelKey)}</Text>
            <MaterialCommunityIcons name="chevron-right" size={22} color={color.onSurfaceVariant} />
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.md,
    minHeight: touchTarget + 12,
    paddingHorizontal: space.md,
  },
  divider: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
  flex: { flex: 1 },
});
