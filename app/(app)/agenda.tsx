import { useRouter } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Grid,
  Row,
  SkeletonList,
  StatusChip,
  Text,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { VigilancesCard } from '@/features/interventions/components/Carnet';
import { InterventionStatusChip } from '@/features/interventions/components/InterventionStatusChip';
import { useInterventionsDuJour } from '@/features/interventions/hooks/useInterventions';
import { formatPatientAge, nomCourt, nomSalle, type Intervention } from '@/features/interventions/types';
import { durationModelMetrics, predictDuration } from '@/features/scheduling/duration';
import { useTranslation } from '@/i18n';
import { space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

/**
 * The surgeon's day.
 *
 * Each case shows a predicted duration beside the catalogue estimate it is
 * meant to replace, so the surgeon sees both and judges. The model's measured
 * error sits at the top rather than in a report: a number offered without its
 * accuracy invites more confidence than it has earned.
 */
export default function AgendaScreen() {
  const { t } = useTranslation();
  const { gutter } = useTheme();
  const router = useRouter();
  const { data, isPending, isError, refetch, isRefetching } = useInterventionsDuJour();

  const { profile } = useAuth();

  // Carnet du 19/09 : le chirurgien voit SON programme — patient, salle, heure,
  // instrumentiste. Les actes de ses confrères n'ont rien à faire sur son écran.
  const upcoming = (data ?? []).filter(
    (i) => i.statut !== 'annulee' && (!profile || i.chirurgien_id === profile.id),
  );

  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={{ padding: gutter, gap: space.md }}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
    >
      <Text variant="headlineMd" tone="onSurface">{t('navAgenda')}</Text>
      <VigilancesCard />
      <Text variant="labelSm" tone="onSurfaceVariant">{t('interMonProgramme').toUpperCase()}</Text>

      <Card style={styles.quality}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('agendaAdvisory')}</Text>
        <Text variant="monoData" tone="onSurface">
          {t('agendaModelQuality', {
            mae: durationModelMetrics.mae_model_min,
            baseline: durationModelMetrics.mae_baseline_min,
          })}
        </Text>
      </Card>

      {isPending ? (
        <SkeletonList rows={4} />
      ) : isError ? (
        <View style={styles.centered}>
          <Text variant="bodyMd" tone="error">{t('stateError')}</Text>
          <Button label={t('actionRetry')} variant="secondary" onPress={() => void refetch()} />
        </View>
      ) : upcoming.length === 0 ? (
        <View style={styles.centered}>
          <Text variant="bodyMd" tone="onSurfaceVariant">{t('interNoneToday')}</Text>
        </View>
      ) : (
        <Grid minColumnWidth={360}>
          {upcoming.map((item) => (
            <AgendaCard
              key={item.id}
              intervention={item}
              onPress={() => router.push(`/interventions/${item.id}` as never)}
            />
          ))}
        </Grid>
      )}
    </ScrollView>
  );
}

function AgendaCard({
  intervention,
  onPress,
}: {
  intervention: Intervention;
  onPress: () => void;
}) {
  const { t } = useTranslation();

  const prediction = predictDuration({
    acteCode: intervention.acte.code,
    // The surgeon matters: the model learned a per-operator factor spanning
    // x0.85 to x1.19, which is a difference of nearly an hour on a long case.
    // Passing null would throw that away and predict a generic surgeon.
    surgeonId: intervention.chirurgien_id,
    scoreAsa: intervention.score_asa,
    urgence: intervention.urgence,
  });

  const age = formatPatientAge(intervention.patient.date_naissance);

  return (
    <Card accent={intervention.urgence ? 'error' : null} style={styles.card}>
      {/* L'ordre du carnet : nom du patient, salle, heure, instrumentiste. */}
      <Row style={styles.headRow}>
        <Text variant="titleMd" tone="onSurface" numberOfLines={1} style={styles.flex}>
          {intervention.patient.nom.toUpperCase()} {intervention.patient.prenom}
        </Text>
        <InterventionStatusChip statut={intervention.statut} />
      </Row>
      <Text variant="monoData" tone="onSurface">
        {intervention.salle ? `${nomSalle(intervention.salle)}  ·  ` : ''}
        {new Date(intervention.date_prevue).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis',
          hour: '2-digit',
          minute: '2-digit',
        })}
      </Text>
      <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={1}>
        {t('roleInstrumentiste')} {nomCourt(intervention.instrumentiste)} · {t('rolePanseur')}{' '}
        {nomCourt(intervention.panseur)}
      </Text>
      <Text variant="bodyMd" tone="onSurfaceVariant" numberOfLines={2}>
        {intervention.acte.libelle}
      </Text>

      <Row style={styles.metaRow}>
        {intervention.urgence ? (
          <StatusChip label={t('interUrgent')} tone="danger" glyph="!" />
        ) : null}
        {intervention.patient.allergies.length > 0 ? (
          <StatusChip label={intervention.patient.allergies.join(' · ')} tone="warning" glyph="!" />
        ) : null}
      </Row>

      <Row style={styles.durations}>
        <View style={styles.flex}>
          <Text variant="labelSm" tone="onSurfaceVariant">
            {t('agendaPredicted').toUpperCase()}
          </Text>
          {prediction ? (
            <Text variant="monoData" tone="primary" style={styles.big}>
              {Math.round(prediction.minutes)} min
            </Text>
          ) : (
            // Saying nothing beats inventing a number for a procedure the model
            // has never seen.
            <Text variant="labelSm" tone="onSurfaceVariant">{t('agendaNoPrediction')}</Text>
          )}
        </View>
        <View style={styles.flex}>
          <Text variant="labelSm" tone="onSurfaceVariant">
            {t('agendaCatalogue').toUpperCase()}
          </Text>
          <Text variant="monoData" tone="onSurfaceVariant" style={styles.big}>
            {intervention.acte.duree_estimee_min ?? '—'} min
          </Text>
        </View>
      </Row>

      {prediction ? (
        // Why this number: the multipliers that produced it. A prediction a
        // surgeon cannot interrogate is one they will rightly ignore.
        <Text variant="labelSm" tone="onSurfaceVariant">
          {t('agendaFactors')}:{' '}
          {prediction.factors
            .filter((f) => Math.abs(f.multiplier - 1) > 0.005)
            .map((f) => `${f.label} ×${f.multiplier.toFixed(2)}`)
            .join('  ·  ') || '—'}
        </Text>
      ) : null}

      <Text variant="labelSm" tone="onSurfaceVariant">
        {intervention.patient.mrn}
        {age !== null ? `  ·  ${t('interPatientAge', { age })}` : ''}
        {intervention.score_asa ? `  ·  ${t('interAsa')} ${intervention.score_asa}` : ''}
      </Text>

      <Button label={t('preopIdentity')} variant="secondary" block onPress={onPress} />
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  centered: { alignItems: 'center', gap: space.md, padding: space.xl },
  quality: { gap: space.xs },
  card: { gap: space.xs, height: '100%' },
  headRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  durations: { flexDirection: 'row', gap: space.md, marginTop: space.xs },
  big: { fontSize: 22, lineHeight: 28 },
});
