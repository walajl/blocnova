import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Input, Screen, SkeletonList, SplitView, StatusChip, Text } from '@/components/ui';
import {
  useAutoclaves,
  useBoites,
  useCloturerCycle,
  useCycles,
  useDemarrerCycle,
} from '@/features/sterilisation/hooks/useSterilisation';
import type { CycleAutoclave } from '@/features/sterilisation/types';
import { useTranslation } from '@/i18n';
import { color, space, touchTarget } from '@/theme/tokens';

export default function CyclesScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  const { data: cycles, isPending } = useCycles();
  const { data: autoclaves } = useAutoclaves();
  const { data: boites } = useBoites();
  const demarrer = useDemarrerCycle();

  const [autoclaveId, setAutoclaveId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Le manuel confie le temps de cycle à l'instrumentiste : sans champ, la
  // consigne n'a nulle part où s'écrire.
  const [dureeMin, setDureeMin] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Only trays released by a complete pre-sterilisation check may be loaded.
  // The database refuses the rest; offering them here would only produce a
  // rejection the operator has to interpret.
  const ready = useMemo(() => (boites ?? []).filter((b) => b.statut === 'a_steriliser'), [boites]);
  const running = useMemo(() => (cycles ?? []).filter((c) => c.statut === 'en_cours'), [cycles]);
  const past = useMemo(() => (cycles ?? []).filter((c) => c.statut !== 'en_cours'), [cycles]);

  async function start() {
    setError(null);
    if (!autoclaveId || selected.size === 0) return;
    try {
      const parsed = Number.parseInt(dureeMin, 10);
      await demarrer.mutateAsync({
        autoclaveId,
        boiteIds: [...selected],
        // Vide vaut « non renseigné », pas zéro : la contrainte en base
        // refuse une durée nulle ou négative.
        dureeMin: Number.isFinite(parsed) && parsed > 0 ? parsed : null,
      });
      setSelected(new Set());
      setDureeMin('');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('stateError'));
    }
  }

  const startPanel = (
    <Card style={styles.section}>
        <Text variant="titleMd" tone="onSurface">
          {t('sterilStartCycle')}
        </Text>

        <Text variant="labelSm" tone="onSurfaceVariant">
          {t('sterilAutoclave').toUpperCase()}
        </Text>
        <View style={styles.chips}>
          {(autoclaves ?? []).map((a) => (
            <Button
              key={a.id}
              label={a.code}
              variant={autoclaveId === a.id ? 'primary' : 'secondary'}
              onPress={() => setAutoclaveId(a.id)}
            />
          ))}
        </View>

        <Input
          label={t('sterilCycleDuration')}
          placeholder="134"
          icon="timer"
          mono
          keyboardType="number-pad"
          value={dureeMin}
          onChangeText={setDureeMin}
          editable={!demarrer.isPending}
        />

        <Text variant="labelSm" tone="onSurfaceVariant">
          {t('sterilSelectTrays').toUpperCase()}
        </Text>
        {ready.length === 0 ? (
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('sterilNoTraysReady')}
          </Text>
        ) : (
          ready.map((b) => {
            const on = selected.has(b.id);
            return (
              <Pressable
                key={b.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (next.has(b.id)) next.delete(b.id);
                    else next.add(b.id);
                    return next;
                  })
                }
                style={styles.trayRow}
              >
                <MaterialIcons
                  name={on ? 'check-box' : 'check-box-outline-blank'}
                  size={24}
                  color={on ? color.primary : color.outline}
                />
                <Text variant="monoData" tone="onSurfaceVariant">
                  {b.code}
                </Text>
                <Text variant="bodyMd" tone="onSurface" numberOfLines={1} style={styles.flex}>
                  {b.libelle}
                </Text>
              </Pressable>
            );
          })
        )}

        {error ? (
          <Text variant="bodyMd" tone="error">
            {error}
          </Text>
        ) : null}

      <Button
        label={t('sterilStartCycle')}
        block
        loading={demarrer.isPending}
        disabled={!autoclaveId || selected.size === 0}
        onPress={() => void start()}
      />
    </Card>
  );

  const history = (
    <>
      <Text variant="titleMd" tone="onSurface">
        {t('sterilCycles')}
      </Text>
      {isPending ? (
        <SkeletonList rows={3} />
      ) : past.length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('stateEmpty')}
        </Text>
      ) : (
        past.map((cycle) => <PastCycle key={cycle.id} cycle={cycle} />)
      )}
    </>
  );

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
        <MaterialIcons name="arrow-back" size={20} color={color.onSurfaceVariant} />
        <Text variant="labelSm" tone="onSurfaceVariant">
          {t('actionBack').toUpperCase()}
        </Text>
      </Pressable>

      <Text variant="headlineMd" tone="onSurface">
        {t('sterilCycles')}
      </Text>

      {/* A running cycle spans the full width above the split: it is the thing
          demanding attention, and its two indicator toggles are the only action
          that matters while a load is in the autoclave. */}
      {running.map((cycle) => (
        <RunningCycle key={cycle.id} cycle={cycle} />
      ))}

      <SplitView primary={startPanel} secondary={history} />
    </Screen>
  );
}

