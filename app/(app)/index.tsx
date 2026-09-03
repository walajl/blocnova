import { Redirect, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Grid, Screen, SkeletonList, Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTelemetry } from '@/features/dashboard/hooks/useDashboard';
import { landingRouteForRole } from '@/features/navigation/routes';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, space } from '@/theme/tokens';

export default function DashboardScreen() {
  const { role, profile, session, initialising } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  const { data, isPending } = useTelemetry();

  // Wait for the profile before routing. Deciding while role is still null
  // sends everyone to the fallback destination regardless of who they are.
  if (initialising || (session && !profile)) return null;

  const landing = landingRouteForRole(role);
  if (landing !== '/') return <Redirect href={landing as never} />;

  const tiles: { key: TranslationKey; value: number; tone?: 'warn' | 'good' | 'bad' }[] = data
    ? [
        { key: 'dashToday', value: data.interventions_jour },
        { key: 'dashRunning', value: data.interventions_en_cours, tone: 'warn' },
        { key: 'dashDone', value: data.interventions_terminees, tone: 'good' },
        { key: 'dashCancelled', value: data.interventions_annulees },
        { key: 'dashRooms', value: data.salles_occupees },
        { key: 'dashCycles', value: data.cycles_en_cours },
        { key: 'dashSterile', value: data.boites_steriles, tone: 'good' },
        // Expired trays still read "sterile" in the column but cannot be used.
        // That gap is exactly what a CSSD needs surfaced.
        { key: 'dashExpired', value: data.boites_perimees, tone: 'bad' },
        { key: 'dashAlerts', value: data.alertes_ouvertes, tone: data.alertes_ouvertes > 0 ? 'bad' : undefined },
      ]
    : [];

  return (
    <Screen>
      <Text variant="headlineMd" tone="onSurface">{t('navDashboard')}</Text>

      {isPending ? (
        <SkeletonList rows={3} />
      ) : (
        <Grid minColumnWidth={210}>
          {tiles.map((tile) => (
            <Card key={tile.key} style={styles.tile}>
              <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={2}>
                {t(tile.key).toUpperCase()}
              </Text>
              {/* Large monospace so the board reads from across a room. */}
              <Text
                variant="monoData"
                style={[
                  styles.value,
                  tile.tone === 'warn' && { color: color.warning },
                  tile.tone === 'good' && { color: color.primary },
                  tile.tone === 'bad' && { color: color.error },
                ]}
              >
                {tile.value}
              </Text>
            </Card>
          ))}
        </Grid>
      )}

      <View style={styles.actions}>
        <Button
          label={t('recallTitle')}
          variant="secondary"
          onPress={() => router.push('/tracabilite' as never)}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tile: { gap: space.xs, height: '100%' },
  value: { fontSize: 40, lineHeight: 48 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
