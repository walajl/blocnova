import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  PatientIdBar,
  Row,
  Screen,
  SkeletonList,
  SplitView,
  StatusChip,
  Text,
  useRowDirection,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { ChecklistOmsCard, SallePropreButton } from '@/features/interventions/components/Carnet';
import {
  useCloseIntervention,
  useComptageFinal,
  useConsommations,
  useEvaluerComptage,
  useIntervention,
  useInterventionConsommables,
  useJournaliserSuggestion,
} from '@/features/interventions/hooks/useInterventions';
import { signalerRefusCloture } from '@/features/interventions/services/interventions';
import { peut } from '@/features/navigation/capabilities';
import { useTranslation } from '@/i18n';
import { color, radius, space, touchTarget } from '@/theme/tokens';

export default function ClotureScreen() {
  const rowDirection = useRowDirection();
  const { role, client } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();

  const { data: intervention, isPending } = useIntervention(id);
  const { data: declared } = useInterventionConsommables(id);
  const { data: events } = useConsommations(id);
  const { data: assessment } = useEvaluerComptage(id);

  const comptage = useComptageFinal(id);
  const cloturer = useCloseIntervention(id);
  const journaliser = useJournaliserSuggestion(id);

  // Le compte final, deux nombres par consommable : sur la table, dans le paquet.
  const [remaining, setRemaining] = useState<Record<string, number>>({});
  const [onTable, setOnTable] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);

  /** Ce qui a été ouvert pendant l'acte, par consommable (le journal per-opératoire). */
  const added = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of events ?? []) map[e.consommable_id] = (map[e.consommable_id] ?? 0) + e.quantite;
    return map;
  }, [events]);

  // Submit the value shown for every line, not only the ones stepped.
  // Accepting a displayed count is a decision; requiring a tap to "confirm"
  // zero would leave the count silently unsaved and the closure refused for
  // a reason the operator cannot see.
  const lignesAffichees = () =>
    (declared ?? []).map((d) => ({
      consommable_id: d.consommable_id,
      quantite_restante: remaining[d.consommable_id] ?? d.quantite_restante ?? 0,
      quantite_sur_table: onTable[d.consommable_id] ?? d.quantite_sur_table ?? 0,
    }));

  async function saveCounts() {
    setError(null);
    const lignes = lignesAffichees();
    if (lignes.length === 0) return;
    try {
      await comptage.mutateAsync(lignes);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('stateError'));
    }
  }

  async function close() {
    setError(null);
    try {
      // The screen's ✓ is computed from the numbers shown: save them first, so
      // the database judges the same count the team sees.
      const lignes = lignesAffichees();
      if (lignes.length > 0) await comptage.mutateAsync(lignes);
      await cloturer.mutateAsync();
      setClosed(true);
      // Record what the safety net said and that the team proceeded anyway.
      // Acceptance rate per module is the measurable result for the mémoire.
      const flagged = (assessment ?? []).filter((a) => a.anormal);
      if (flagged.length > 0) {
        journaliser.mutate({
          module: 'count_safety',
          input: flagged.map((f) => ({ libelle: f.libelle, utilise: f.utilise, mediane: f.mediane })),
          output: { anormal: true, count: flagged.length },
          accepted: false,
        });
      }
    } catch (e) {
      // The server names the discrepancy — which consumable, declared versus
      // logged. That is exactly what the team needs in order to resolve it.
      setError(e instanceof Error ? e.message : t('stateError'));
      // A refused closure leaves nothing in the database (its transaction is
      // undone), yet "errors stopped before closing" is what a pilot measures.
      if (client && e instanceof Error) {
        void signalerRefusCloture(client, { interventionId: id, message: e.message }).catch(() => {});
      }
    }
  }

  if (isPending) {
    return (
      <Screen>
        <SkeletonList rows={4} />
      </Screen>
    );
  }

  if (!intervention) {
    return (
      <Screen>
        <Text variant="bodyMd" tone="error">{t('stateError')}</Text>
        <Button label={t('actionBack')} variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  const counts = (
    <Card style={styles.gap}>
      <Text variant="labelSm" tone="onSurfaceVariant">{t('closureRemaining').toUpperCase()}</Text>
      {(declared ?? []).map((line) => {
        const paquet = remaining[line.consommable_id] ?? line.quantite_restante ?? 0;
        const table = onTable[line.consommable_id] ?? line.quantite_sur_table ?? 0;
        const ouvert = line.quantite_initiale;
        // Carnet : « sur la table et dans le paquet, ça doit être égal, exactement ».
        // Le verdict s'affiche avant toute tentative de clôture.
        const juste = table + paquet === ouvert;

        return (
          <View key={line.id} style={styles.countLine}>
            <Row style={styles.countRow}>
              <Text variant="bodyLg" tone="onSurface" numberOfLines={1} style={styles.flex}>
                {line.consommable.libelle}
              </Text>
              <Text variant="labelSm" tone="onSurfaceVariant">{t('closureOpened').toUpperCase()}</Text>
              <Text variant="monoData" tone="onSurface" style={styles.count}>{ouvert}</Text>
            </Row>
            {added[line.consommable_id] ? (
              <Text variant="labelSm" tone="onSurfaceVariant">
                {t('perOpAdded', { n: added[line.consommable_id] })}
              </Text>
            ) : null}
            <Compteur
              label={t('closureOnTable')}
              value={table}
              onChange={(v) => setOnTable((p) => ({ ...p, [line.consommable_id]: v }))}
            />
            <Compteur
              label={t('closureInPacket')}
              value={paquet}
              max={ouvert}
              onChange={(v) => setRemaining((p) => ({ ...p, [line.consommable_id]: v }))}
            />
            <Row style={styles.row}>
              <StatusChip
                tone={juste ? 'success' : 'danger'}
                glyph={juste ? '✓' : '!'}
                label={juste ? 'OK' : String(table + paquet - ouvert)}
              />
              <Text variant="labelSm" tone={juste ? 'onSurfaceVariant' : 'error'} style={styles.flex}>
                {juste ? t('closureCountMatches') : t('closureCountGap', { somme: table + paquet, ouvert })}
              </Text>
            </Row>
          </View>
        );
      })}
      <Button
        label={t('closureSaveCounts')}
        variant="secondary"
        block
        loading={comptage.isPending}
        onPress={() => void saveCounts()}
      />
    </Card>
  );

  const safetyNet = (
    <>
      <Card style={styles.gap}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('closureTitle').toUpperCase()}</Text>
        {/* The system advises, the team decides. Said on screen rather than only
            in the report, because the screen is where it matters. */}
        <Text variant="bodyMd" tone="onSurfaceVariant">{t('closureAdvisory')}</Text>

        {(assessment ?? []).map((a) => (
          <Row key={a.consommable_id} style={styles.assessRow}>
            <View style={styles.flex}>
              <Text variant="bodyLg" tone="onSurface" numberOfLines={1}>{a.libelle}</Text>
              {a.mediane !== null ? (
                <Text variant="labelSm" tone="onSurfaceVariant">
                  {t('closureUsed')} {a.utilise} · {t('closureTypical')}{' '}
                  {Math.round(Number(a.mediane))}
                  {a.observations ? ` · ${t('closureObservations', { count: a.observations })}` : ''}
                </Text>
              ) : (
                // Below five comparable cases the baseline says nothing rather
                // than inventing an opinion it cannot support.
                <Text variant="labelSm" tone="onSurfaceVariant">{t('closureNoBaseline')}</Text>
              )}
            </View>
            {a.anormal ? (
              <StatusChip label={t('closureAbnormal')} tone="warning" glyph="!" />
            ) : a.mediane !== null ? (
              <StatusChip label="OK" tone="success" glyph="✓" />
            ) : null}
          </Row>
        ))}
      </Card>

      {/* « Si le compte des compresses est bon → fermeture » : le Sign Out OMS
          atteste le compte, et la base refuse la clôture sans lui. */}
      <ChecklistOmsCard
        interventionId={id}
        moment="sign_out"
        close={closed || intervention.statut === 'terminee' || intervention.statut === 'annulee'}
      />

      {error ? (
        <Card style={styles.errCard}>
          <Row style={styles.row}>
            <MaterialIcons name="error-outline" size={18} color={color.onErrorContainer} />
            <Text variant="bodyMd" style={[styles.flex, { color: color.onErrorContainer }]}>
              {error}
            </Text>
          </Row>
        </Card>
      ) : null}

      {closed ? (
        <>
          <Card style={styles.okCard}>
            <Row style={styles.row}>
              <MaterialIcons name="check-circle" size={18} color={color.onPrimaryFixed} />
              <Text variant="bodyMd" style={[styles.flex, { color: color.onPrimaryFixed }]}>
                {t('interStatusTerminee')}
              </Text>
            </Row>
          </Card>
          {/* The report can only be assembled once the counts are reconciled,
              so it is offered here rather than earlier. */}
          <Button
            label={t('reportOpen')}
            block
            onPress={() => router.push(`/interventions/${id}/compte-rendu` as never)}
          />
          {intervention.salle ? (
            <SallePropreButton salleId={intervention.salle.id} code={intervention.salle.code} />
          ) : null}
        </>
      ) : peut(role, 'cloturer') ? (
        // Deliberately not disabled by the advisory flag. An unusual but
        // internally consistent count must stay closable by the team; only the
        // database's arithmetic check may refuse.
        <Button
          label={t('closureClose')}
          block
          loading={cloturer.isPending}
          onPress={() => void close()}
        />
      ) : null}
    </>
  );

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={[styles.back, rowDirection]}>
        <MaterialIcons name="arrow-back" size={20} color={color.onSurfaceVariant} />
        <Text variant="labelSm" tone="onSurfaceVariant">{t('actionBack').toUpperCase()}</Text>
      </Pressable>

      <PatientIdBar
        nom={intervention.patient.nom}
        prenom={intervention.patient.prenom}
        mrn={intervention.patient.mrn}
        allergies={intervention.patient.allergies}
      />

      <SplitView primary={counts} secondary={safetyNet} />
    </Screen>
  );
}

