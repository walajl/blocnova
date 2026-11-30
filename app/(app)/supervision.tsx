import { useMemo } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Card, Grid, Row, SkeletonList, StatusChip, Text } from '@/components/ui';
import { SallePropreButton, VigilancesCard } from '@/features/interventions/components/Carnet';
import { useInterventionsDuJour } from '@/features/interventions/hooks/useInterventions';
import { nomSalle, type Intervention } from '@/features/interventions/types';
import { useSalles, type RoomStatus } from '@/features/supervision/hooks/useSupervision';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

const ROOM_STYLE: Record<RoomStatus, { tone: 'success' | 'warning' | 'info' | 'neutral'; glyph: string; key: TranslationKey }> = {
  libre: { tone: 'success', glyph: '✓', key: 'supRoomLibre' },
  occupee: { tone: 'warning', glyph: '◉', key: 'supRoomOccupee' },
  nettoyage: { tone: 'info', glyph: '↻', key: 'supRoomNettoyage' },
  maintenance: { tone: 'neutral', glyph: '✕', key: 'supRoomMaintenance' },
};

/**
 * The surveillant's live board.
 *
 * Built for a screen that is left open all day, so it favours density and
 * glanceability: room states and the patient queue at a glance, updated over
 * the same realtime channel the alerts use rather than by refreshing.
 */
export default function SupervisionScreen() {
  const { t } = useTranslation();
  const { gutter } = useTheme();
  const { data: salles, isPending: sallesPending } = useSalles();
  const { data: cases, isPending: casesPending, isError: casesError, refetch, isRefetching } = useInterventionsDuJour();

  const queue = useMemo(() => {
    const all = cases ?? [];
    return {
      waiting: all.filter((c) => c.statut === 'planifiee' || c.statut === 'patient_pret'),
      running: all.filter((c) => c.statut === 'en_cours'),
      done: all.filter((c) => c.statut === 'terminee'),
      cancelled: all.filter((c) => c.statut === 'annulee'),
    };
  }, [cases]);

  return (
    <ScrollView
      tabIndex={0}
      style={styles.fill}
      contentContainerStyle={{ padding: gutter, gap: space.md }}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
    >
      <Text variant="headlineMd" tone="onSurface">{t('navSupervision')}</Text>

      <Grid minColumnWidth={200}>
        <Metric label={t('supTotalToday')} value={(cases ?? []).length} />
        <Metric label={t('supWaiting')} value={queue.waiting.length} />
        <Metric label={t('supInProgress')} value={queue.running.length} tone="warning" />
        <Metric label={t('supDone')} value={queue.done.length} tone="success" />
      </Grid>

      <VigilancesCard />

      <Text variant="titleMd" tone="onSurface">{t('supRooms')}</Text>
      {sallesPending || casesPending ? (
        <SkeletonList rows={2} />
      ) : casesError ? (
        <Text variant="bodyMd" tone="error" role="alert">{t('stateError')}</Text>
      ) : (
        // Un bloc est composé de salles : chaque bloc a sa rangée.
        blocsDe(salles ?? []).map(([bloc, sallesDuBloc]) => (
        <View key={bloc} style={styles.bloc}>
        {bloc ? <Text variant="labelSm" tone="onSurfaceVariant">{bloc.toUpperCase()}</Text> : null}
        <Grid minColumnWidth={200}>
          {sallesDuBloc.map((salle) => {
            const occupant = queue.running.find((c) => c.salle?.id === salle.id);
            // Occupancy is derived from whether a case is actually running in
            // the room, not read from salles.statut. That column is a stored
            // copy of a fact the interventions already state, and it drifts:
            // a room read "occupée" with nothing in it while another read
            // "libre" with a hysterectomy under way. The stored value is kept
            // only for states no intervention implies — cleaning, maintenance.
            const effective: RoomStatus = occupant
              ? 'occupee'
              : salle.statut === 'nettoyage' || salle.statut === 'maintenance'
                ? salle.statut
                : 'libre';
            const style = ROOM_STYLE[effective];
            return (
              <Card key={salle.id} style={styles.room}>
                <Text variant="titleMd" tone="onSurface">{salle.code}</Text>
                <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={1}>
                  {salle.nom ?? '—'}
                </Text>
                <StatusChip label={t(style.key)} tone={style.tone} glyph={style.glyph} />
                {/* Which case is in there matters more than the flag itself when
                    a room reads "occupée". */}
                <Text variant="monoData" tone="onSurfaceVariant" numberOfLines={1}>
                  {occupant
                    ? `${occupant.patient.nom.toUpperCase()} · ${occupant.acte.code}`
                    : t('supNoCase')}
                </Text>
                {effective === 'nettoyage' ? (
                  <SallePropreButton salleId={salle.id} code={salle.code} />
                ) : null}
              </Card>
            );
          })}
        </Grid>
        </View>
        ))
      )}

      <Text variant="titleMd" tone="onSurface">{t('supQueue')}</Text>
      {casesPending ? (
        <SkeletonList rows={3} />
      ) : (
        <Grid minColumnWidth={300}>
          <QueueColumn title={t('supWaiting')} items={queue.waiting} />
          <QueueColumn title={t('supInProgress')} items={queue.running} accent />
          <QueueColumn title={t('supDone')} items={queue.done} />
        </Grid>
      )}
    </ScrollView>
  );
}

