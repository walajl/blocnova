import { MaterialIcons } from '@expo/vector-icons';
import { StyleSheet } from 'react-native';

import { Row } from './Layout';
import { useTranslation } from '@/i18n';
import { color, radius, space } from '@/theme/tokens';

import { Text } from './Text';

export type SyncStatus = 'connected' | 'offline' | 'pending';

export interface SyncIndicatorProps {
  status: SyncStatus;
  /** Number of writes still queued locally. Only meaningful when status is "pending". */
  pendingCount?: number;
}

const statusStyles: Record<SyncStatus, { background: string; foreground: string; icon: keyof typeof MaterialIcons.glyphMap }> = {
  connected: { background: color.primaryFixed, foreground: color.onPrimaryFixed, icon: 'cloud-done' },
  offline: { background: color.surfaceContainerHigh, foreground: color.onSurfaceVariant, icon: 'cloud-off' },
  pending: { background: color.secondaryContainer, foreground: color.onSecondaryFixed, icon: 'sync' },
};

/**
 * Persistent connectivity state.
 *
 * This is not decoration. Hospital WiFi drops inside insulated surgical blocks, and a
 * nurse who has just logged four compresses needs to know whether that count has
 * actually reached the server or is still sitting on the handset. Failing silently
 * would let staff believe a record exists when it does not, which is worse than
 * showing no record at all.
 */
export function SyncIndicator({ status, pendingCount = 0 }: SyncIndicatorProps) {
  const { t } = useTranslation();
  const { background, foreground, icon } = statusStyles[status];

  const message =
    status === 'connected'
      ? t('syncConnected')
      : status === 'offline'
        ? t('syncOffline')
        : t('syncPendingCount', { count: pendingCount });

  return (
    <Row
      accessibilityRole="text"
      accessibilityLabel={message}
      accessibilityLiveRegion="polite"
      style={[styles.bar, { backgroundColor: background }]}
    >
      <MaterialIcons name={icon} size={16} color={foreground} />
      <Text variant="labelSm" numberOfLines={1} style={{ color: foreground }}>
        {message}
      </Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  bar: {
    alignItems: 'center',
    borderRadius: radius.base,
    flexDirection: 'row',
    gap: space.sm,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
});
