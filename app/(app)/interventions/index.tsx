import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Grid,
  Row,
  SkeletonList,
  StatusChip,
  Text,
} from '@/components/ui';
import { InterventionStatusChip } from '@/features/interventions/components/InterventionStatusChip';
import { useInterventionsDuJour } from '@/features/interventions/hooks/useInterventions';
import type { Intervention } from '@/features/interventions/types';
import { formatPatientAge } from '@/features/interventions/types';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

export default function InterventionsListScreen() {
  const { t } = useTranslation();
  const { gutter } = useTheme();
  const router = useRouter();
  const { data, isPending, isError, refetch, isRefetching } = useInterventionsDuJour();

  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={{ padding: gutter, gap: space.md }}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
    >
      <Text variant="headlineMd" tone="onSurface">
        {t('interToday')}
      </Text>

      {isPending ? (
        <SkeletonList rows={4} />
      ) : isError ? (
        <View style={styles.centered}>
          <Text variant="bodyMd" tone="error">{t('stateError')}</Text>
          <Button label={t('actionRetry')} variant="secondary" onPress={() => void refetch()} />
        </View>
      ) : (data ?? []).length === 0 ? (
        <View style={styles.centered}>
          <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.centeredText}>
            {t('interNoneToday')}
          </Text>
        </View>
      ) : (
        <Grid minColumnWidth={340}>
          {(data ?? []).map((item) => (
            <InterventionCard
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

function InterventionCard({
  intervention,
  onPress,
}: {
  intervention: Intervention;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const age = formatPatientAge(intervention.patient.date_naissance);
  const hasAllergies = intervention.patient.allergies.length > 0;

  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.fill}>
      <Card accent={intervention.urgence ? 'error' : null} style={styles.card}>
        <Row style={styles.cardHead}>
          {/* Monospace so the scheduled time reads unambiguously at a glance. */}
          <Text variant="monoData" tone="onSurfaceVariant">
            {new Date(intervention.date_prevue).toLocaleTimeString('fr-FR', {
              hour: '2-digit',
              minute: '2-digit',
            })}
            {intervention.salle ? `  ·  ${intervention.salle.code}` : ''}
          </Text>
          <MaterialIcons name="chevron-right" size={20} color={color.onSurfaceVariant} />
        </Row>

        <Text variant="titleMd" tone="onSurface" numberOfLines={2}>
          {intervention.patient.nom.toUpperCase()} {intervention.patient.prenom}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" numberOfLines={2}>
          {intervention.acte.libelle}
        </Text>

        <Row style={styles.cardMeta}>
          <InterventionStatusChip statut={intervention.statut} />
          {intervention.urgence ? (
            <StatusChip label={t('interUrgent')} tone="danger" glyph="!" />
          ) : null}
          {/* Allergies are the field most likely to be scanned in a hurry, so
              they surface on the list rather than only inside the record. */}
          {hasAllergies ? (
            <StatusChip
              label={intervention.patient.allergies.join(' · ')}
              tone="warning"
              glyph="!"
            />
          ) : null}
        </Row>

        <Text variant="labelSm" tone="onSurfaceVariant">
          {intervention.patient.mrn}
          {age !== null ? `  ·  ${t('interPatientAge', { age })}` : ''}
          {intervention.score_asa ? `  ·  ${t('interAsa')} ${intervention.score_asa}` : ''}
        </Text>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', gap: space.md, padding: space.xl },
  centeredText: { textAlign: 'center' },
  card: { gap: space.xs, height: '100%' },
  cardHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  cardMeta: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
