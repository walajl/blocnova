import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Row, Text } from '@/components/ui';
import { useTranslation } from '@/i18n';
import { color, radius, space, timeline } from '@/theme/tokens';

import type { Intervention } from '../types';
import { STATUS_STYLE } from './InterventionStatusChip';

type Etat = keyof typeof timeline;
const ETATS = Object.keys(timeline) as Etat[];

export interface SalleLigne {
  id: string;
  code: string;
  statut?: string;
  bloc?: { code: string } | null;
}

/**
 * The day's rooms as a timeline: one row per room, one bar per case.
 *
 * It answers the question a chef de service asks first — which rooms are in
 * use, what is running late, what comes next — where a list makes him read
 * every line. Each bar is coloured by state beside its glyph and label, the
 * pairing every status chip in the app already uses; the programme list under
 * it remains the table view of the same data.
 *
 * Positions are percentages of the day, so the bars need no measuring and
 * follow the container on a PC as on a phone, where the chart scrolls sideways.
 */
export function SalleTimeline({
  interventions,
  salles,
}: {
  interventions: Intervention[];
  salles: SalleLigne[];
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const cas = interventions
    .filter((i): i is Intervention & { statut: Etat } => i.statut !== 'annulee')
    .map((i) => {
      const debut = new Date(i.heure_debut ?? i.date_prevue);
      const fin = i.heure_fin
        ? new Date(i.heure_fin)
        : new Date(debut.getTime() + (i.acte.duree_estimee_min ?? 60) * 60_000);
      return { i, debut: heure(debut), fin: Math.max(heure(fin), heure(debut) + 0.25) };
    });

  // 07:00 to 19:00, widened if a case starts earlier or ends later.
  const premier = Math.max(0, Math.min(7, ...cas.map((c) => Math.floor(c.debut))));
  const dernier = Math.min(24, Math.max(19, ...cas.map((c) => Math.ceil(c.fin))));
  const pct = (h: number) => `${((h - premier) / (dernier - premier)) * 100}%` as const;
  const heures = Array.from({ length: dernier - premier + 1 }, (_, k) => premier + k);

  const maintenant = heure(new Date());
  const nowVisible = maintenant >= premier && maintenant <= dernier;

  return (
    <View style={styles.root}>
      <Row style={styles.legend}>
        {ETATS.map((e) => (
          <Row key={e} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: timeline[e].fill, borderLeftColor: timeline[e].edge }]} />
            <Text variant="labelSm" tone="onSurfaceVariant">
              {STATUS_STYLE[e].glyph} {t(STATUS_STYLE[e].labelKey)}
            </Text>
          </Row>
        ))}
        {nowVisible ? (
          <Row style={styles.legendItem}>
            <View style={styles.nowSwatch} />
            <Text variant="labelSm" tone="onSurfaceVariant">
              {t('timelineNow')} {hhmm(new Date())}
            </Text>
          </Row>
        ) : null}
      </Row>

      <ScrollView tabIndex={0} horizontal contentContainerStyle={styles.scroll} showsHorizontalScrollIndicator={false}>
        <View style={styles.chart}>
          <Row style={styles.row}>
            <View style={styles.labelCol} />
            <View style={styles.axis}>
              {heures.slice(0, -1).map((h) => (
                <Text key={h} variant="labelSm" tone="onSurfaceVariant" style={[styles.hour, { left: pct(h) }]}>
                  {String(h).padStart(2, '0')}
                </Text>
              ))}
            </View>
          </Row>

          {[...salles]
            .sort((a, b) =>
              (a.bloc?.code ?? '').localeCompare(b.bloc?.code ?? '') || a.code.localeCompare(b.code))
            .map((s, n, liste) => (
            <View key={s.id}>
            {/* Un bloc est composé de salles : son nom ouvre ses rangées. */}
            {s.bloc && s.bloc.code !== liste[n - 1]?.bloc?.code ? (
              <Text variant="labelSm" tone="onSurfaceVariant" style={styles.blocHead}>
                {s.bloc.code.toUpperCase()}
              </Text>
            ) : null}
            <Row style={styles.row}>
              <View style={styles.labelCol}>
                <Text variant="monoData" tone="onSurface" numberOfLines={1}>{s.code}</Text>
                {s.statut === 'nettoyage' ? (
                  <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={1}>
                    ↻ {t('supRoomNettoyage')}
                  </Text>
                ) : null}
              </View>

              <View style={styles.track}>
                {heures.map((h) => (
                  <View key={h} style={[styles.grid, { left: pct(h) }]} />
                ))}

                {cas
                  .filter((c) => c.i.salle?.id === s.id)
                  .map(({ i, debut, fin }) => {
                    const style = timeline[i.statut];
                    const etiquette = t(STATUS_STYLE[i.statut].labelKey);
                    // Under half an hour there is room for the glyph only; the
                    // full description stays in the accessibility label.
                    const court = fin - debut < 0.5;
                    const ton = i.statut === 'terminee' ? 'onSurfaceVariant' : 'onSurface';
                    return (
                      <Pressable
                        key={i.id}
                        accessibilityRole="button"
                        // The name starts with what the bar shows (WCAG 2.5.3), then the full description.
                        accessibilityLabel={`${STATUS_STYLE[i.statut].glyph} ${hhmm(new Date(i.date_prevue))} · ${i.acte.code.split('-')[0]} ${i.acte.libelle}, ${s.code}, ${etiquette}`}
                        onPress={() => router.push(`/interventions/${i.id}` as never)}
                        style={[
                          styles.bar,
                          {
                            backgroundColor: style.fill,
                            borderLeftColor: style.edge,
                            left: pct(debut),
                            width: `${((fin - debut) / (dernier - premier)) * 100}%`,
                          },
                          i.statut === 'planifiee' && styles.barPlanned,
                          i.statut === 'en_cours' && { borderColor: style.edge, borderWidth: 2 },
                        ]}
                      >
                        {court ? (
                          <Text variant="labelSm" tone={ton} style={styles.glyph}>
                            {STATUS_STYLE[i.statut].glyph}
                          </Text>
                        ) : (
                          <>
                            <Text variant="labelSm" tone={ton} numberOfLines={1}>
                              {STATUS_STYLE[i.statut].glyph} {hhmm(new Date(i.date_prevue))} · {i.acte.code.split('-')[0]}
                            </Text>
                            <Text variant="bodyMd" tone={ton} numberOfLines={1}>
                              {i.acte.libelle}
                            </Text>
                          </>
                        )}
                      </Pressable>
                    );
                  })}

                {nowVisible ? <View style={[styles.now, { left: pct(maintenant) }]} /> : null}
              </View>
            </Row>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

/** The Tunis hour, like the labels: a device set to another zone must not move the blocks. */
function heure(d: Date): number {
  const [h, m] = d
    .toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .split(':')
    .map(Number);
  return h + m / 60;
}

function hhmm(d: Date): string {
  return d.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' });
}

const ROW = 60;

const styles = StyleSheet.create({
  root: { gap: space.sm },
  legend: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  legendItem: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  swatch: {
    borderColor: color.outlineVariant,
    borderLeftWidth: 4,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    height: 14,
    width: 22,
  },
  nowSwatch: { backgroundColor: color.onSurface, height: 14, width: 2 },
  scroll: { flexGrow: 1 },
  chart: { flex: 1, minWidth: 760 },
  row: { alignItems: 'stretch', flexDirection: 'row' },
  labelCol: { justifyContent: 'center', paddingRight: space.sm, width: 92 },
  blocHead: { paddingBottom: space.xs, paddingTop: space.sm },
  axis: { flex: 1, height: 20 },
  hour: { marginLeft: -12, position: 'absolute', textAlign: 'center', width: 24 },
  track: {
    backgroundColor: color.surfaceContainerLowest,
    borderBottomColor: color.outlineVariant,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flex: 1,
    height: ROW,
  },
  grid: {
    backgroundColor: color.outlineVariant,
    bottom: 0,
    position: 'absolute',
    top: 0,
    width: StyleSheet.hairlineWidth,
  },
  bar: {
    borderLeftWidth: 4,
    borderRadius: radius.md,
    bottom: 6,
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: space.xs,
    position: 'absolute',
    top: 6,
  },
  barPlanned: { borderColor: color.outlineVariant, borderWidth: 1, borderLeftWidth: 4 },
  glyph: { textAlign: 'center' },
  now: { backgroundColor: color.onSurface, bottom: 0, position: 'absolute', top: 0, width: 2 },
});