/** A cycle awaiting its two releases. */
function RunningCycle({ cycle }: { cycle: CycleAutoclave }) {
  const { t } = useTranslation();
  const cloturer = useCloturerCycle();
  const [physico, setPhysico] = useState(false);
  const [bio, setBio] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function close() {
    setError(null);
    try {
      await cloturer.mutateAsync({ cycleId: cycle.id, physicoChimique: physico, biologique: bio });
    } catch (e) {
      setError(e instanceof Error ? e.message : t('stateError'));
    }
  }

  return (
    <Card accent="primary" style={styles.section}>
      <View style={styles.rowBetween}>
        <Text variant="titleMd" tone="onSurface">
          {t('sterilCloseCycle')}
        </Text>
        <StatusChip label={t('sterilCycleRunning')} tone="info" glyph="↻" />
      </View>
      <Text variant="monoData" tone="onSurfaceVariant">
        {new Date(cycle.debut).toLocaleString('fr-FR')}
      </Text>

      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('sterilIndicatorHelp')}
      </Text>

      <Toggle label={t('sterilIndicatorPhysico')} value={physico} onToggle={() => setPhysico((v) => !v)} />
      <Toggle label={t('sterilIndicatorBio')} value={bio} onToggle={() => setBio((v) => !v)} />

      {error ? (
        <Text variant="bodyMd" tone="error">
          {error}
        </Text>
      ) : null}

      {/* Deliberately enabled even when an indicator failed: recording a failure
          is a required action, not an error state. The database decides what
          the result means for the trays. */}
      <Button
        label={t('sterilCloseCycle')}
        block
        variant={physico && bio ? 'primary' : 'danger'}
        loading={cloturer.isPending}
        onPress={() => void close()}
      />
    </Card>
  );
}

function PastCycle({ cycle }: { cycle: CycleAutoclave }) {
  const { t } = useTranslation();
  const ok = cycle.statut === 'termine';

  return (
    <Card style={styles.pastRow}>
      <View style={styles.flex}>
        <Text variant="monoData" tone="onSurfaceVariant">
          {new Date(cycle.debut).toLocaleString('fr-FR')}
        </Text>
        <View style={styles.chips}>
          <StatusChip
            label={ok ? t('sterilCycleDone') : t('sterilCycleFailed')}
            tone={ok ? 'success' : 'danger'}
            glyph={ok ? '✓' : '✕'}
          />
        </View>
      </View>
    </Card>
  );
}

function Toggle({ label, value, onToggle }: { label: string; value: boolean; onToggle: () => void }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      onPress={onToggle}
      style={styles.toggle}
    >
      <MaterialIcons
        name={value ? 'check-circle' : 'radio-button-unchecked'}
        size={24}
        color={value ? color.primary : color.outline}
      />
      <Text variant="bodyLg" tone="onSurface" style={styles.flex}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.sm, padding: space.md },
  back: { alignItems: 'center', flexDirection: 'row', gap: space.xs, paddingVertical: space.xs },
  section: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  trayRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  toggle: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  rowBetween: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  pastRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
});
