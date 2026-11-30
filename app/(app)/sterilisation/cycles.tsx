import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Input,
  Row,
  Screen,
  SkeletonList,
  SplitView,
  StatusChip,
  Text,
  useRowDirection,
} from '@/components/ui';
import {
  useAutoclaves,
  useBoites,
  useCloturerCycle,
  useCycles,
  useDemarrerCycle,
} from '@/features/sterilisation/hooks/useSterilisation';
import type { CycleAutoclave } from '@/features/sterilisation/types';
import { TracesCycle } from '@/features/documents/TracesCycle';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { useCloturerAttenteBi, useLireIndicateur } from '@/features/qualite/qualite';
import { useTranslation } from '@/i18n';
import { color, space, touchTarget } from '@/theme/tokens';

export default function CyclesScreen() {
  const { role } = useAuth();
  const rowDirection = useRowDirection();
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

  /**
   * La durée saisie, ou une raison de refuser.
   *
   * `parseInt` s'arrêtait au premier caractère non numérique : « 13 min »
   * devenait 13, « 1h30 » devenait 1, et un zéro ou une saisie illisible
   * repartait en `null` — c'est-à-dire « non renseignée » — pendant que le
   * bouton restait actif. L'agent croyait avoir programmé un temps de cycle et
   * le cycle s'ouvrait sans. Pour un paramètre de stérilisation, une valeur
   * fausse acceptée en silence est le pire des trois cas.
   */
  const duree = useMemo(() => {
    const brut = dureeMin.trim();
    if (brut === '') return { valeur: null as number | null, erreur: null as string | null };
    if (!/^\d+$/.test(brut)) return { valeur: null, erreur: t('sterilCycleDurationInvalid') };
    const n = Number(brut);
    if (n <= 0 || n > 600) return { valeur: null, erreur: t('sterilCycleDurationRange') };
    return { valeur: n, erreur: null };
  }, [dureeMin, t]);

  async function start() {
    setError(null);
    if (!autoclaveId || selected.size === 0 || duree.erreur) return;
    try {
      await demarrer.mutateAsync({
        autoclaveId,
        boiteIds: [...selected],
        // Vide vaut « non renseigné », pas zéro : la contrainte en base
        // refuse une durée nulle ou négative.
        dureeMin: duree.valeur,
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
        <Row style={styles.chips}>
          {(autoclaves ?? []).map((a) => (
            <Button
              key={a.id}
              label={a.code}
              variant={autoclaveId === a.id ? 'primary' : 'secondary'}
              onPress={() => setAutoclaveId(a.id)}
            />
          ))}
        </Row>

        <Input
          label={t('sterilCycleDuration')}
          placeholder="134"
          icon="timer"
          mono
          keyboardType="number-pad"
          value={dureeMin}
          onChangeText={setDureeMin}
          editable={!demarrer.isPending}
          error={duree.erreur}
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
                aria-checked={on}
                onPress={() =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (next.has(b.id)) next.delete(b.id);
                    else next.add(b.id);
                    return next;
                  })
                }
                style={[styles.trayRow, rowDirection]}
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
        disabled={!autoclaveId || selected.size === 0 || !!duree.erreur}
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
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={[styles.back, rowDirection]}>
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
      {/* Le chef de service suit les cycles sans les conduire : il voit un cycle
          en cours, l'historique, et aucun geste que la base lui refuserait. */}
      {running.map((cycle) => (
        <RunningCycle key={cycle.id} cycle={cycle} canClose={peut(role, 'composer')} />
      ))}

      {peut(role, 'steriliser') ? <SplitView primary={startPanel} secondary={history} /> : history}
    </Screen>
  );
}

/** A cycle awaiting its two releases. */
function RunningCycle({ cycle, canClose }: { cycle: CycleAutoclave; canClose: boolean }) {
  const { t } = useTranslation();
  const cloturer = useCloturerCycle();
  const cloturerAttente = useCloturerAttenteBi();
  const [physico, setPhysico] = useState(false);
  const [bio, setBio] = useState(false);
  // L'indicateur biologique incube des heures : on peut clôturer sans lui, la
  // boîte attend alors sa libération, jamais stérile avant la lecture.
  const [attente, setAttente] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function close() {
    setError(null);
    try {
      if (attente) await cloturerAttente.mutateAsync({ cycleId: cycle.id, physico });
      else await cloturer.mutateAsync({ cycleId: cycle.id, physicoChimique: physico, biologique: bio });
    } catch (e) {
      setError(e instanceof Error ? e.message : t('stateError'));
    }
  }

  return (
    <Card accent="primary" style={styles.section}>
      <Row style={styles.rowBetween}>
        <Text variant="titleMd" tone="onSurface">
          {t('sterilCloseCycle')}
        </Text>
        <StatusChip label={t('sterilCycleRunning')} tone="info" glyph="↻" />
      </Row>
      <Text variant="monoData" tone="onSurfaceVariant">
        {new Date(cycle.debut).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis' })}
        {cycle.duree_min ? ` · ${cycle.duree_min} min` : ''}
      </Text>

      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('sterilIndicatorHelp')}
      </Text>

      {canClose ? (
        <>
          <Toggle label={t('sterilIndicatorPhysico')} value={physico} onToggle={() => setPhysico((v) => !v)} />
          <Toggle label={t('biPending')} value={attente} onToggle={() => setAttente((v) => !v)} />
          {attente ? null : <Toggle label={t('sterilIndicatorBio')} value={bio} onToggle={() => setBio((v) => !v)} />}
        </>
      ) : null}

      {error ? (
        <Text variant="bodyMd" tone="error">
          {error}
        </Text>
      ) : null}

      {/* Deliberately enabled even when an indicator failed: recording a failure
          is a required action, not an error state. The database decides what
          the result means for the trays. */}
      {canClose ? (
        <Button
          label={t('sterilCloseCycle')}
          block
          variant={physico && (bio || attente) ? 'primary' : 'danger'}
          loading={cloturer.isPending || cloturerAttente.isPending}
          onPress={() => void close()}
        />
      ) : null}
    </Card>
  );
}

function PastCycle({ cycle }: { cycle: CycleAutoclave }) {
  const rowDirection = useRowDirection();
  const { t } = useTranslation();
  const ok = cycle.statut === 'termine';

  return (
    <Card style={[styles.pastRow, rowDirection]}>
      <View style={styles.flex}>
        <Text variant="monoData" tone="onSurfaceVariant">
          {new Date(cycle.debut).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis' })}
          {cycle.duree_min ? ` · ${cycle.duree_min} min` : ''}
        </Text>
        <Row style={styles.chips}>
          {cycle.bi_statut === 'en_attente' ? (
            <StatusChip label={t('biPendingChip')} tone="warning" glyph="⧗" />
          ) : (
            <StatusChip
              label={ok ? t('sterilCycleDone') : t('sterilCycleFailed')}
              tone={ok ? 'success' : 'danger'}
              glyph={ok ? '✓' : '✕'}
            />
          )}
        </Row>
        {cycle.bi_statut === 'en_attente' ? <LireIndicateur cycleId={cycle.id} /> : null}
        <TracesCycle cycleId={cycle.id} />
      </View>
    </Card>
  );
}

/** La lecture de l'indicateur, une seule fois : elle libère les boîtes ou les renvoie au retraitement. */
function LireIndicateur({ cycleId }: { cycleId: string }) {
  const { t } = useTranslation();
  const { role } = useAuth();
  const lire = useLireIndicateur();
  const rowDirection = useRowDirection();
  const [erreur, setErreur] = useState<string | null>(null);
  if (!peut(role, 'liberer')) return null;
  const lecture = async (conforme: boolean) => {
    setErreur(null);
    try {
      await lire.mutateAsync({ cycleId, conforme });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    }
  };
  return (
    <View style={styles.section}>
      <Text variant="bodyMd" tone="onSurfaceVariant">{t('biReadIntro')}</Text>
      <Row style={[styles.chips, rowDirection]}>
        <Button label={t('biConform')} loading={lire.isPending} onPress={() => void lecture(true)} />
        <Button label={t('biNotConform')} variant="danger" loading={lire.isPending} onPress={() => void lecture(false)} />
      </Row>
      {erreur ? <Text variant="bodyMd" tone="error">{erreur}</Text> : null}
    </View>
  );
}

function Toggle({ label, value, onToggle }: { label: string; value: boolean; onToggle: () => void }) {
  const rowDirection = useRowDirection();
  return (
    <Pressable
      accessibilityRole="switch"
      aria-checked={value}
      accessibilityLabel={label}
      onPress={onToggle}
      style={[styles.toggle, rowDirection]}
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
