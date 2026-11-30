import { MaterialIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Grid,
  Row,
  Screen,
  SkeletonList,
  StatusChip,
  Text,
} from '@/components/ui';
import {
  useExposedPatients,
  useFailedCycles,
  type FailedCycle,
} from '@/features/dashboard/hooks/useDashboard';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTranslation } from '@/i18n';
import { color, space, touchTarget } from '@/theme/tokens';

/**
 * Sanitary recall.
 *
 * A biological indicator needs incubation, so a load can be declared
 * non-conforming hours after its trays were used on patients. This screen
 * answers the only question that then matters: who was exposed, and to which
 * tray.
 *
 * Exposure is bounded by the tray's next sterilisation — counting every later
 * use would return hundreds of patients who were exposed to a subsequent,
 * perfectly valid cycle, and a list that wide is one nobody can act on.
 */
export default function TracabiliteScreen() {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string | null>(null);
  // L'agent voit les cycles et leurs boîtes, jamais les patients (RLS) : la
  // liste vide ne doit pas se lire « personne n'a été exposé ».
  const { role } = useAuth();
  const horsSoins = role === 'agent_sterilisation';

  const { data: cycles, isPending, isError, refetch } = useFailedCycles();
  const { data: exposed, isPending: exposedPending, isError: exposedError } = useExposedPatients(selected);

  return (
    <Screen>
      <Text variant="headlineMd" tone="onSurface">{t('recallTitle')}</Text>
      <Text variant="bodyMd" tone="onSurfaceVariant">{t('recallIntro')}</Text>

      {isPending ? (
        <SkeletonList rows={3} />
      ) : isError ? (
        <Card>
          <Text variant="bodyMd" tone="error" role="alert">{t('stateError')}</Text>
          <Button label={t('actionRetry')} variant="secondary" onPress={() => void refetch()} />
        </Card>
      ) : (cycles ?? []).length === 0 ? (
        <Card>
          <Text variant="bodyMd" tone="onSurfaceVariant">{t('recallNoFailure')}</Text>
        </Card>
      ) : (
        <Grid minColumnWidth={320}>
          {(cycles ?? []).map((c) => (
            <CycleCard
              key={c.cycle_id}
              cycle={c}
              selected={selected === c.cycle_id}
              onSelect={() => setSelected(selected === c.cycle_id ? null : c.cycle_id)}
            />
          ))}
        </Grid>
      )}

      {selected ? (
        <Card accent="error" style={styles.gap}>
          <Text variant="titleMd" tone="onSurface">{t('recallExposed')}</Text>
          <Text variant="labelSm" tone="onSurfaceVariant">{t('recallWindow')}</Text>

          {horsSoins ? (
            <Text variant="bodyMd" tone="onSurfaceVariant">{t('tracePatientsHidden')}</Text>
          ) : exposedPending ? (
            <SkeletonList rows={3} />
          ) : exposedError ? (
            <Text variant="bodyMd" tone="error" role="alert">{t('stateError')}</Text>
          ) : (exposed ?? []).length === 0 ? (
            <Text variant="bodyMd" tone="onSurfaceVariant">{t('stateEmpty')}</Text>
          ) : (
            (exposed ?? []).map((p, i) => (
              <Row key={`${p.intervention_id}-${p.boite_code}-${i}`} style={styles.patientRow}>
                <MaterialIcons name="person" size={20} color={color.error} />
                <View style={styles.flex}>
                  <Text variant="bodyLg" tone="onSurface" numberOfLines={1}>
                    {p.nom.toUpperCase()} {p.prenom}
                  </Text>
                  {/* The tray is named, not only the patient: a recall needs to
                      say what they were exposed to, not merely that they were. */}
                  <Text variant="monoData" tone="onSurfaceVariant">
                    {p.mrn} · {p.boite_code} ·{' '}
                    {new Date(p.date_intervention).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' })}
                  </Text>
                </View>
              </Row>
            ))
          )}
        </Card>
      ) : null}
    </Screen>
  );
}

function CycleCard({
  cycle,
  selected,
  onSelect,
}: {
  cycle: FailedCycle;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Pressable accessibilityRole="button" onPress={onSelect} style={styles.flex}>
      <Card accent={selected ? 'error' : null} style={styles.card}>
        <Row style={styles.headRow}>
          <Text variant="titleMd" tone="onSurface">{cycle.autoclave}</Text>
          <StatusChip label={t('recallFailed')} tone="danger" glyph="✕" />
        </Row>
        <Text variant="monoData" tone="onSurfaceVariant">
          {new Date(cycle.debut).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis' })}
        </Text>

        <Row style={styles.indicators}>
          <StatusChip
            label={`${t('recallPhysico')} ${cycle.physico ? '✓' : '✕'}`}
            tone={cycle.physico ? 'success' : 'danger'}
          />
          <StatusChip
            label={`${t('recallBio')} ${cycle.biologique ? '✓' : '✕'}`}
            tone={cycle.biologique ? 'success' : 'danger'}
          />
        </Row>

        <Row style={styles.counts}>
          <View style={styles.flex}>
            <Text variant="labelSm" tone="onSurfaceVariant">{t('recallTrays').toUpperCase()}</Text>
            <Text variant="monoData" tone="onSurface" style={styles.big}>{cycle.boites}</Text>
          </View>
          <View style={styles.flex}>
            <Text variant="labelSm" tone="onSurfaceVariant">{t('recallExposed').toUpperCase()}</Text>
            <Text variant="monoData" style={[styles.big, { color: color.error }]}>
              {cycle.cas_exposes}
            </Text>
          </View>
        </Row>

        <Text variant="labelSm" tone="primary">
          {selected ? '▾' : '▸'} {t('recallShowPatients')}
        </Text>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.sm },
  card: { gap: space.xs, height: '100%' },
  headRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  indicators: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  counts: { flexDirection: 'row', gap: space.md, marginTop: space.xs },
  big: { fontSize: 26, lineHeight: 32 },
  patientRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
});
