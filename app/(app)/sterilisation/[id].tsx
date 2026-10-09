import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Row,
  Screen,
  SkeletonList,
  SplitView,
  Text,
  useRowDirection,
} from '@/components/ui';
import { BoiteStatusChip } from '@/features/sterilisation/components/BoiteStatusChip';
import { EtiquetteQr } from '@/features/sterilisation/components/EtiquetteQr';
import { HistoriqueBoite } from '@/features/sterilisation/components/HistoriqueBoite';
import {
  useBoite,
  useComposition,
  useVerifierBoite,
} from '@/features/sterilisation/hooks/useSterilisation';
import type { CompositionLine } from '@/features/sterilisation/types';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { useTranslation } from '@/i18n';
import { color, radius, space, touchTarget } from '@/theme/tokens';

/** Observed count per instrument; absent means not yet confirmed. */
type Observed = Record<string, number>;

export default function BoiteDetailScreen() {
  const rowDirection = useRowDirection();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();

  const { data: boite, isPending: boitePending } = useBoite(id);
  const { data: composition, isPending: compoPending } = useComposition(id);
  const verifier = useVerifierBoite();

  const [observed, setObserved] = useState<Observed>({});
  const [error, setError] = useState<string | null>(null);

  const lines = composition ?? [];
  const remaining = useMemo(
    () => lines.filter((l) => (observed[l.instrument_id] ?? -1) < l.quantite_attendue).length,
    [lines, observed],
  );

  const { role } = useAuth();
  const canVerify =
    peut(role, 'steriliser') &&
    (boite?.statut === 'en_composition' || boite?.statut === 'a_steriliser');

  function toggle(line: CompositionLine) {
    setError(null);
    setObserved((prev) => {
      const next = { ...prev };
      if (next[line.instrument_id] === undefined) {
        // Confirming records the expected count; the stepper is for the case
        // where reality differs.
        next[line.instrument_id] = line.quantite_attendue;
      } else {
        delete next[line.instrument_id];
      }
      return next;
    });
  }

  function adjust(line: CompositionLine, delta: number) {
    setError(null);
    setObserved((prev) => ({
      ...prev,
      [line.instrument_id]: Math.max(0, (prev[line.instrument_id] ?? line.quantite_attendue) + delta),
    }));
  }

  async function submit() {
    setError(null);
    try {
      await verifier.mutateAsync({
        boiteId: id,
        phase: 'avant_sterilisation',
        lignes: lines.map((l) => ({
          instrument_id: l.instrument_id,
          present: (observed[l.instrument_id] ?? 0) > 0,
          quantite_constatee: observed[l.instrument_id] ?? 0,
        })),
      });
      router.back();
    } catch (e) {
      // The server refuses an incomplete matrix and names what is missing.
      // Surfacing its message beats a generic failure: the operator needs to
      // know which instrument to go and find.
      setError(e instanceof Error ? e.message : t('stateError'));
    }
  }

  if (boitePending || compoPending) {
    return (
      <Screen>
        <SkeletonList rows={5} />
      </Screen>
    );
  }

  if (!boite) {
    return (
      <Screen>
        <Text variant="bodyMd" tone="error">
          {t('stateError')}
        </Text>
        <Button label={t('actionBack')} variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  const facts = (
    <>
      <Card accent={boite.statut === 'contamine' ? 'error' : 'primary'} style={styles.gap}>
        <Text variant="monoData" tone="onSurfaceVariant">
          {boite.code}
        </Text>
        <Text variant="headlineMd" tone="onSurface">
          {boite.libelle}
        </Text>
        <BoiteStatusChip boite={boite} />

        <Row style={styles.facts}>
          <Fact label={t('sterilCycleCount')} value={String(boite.cycle_count)} />
          <Fact label={t('sterilSterilisedOn')} value={formatDate(boite.date_sterilisation)} />
          <Fact label={t('sterilExpiresOn')} value={formatDate(boite.date_expiration)} />
        </Row>
      </Card>

      {/* Carnet : à chaque boîte, qui l'a stérilisée, à chaque fois. */}
      <HistoriqueBoite boiteId={boite.id} />

      {/* Ceux qui composent les boîtes impriment leur étiquette. */}
      {peut(role, 'composer') ? (
        <EtiquetteQr secret={boite.qr_hash} code={boite.code} libelle={boite.libelle} />
      ) : null}

      {error ? (
        <Card style={styles.errorCard}>
          <Row style={styles.errorRow}>
            <MaterialIcons name="error-outline" size={18} color={color.onErrorContainer} />
            <Text variant="bodyMd" style={styles.errorText}>
              {error}
            </Text>
          </Row>
        </Card>
      ) : null}

      {canVerify ? (
        <View style={styles.gap}>
          {remaining > 0 ? (
            <Text variant="labelSm" tone="onSurfaceVariant">
              {t('sterilVerifyRemaining', { count: remaining })}
            </Text>
          ) : null}
          <Button
            label={t('sterilVerifyValidate')}
            block
            loading={verifier.isPending}
            // Disabled while incomplete, but the database refuses it regardless.
            // The button is guidance; the RPC is the control.
            disabled={remaining > 0}
            onPress={() => void submit()}
          />
        </View>
      ) : null}
    </>
  );

  const matrix = (
    <>
      <View>
        <Text variant="titleMd" tone="onSurface">
          {t('sterilVerify')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('sterilVerifyIntro')}
        </Text>
      </View>

      {lines.map((line) => {
        const value = observed[line.instrument_id];
        const confirmed = value !== undefined && value >= line.quantite_attendue;
        const short = value !== undefined && value < line.quantite_attendue;

        return (
          <Card key={line.instrument_id} style={[styles.line, short && styles.lineShort, rowDirection]}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: confirmed }}
              accessibilityLabel={line.instrument.libelle}
              onPress={() => toggle(line)}
              style={[styles.checkArea, rowDirection]}
            >
              <MaterialIcons
                name={confirmed ? 'check-box' : 'check-box-outline-blank'}
                size={26}
                color={confirmed ? color.primary : color.outline}
              />
              <View style={styles.lineText}>
                <Text variant="bodyLg" tone="onSurface" numberOfLines={2}>
                  {line.instrument.libelle}
                </Text>
                <Text variant="labelSm" tone="onSurfaceVariant">
                  {t('sterilExpectedQty')}: {line.quantite_attendue}
                </Text>
              </View>
            </Pressable>

            {value !== undefined ? (
              <Row style={styles.stepper}>
                <Stepper icon="remove" onPress={() => adjust(line, -1)} />
                <Text variant="monoData" tone={short ? 'error' : 'onSurface'} style={styles.count}>
                  {value}
                </Text>
                <Stepper icon="add" onPress={() => adjust(line, 1)} />
              </Row>
            ) : null}
          </Card>
        );
      })}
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

      {/* On a PC the operator reads the tray's identity and works the checklist
          at the same moment, so they sit side by side rather than one scroll
          apart. The matrix gets the wider pane; it is the longer list. */}
      <SplitView primary={facts} secondary={matrix} primaryFlex={2} secondaryFlex={3} />
    </Screen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {label.toUpperCase()}
      </Text>
      <Text variant="monoData" tone="onSurface">
        {value}
      </Text>
    </View>
  );
}

function Stepper({ icon, onPress }: { icon: 'add' | 'remove'; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.stepperButton}>
      <MaterialIcons name={icon} size={20} color={color.onSurface} />
    </Pressable>
  );
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const styles = StyleSheet.create({
  gap: { gap: space.xs },
  back: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, marginTop: space.sm },
  fact: { gap: 2 },
  line: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  lineShort: { borderColor: color.error, borderWidth: 2 },
  checkArea: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget,
  },
  lineText: { flex: 1, gap: 2 },
  stepper: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  stepperButton: {
    alignItems: 'center',
    backgroundColor: color.surfaceContainerHigh,
    borderRadius: radius.base,
    height: touchTarget,
    justifyContent: 'center',
    width: touchTarget,
  },
  count: { minWidth: 28, textAlign: 'center' },
  errorCard: { backgroundColor: color.errorContainer, borderColor: color.error },
  errorRow: { alignItems: 'flex-start', flexDirection: 'row', gap: space.sm },
  errorText: { color: color.onErrorContainer, flex: 1 },
});
