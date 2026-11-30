import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Grid,
  PatientIdBar,
  Row,
  Screen,
  SkeletonList,
  Text,
  useRowDirection,
} from '@/components/ui';
import {
  useConsommations,
  useEnregistrerConsommation,
  useIntervention,
  useInterventionBoites,
  useInterventionConsommables,
} from '@/features/interventions/hooks/useInterventions';
import { AnomaliesCard, TempsOperatoireCard } from '@/features/interventions/components/Carnet';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { ComptageInstruments } from '@/features/qualite/components/ComptageInstruments';
import { ImplantsPrelevements } from '@/features/qualite/components/ImplantsPrelevements';
import { useTranslation } from '@/i18n';
import { uuidV4 } from '@/lib/uuid';
import { color, radius, space } from '@/theme/tokens';

/**
 * Intra-operative consumable counter.
 *
 * Optimised for speed over everything else: the panseur is counting while an
 * operation is in progress, often one-handed. One tap adds one unit, the total
 * updates immediately, and nothing blocks on the network — the entry is queued
 * and replayed if the WiFi has dropped inside the block.
 */
export default function PerOpScreen() {
  const rowDirection = useRowDirection();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();

  const { data: intervention, isPending } = useIntervention(id);
  const { data: declared } = useInterventionConsommables(id);
  const { data: events } = useConsommations(id);
  const ajouter = useEnregistrerConsommation(id);
  const { data: boites } = useInterventionBoites(id);
  const { role } = useAuth();

  /** Running total per consumable, summed from the append-only log. */
  const totals = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of events ?? []) {
      map[e.consommable_id] = (map[e.consommable_id] ?? 0) + e.quantite;
    }
    return map;
  }, [events]);

  function add(consommableId: string, quantite: number) {
    // A fresh key per tap. Any retry reuses it, so an uncertain network failure
    // resolves to the same row instead of counting twice.
    ajouter.mutate({
      consommableId,
      quantite,
      // `crypto.randomUUID` exige un contexte sécurisé, donc absent en HTTP
      // clair — c'est-à-dire sur le réseau hospitalier. Le repli qui vivait ici
      // fabriquait une chaîne que la colonne `uuid` refusait, et chaque appui
      // échouait. Voir src/lib/uuid.ts.
      clientEventId: uuidV4(),
    });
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

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={[styles.back, rowDirection]}>
        <MaterialIcons name="arrow-back" size={20} color={color.onSurfaceVariant} />
        <Text variant="labelSm" tone="onSurfaceVariant">{t('actionBack').toUpperCase()}</Text>
      </Pressable>

      {/* Identity stays visible throughout: the count belongs to a patient. */}
      <PatientIdBar
        nom={intervention.patient.nom}
        prenom={intervention.patient.prenom}
        mrn={intervention.patient.mrn}
        allergies={intervention.patient.allergies}
      />

      {/* Pendant l'acte : le temps opératoire et les anomalies, là où l'équipe est. */}
      <TempsOperatoireCard intervention={intervention} />
      <AnomaliesCard intervention={intervention} />

      {/* Un appui qui n'atteint pas le serveur doit se voir.
          `onError` annule bien l'ajout optimiste — c'est le bon geste, une
          compresse comptée à l'écran sans l'être en base est exactement ce que
          ce module existe pour empêcher. Mais l'annulation était muette : le
          total montait, redescendait, et rien ne l'expliquait. L'opérateur
          n'avait aucun moyen de distinguer « pas encore appuyé » de « appuyé,
          perdu ». */}
      {ajouter.isError ? (
        <Card accent="error">
          <Text variant="bodyMd" tone="onSurface">{t('perOpNotLogged')}</Text>
        </Card>
      ) : null}

      <Row style={styles.headerRow}>
        <Text variant="headlineMd" tone="onSurface" style={styles.flex}>
          {t('perOpTitle')}
        </Text>
        <Button
          label={t('closureOpen')}
          variant="secondary"
          onPress={() => router.push(`/interventions/${id}/cloture` as never)}
        />
      </Row>
      <Text variant="bodyMd" tone="onSurfaceVariant">{t('perOpTap')}</Text>

      <Grid minColumnWidth={280}>
        {(declared ?? []).map((line) => {
          const total = totals[line.consommable_id] ?? 0;
          return (
            <Card key={line.id} style={styles.counter}>
              <Text variant="titleMd" tone="onSurface" numberOfLines={2}>
                {line.consommable.libelle}
              </Text>

              <Row style={styles.totalRow}>
                <Text variant="labelSm" tone="onSurfaceVariant">
                  {t('perOpTotal').toUpperCase()}
                </Text>
                {/* Large monospace: read across a room, and digits that cannot
                    be confused with one another. */}
                <Text variant="monoData" tone="onSurface" style={styles.bigNumber}>
                  {line.quantite_initiale}
                </Text>
              </Row>
              {/* Ce qui s'est ajouté pendant l'acte, appui par appui. */}
              {total !== 0 ? (
                <Text variant="labelSm" tone="onSurfaceVariant">{t('perOpAdded', { n: total })}</Text>
              ) : null}

              {/* The whole card is the target, not a small button: gloved hands,
                  one-handed, under time pressure. */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t('perOpTap')} — ${line.consommable.libelle}`}
                onPress={() => add(line.consommable_id, 1)}
                style={({ pressed }) => [styles.addButton, pressed && styles.addPressed]}
              >
                <MaterialIcons name="add" size={32} color={color.onPrimary} />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => add(line.consommable_id, -1)}
                style={[styles.undo, rowDirection]}
              >
                <MaterialIcons name="undo" size={16} color={color.onSurfaceVariant} />
                <Text variant="labelSm" tone="onSurfaceVariant">{t('perOpUndo')}</Text>
              </Pressable>
            </Card>
          );
        })}
      </Grid>

      {(events ?? []).length > 0 ? (
        <Card style={styles.gap}>
          <Text variant="labelSm" tone="onSurfaceVariant">{t('perOpRecent').toUpperCase()}</Text>
          {(events ?? []).slice(0, 8).map((e) => {
            const line = (declared ?? []).find((d) => d.consommable_id === e.consommable_id);
            return (
              <Row key={e.id} style={styles.eventRow}>
                <Text variant="monoData" tone={e.quantite > 0 ? 'primary' : 'error'}>
                  {e.quantite > 0 ? `+${e.quantite}` : e.quantite}
                </Text>
                <Text variant="bodyMd" tone="onSurface" style={styles.flex} numberOfLines={1}>
                  {line?.consommable.libelle ?? '—'}
                </Text>
                <Text variant="labelSm" tone="onSurfaceVariant">
                  {new Date(e.enregistre_at).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Text>
              </Row>
            );
          })}
        </Card>
      ) : null}

      {/* Les instruments de chaque boîte, comptés comme les compresses (1.8). */}
      {peut(role, 'compter') && boites ? <ComptageInstruments interventionId={id} boites={boites} /> : null}
      <ImplantsPrelevements interventionId={id} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  flex: { flex: 1 },
  back: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  headerRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  counter: { gap: space.sm, height: '100%' },
  totalRow: { alignItems: 'baseline', flexDirection: 'row', gap: space.xs },
  bigNumber: { fontSize: 40, lineHeight: 48 },
  addButton: {
    alignItems: 'center',
    backgroundColor: color.primary,
    borderRadius: radius.base,
    justifyContent: 'center',
    minHeight: 72,
  },
  addPressed: { opacity: 0.85 },
  undo: { alignItems: 'center', flexDirection: 'row', gap: space.xs, justifyContent: 'center', minHeight: 44 },
  eventRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: 32 },
});