/** Un nombre du compte final, au pas d'une compresse : gros boutons, gants. */
function Compteur({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  return (
    <Row style={styles.countRow}>
      <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
        {label}
      </Text>
      <Step icon="remove" label={`${label} : -1`} onPress={() => onChange(Math.max(0, value - 1))} />
      <Text variant="monoData" tone="onSurface" style={styles.count}>{value}</Text>
      <Step
        icon="add"
        label={`${label} : +1`}
        onPress={() => onChange(max === undefined ? value + 1 : Math.min(max, value + 1))}
      />
    </Row>
  );
}

function Step({ icon, label, onPress }: { icon: 'add' | 'remove'; label?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.stepButton}>
      <MaterialIcons name={icon} size={20} color={color.onSurface} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  flex: { flex: 1 },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  back: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  countRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  countLine: { borderTopColor: color.outlineVariant, borderTopWidth: 1, gap: space.xs, paddingTop: space.sm },
  assessRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  count: { minWidth: 32, textAlign: 'center' },
  stepButton: {
    alignItems: 'center',
    backgroundColor: color.surfaceContainerHigh,
    borderRadius: radius.base,
    height: touchTarget,
    justifyContent: 'center',
    width: touchTarget,
  },
  okCard: { backgroundColor: color.primaryFixed, borderColor: color.primary },
  errCard: { backgroundColor: color.errorContainer, borderColor: color.error },
});
