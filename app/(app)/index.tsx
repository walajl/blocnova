import { Redirect } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Card, StatusChip, Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { landingRouteForRole } from '@/features/navigation/routes';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

export default function IndexScreen() {
  const { role, profile } = useAuth();
  const { t } = useTranslation();

  // Roles without a dashboard land on their first real screen instead. A
  // surgeon opening the app wants today's list, not an overview.
  const landing = landingRouteForRole(role);
  if (landing !== '/') {
    return <Redirect href={landing as never} />;
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text variant="headlineMd" tone="onSurface">
        {t('navDashboard')}
      </Text>

      {profile ? (
        <Card accent="primary" style={styles.card}>
          <Text variant="labelSm" tone="onSurfaceVariant">
            {t('settingsAccount').toUpperCase()}
          </Text>
          <Text variant="titleMd" tone="onSurface">
            {profile.prenom} {profile.nom.toUpperCase()}
          </Text>
          <View style={styles.row}>
            <Text variant="monoData" tone="onSurfaceVariant">
              {profile.matricule}
            </Text>
            <StatusChip label={t(`role${toKey(profile.role)}` as never)} tone="info" />
          </View>
        </Card>
      ) : null}

      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('modulePendingDetail')}
      </Text>
    </ScrollView>
  );
}

/** `agent_sterilisation` -> `AgentSterilisation`, matching the translation keys. */
function toKey(role: string): string {
  return role
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

const styles = StyleSheet.create({
  content: { gap: space.md, padding: space.md },
  card: { gap: space.xs },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
});
