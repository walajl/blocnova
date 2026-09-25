import { Redirect, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Grid,
  MiniBars,
  Row,
  Screen,
  SkeletonList,
  Text,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useStatistiques, useTelemetry } from '@/features/dashboard/hooks/useDashboard';
import { RemarqueCard, VigilancesCard } from '@/features/interventions/components/Carnet';
import { ProgrammeDuJour } from '@/features/interventions/components/ProgrammeDuJour';
import { useInterventionsDuJour } from '@/features/interventions/hooks/useInterventions';
import { landingRouteForRole } from '@/features/navigation/routes';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, space } from '@/theme/tokens';

export default function DashboardScreen() {
  const { role, profile, session, initialising } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  const { data, isPending } = useTelemetry();
  const { data: stats } = useStatistiques();
  const { data: programme } = useInterventionsDuJour();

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
        // §8 of the manual names these two by tray, not by cycle: one cycle
        // carries several trays, and a tray can wait between cycles.
        { key: 'dashInSterilisation', value: data.boites_en_sterilisation },
        { key: 'dashInUse', value: data.boites_utilisees },
        { key: 'dashSterile', value: data.boites_steriles, tone: 'good' },
        // Expired trays still read "sterile" in the column but cannot be used.
        // That gap is exactly what a CSSD needs surfaced.
        { key: 'dashExpired', value: data.boites_perimees, tone: 'bad' },
        { key: 'dashAlerts', value: data.alertes_ouvertes, tone: data.alertes_ouvertes > 0 ? 'bad' : undefined },
        // The manual asks for the three signals separately, not one total.
        { key: 'dashSignalProblem', value: data.signal_probleme, tone: data.signal_probleme > 0 ? 'warn' : undefined },
        { key: 'dashSignalSurgeon', value: data.signal_alerte_chirurgien, tone: data.signal_alerte_chirurgien > 0 ? 'bad' : undefined },
        { key: 'dashSignalCancelled', value: data.signal_acte_annule },
      ]
    : [];

  return (
    <Screen>
      <Text variant="headlineMd" tone="onSurface">{t('navDashboard')}</Text>
      <VigilancesCard />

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

      {/* Carnet du 19/09 : le chef de service et le surveillant voient tout le
          programme — acte, heure, salle, chirurgien, instrumentiste. */}
      <Text variant="labelSm" tone="onSurfaceVariant">{t('dashProgramme').toUpperCase()}</Text>
      {programme ? <ProgrammeDuJour interventions={programme} /> : <SkeletonList rows={3} />}

      {/* Counters say what is happening now. These two say whether the block is
          running well and whether the duration model is worth trusting — the
          questions a chef de service and an evaluator actually arrive with, and
          the figures the report quotes. They were only ever in the report. */}
      {stats ? (
        <Grid minColumnWidth={320}>
          <Card style={styles.panel}>
            <Text variant="labelSm" tone="onSurfaceVariant">
              {t('dashActivity').toUpperCase()}
            </Text>
            <MiniBars
              data={stats.activite.map((d) => ({ label: d.jour, value: d.cas }))}
              formatLabel={(iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7)}
            />
            <Text variant="labelSm" tone="onSurfaceVariant">
              {t('dashActivityCases')}
            </Text>
          </Card>

          <Card style={styles.panel}>
            <Text variant="labelSm" tone="onSurfaceVariant">
              {t('dashModel').toUpperCase()}
            </Text>
            {/* A hero figure, not a one-bar chart: it is a single number. */}
            <Row style={styles.heroRow}>
              <Text variant="monoData" style={styles.hero}>
                {stats.prediction_ecart_min ?? '—'}
              </Text>
              <Text variant="bodyLg" tone="onSurfaceVariant">{t('dashMinutes')}</Text>
            </Row>
            <Text variant="bodyMd" tone="onSurface">{t('dashModelError')}</Text>
            <Text variant="labelSm" tone="onSurfaceVariant">
              {t('dashModelBasis', { n: stats.prediction_n ?? 0 })}
            </Text>
            <Row style={styles.statRow}>
              <Stat
                label={t('dashMedianDuration')}
                value={`${stats.duree_mediane_min ?? '—'} ${t('dashMinutes')}`}
              />
              <Stat label={t('dashOccupancy')} value={`${stats.taux_occupation ?? '—'} %`} />
            </Row>
          </Card>
        </Grid>
      ) : null}

      {/* Passation : l'équipe sortante laisse ses remarques à la suivante. */}
      <RemarqueCard interventionId={null} />

      <Row style={styles.actions}>
        <Button
          label={t('recallTitle')}
          variant="secondary"
          onPress={() => router.push('/tracabilite' as never)}
        />
      </Row>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={2}>
        {label.toUpperCase()}
      </Text>
      <Text variant="monoData" tone="onSurface">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { gap: space.xs, height: '100%' },
  value: { fontSize: 40, lineHeight: 48 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  panel: { gap: space.sm, height: '100%' },
  heroRow: { alignItems: 'baseline', flexDirection: 'row', gap: space.xs },
  hero: { color: color.primary, fontSize: 44, lineHeight: 52 },
  statRow: { flexDirection: 'row', gap: space.lg, marginTop: space.xs },
  stat: { flex: 1, gap: 2 },
});