function Metric({
  label,
  value,
  tone = 'onSurface',
}: {
  label: string;
  value: number;
  tone?: 'onSurface' | 'warning' | 'success';
}) {
  return (
    <Card style={styles.metric}>
      <Text variant="labelSm" tone="onSurfaceVariant">{label.toUpperCase()}</Text>
      {/* Large monospace so the board reads from across the room. */}
      <Text
        variant="monoData"
        style={[styles.metricValue, tone === 'warning' && { color: color.warning }, tone === 'success' && { color: color.primary }]}
      >
        {value}
      </Text>
    </Card>
  );
}

function QueueColumn({
  title,
  items,
  accent = false,
}: {
  title: string;
  items: Intervention[];
  accent?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Card accent={accent ? 'primary' : null} style={styles.column}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {title.toUpperCase()} · {items.length}
      </Text>
      {items.length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">{t('supNoCase')}</Text>
      ) : (
        items.map((c) => (
          <Row key={c.id} style={styles.queueRow}>
            <Text variant="monoData" tone="onSurfaceVariant">
              {new Date(c.date_prevue).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' })}
            </Text>
            <View style={styles.flex}>
              <Text variant="bodyMd" tone="onSurface" numberOfLines={1}>
                {c.patient.nom.toUpperCase()} {c.patient.prenom}
              </Text>
              <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={1}>
                {c.acte.libelle}{c.salle ? ` · ${nomSalle(c.salle)}` : ''}
              </Text>
            </View>
          </Row>
        ))
      )}
    </Card>
  );
}

/** Les salles regroupées par bloc, dans l'ordre des codes. */
function blocsDe<T extends { code: string; bloc?: { code: string } | null }>(salles: T[]): [string, T[]][] {
  const groupes = new Map<string, T[]>();
  for (const s of [...salles].sort((a, b) => a.code.localeCompare(b.code))) {
    const cle = s.bloc?.code ?? '';
    groupes.set(cle, [...(groupes.get(cle) ?? []), s]);
  }
  return [...groupes.entries()].sort(([a], [b]) => a.localeCompare(b));
}

const styles = StyleSheet.create({
  bloc: { gap: space.sm },
  fill: { flex: 1 },
  flex: { flex: 1 },
  metric: { gap: space.xs, height: '100%' },
  metricValue: { fontSize: 40, lineHeight: 48 },
  room: { gap: space.xs, height: '100%' },
  column: { gap: space.sm, height: '100%' },
  queueRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
});
