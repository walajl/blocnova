import { Redirect } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Card, Grid, Screen, StatusChip, Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { landingRouteForRole } from '@/features/navigation/routes';
import { useTranslation } from '@/i18n';
import { space } from '@/theme/tokens';

export default function IndexScreen() {
  const { role, profile, session, initialising } = useAuth();
  const { t } = useTranslation();

  // Wait for the profile before deciding where this user belongs.
  //
  // Routing while `role` is still null sends the landing lookup to its fallback,
  // so every user briefly went to Settings regardless of who they were — an
  // agent de stérilisation signing in landed there instead of Sterilisation.
  // Rendering nothing for a frame is better than routing on information that
  // has not arrived.
  if (initialising || (session && !profile)) {
    return null;
  }

  // Roles without a dashboard land on their first real screen instead. A
  // surgeon opening the app wants today's list, not an overview.
  const landing = landingRouteForRole(role);
  if (landing !== '/') {
    return <Redirect href={landing as never} />;
  }

  return (
    <Screen>
      <Text variant="headlineMd" tone="onSurface">
        {t('navDashboard')}
      </Text>

      <Grid minColumnWidth={300}>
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

        <Card style={styles.card}>
          <Text variant="labelSm" tone="onSurfaceVariant">
            {t('navDashboard').toUpperCase()}
          </Text>
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('modulePendingDetail')}
          </Text>
        </Card>
      </Grid>
    </Screen>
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
  card: { gap: space.xs },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
});
