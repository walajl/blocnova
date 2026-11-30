import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Grid,
  MiniBars,
  Row,
  Screen,
  SkeletonList,
  Text,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { DashboardAdministrateur } from '@/features/dashboard/components/DashboardAdministrateur';
import { DashboardAgent } from '@/features/dashboard/components/DashboardAgent';
import { DashboardChirurgien } from '@/features/dashboard/components/DashboardChirurgien';
import { DashboardInstrumentiste } from '@/features/dashboard/components/DashboardInstrumentiste';
import { Banniere, CarteStat } from '@/features/dashboard/components/Elements';
import { useStatistiques, useTelemetry } from '@/features/dashboard/hooks/useDashboard';
import { nomAffiche } from '@/features/navigation/components/Coquille';
import type { NavIcon } from '@/features/navigation/routes';
import { RemarqueCard, VigilancesCard } from '@/features/interventions/components/Carnet';
import { EquipesCard } from '@/features/interventions/components/EquipesCard';
import { ProgrammeDuJour } from '@/features/interventions/components/ProgrammeDuJour';
import { SalleTimeline } from '@/features/interventions/components/SalleTimeline';
import { useInterventionsDuJour } from '@/features/interventions/hooks/useInterventions';
import { useSalles } from '@/features/supervision/hooks/useSupervision';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, radius, space, type Ton } from '@/theme/tokens';

type Icon = NavIcon;

interface Tuile {
  key: TranslationKey;
  value: number;
  icon: Icon;
  ton: Ton;
  /** A non-zero value that needs attention: the figure takes the accent. */
  alerte?: boolean;
}

export default function DashboardScreen() {
  const { role, profile, session, initialising } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  const { data, isPending } = useTelemetry();
  const { data: stats } = useStatistiques();
  const { data: programme } = useInterventionsDuJour();
  const { data: salles } = useSalles();
  const { locale } = useTranslation();

  // Wait for the profile before routing. Deciding while role is still null
  // sends everyone to the fallback destination regardless of who they are.
  if (initialising || (session && !profile)) return null;

  // Chaque rôle a son tableau de bord (maquette du 24/11).
  if (role === 'chirurgien') return <Screen><DashboardChirurgien /></Screen>;
  if (role === 'instrumentiste') return <Screen><DashboardInstrumentiste /></Screen>;
  if (role === 'panseur') return <Screen><DashboardInstrumentiste champ="panseur_id" /></Screen>;
  if (role === 'agent_sterilisation') return <Screen><DashboardAgent /></Screen>;
  if (role === 'administrateur') return <Screen><DashboardAdministrateur /></Screen>;

  // Carnet du 19/09 : le résident consulte le programme (acte, heure, salle,
  // chirurgien, instrumentiste). Les compteurs de gestion et le rappel sanitaire
  // relèvent du chef de service et de la surveillante.
  const gestion = role !== 'resident';

  // Three groups, the way the block is actually run: the rooms, the
  // sterilisation service that feeds them, and what went wrong today.
  const groupes: { titre: TranslationKey; tuiles: Tuile[] }[] = data
    ? [
        {
          titre: 'dashGroupBloc',
          tuiles: [
            { key: 'dashToday', value: data.interventions_jour, icon: 'calendar-month-outline', ton: 'indigo' },
            { key: 'dashRunning', value: data.interventions_en_cours, icon: 'play-circle-outline', ton: 'amber' },
            { key: 'dashDone', value: data.interventions_terminees, icon: 'check-circle-outline', ton: 'teal' },
            { key: 'dashCancelled', value: data.interventions_annulees, icon: 'cancel', ton: 'slate' },
            { key: 'dashRooms', value: data.salles_occupees, icon: 'door-open', ton: 'indigo' },
          ],
        },
        {
          titre: 'dashGroupSterilisation',
          tuiles: [
            { key: 'dashCycles', value: data.cycles_en_cours, icon: 'autorenew', ton: 'indigo' },
            // The manual names these by tray, not by cycle: one cycle carries
            // several trays, and a tray can wait between cycles.
            { key: 'dashInSterilisation', value: data.boites_en_sterilisation, icon: 'spray-bottle', ton: 'amber' },
            { key: 'dashInUse', value: data.boites_utilisees, icon: 'medical-bag', ton: 'slate' },
            { key: 'dashSterile', value: data.boites_steriles, icon: 'shield-check-outline', ton: 'teal' },
            // Expired trays still read "sterile" in the column but cannot be
            // used. That gap is exactly what a CSSD needs surfaced.
            { key: 'dashExpired', value: data.boites_perimees, icon: 'calendar-remove-outline', ton: 'rose', alerte: data.boites_perimees > 0 },
          ],
        },
        {
          titre: 'dashGroupSignalements',
          tuiles: [
            { key: 'dashAlerts', value: data.alertes_ouvertes, icon: 'bell-alert-outline', ton: 'rose', alerte: data.alertes_ouvertes > 0 },
            // The manual asks for the three signals separately, not one total.
            { key: 'dashSignalProblem', value: data.signal_probleme, icon: 'alert-outline', ton: 'amber', alerte: data.signal_probleme > 0 },
            { key: 'dashSignalSurgeon', value: data.signal_alerte_chirurgien, icon: 'bullhorn-outline', ton: 'rose', alerte: data.signal_alerte_chirurgien > 0 },
            { key: 'dashSignalCancelled', value: data.signal_acte_annule, icon: 'close-circle-outline', ton: 'slate' },
          ],
        },
      ]
    : [];

  const aujourdhui = new Date().toLocaleDateString(locale === 'ar' ? 'ar-TN' : 'fr-FR', { timeZone: 'Africa/Tunis',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <Screen>
      <Banniere
        titre={t('dashHello', { nom: nomAffiche(profile, role) })}
        sousTitre={`${t(gestion ? 'dashSubSupervision' : 'dashSubResident')} ${aujourdhui}`}
        citation={t('dashQuote')}
      />
      <VigilancesCard />

      {/* Carnet du 19/09 : le chef de service et le surveillant voient tout le
          programme. D'abord la journée des salles d'un coup d'œil, puis la
          liste : acte, heure, salle, chirurgien, instrumentiste. */}
      <Text variant="labelSm" tone="onSurfaceVariant">{t('dashProgramme').toUpperCase()}</Text>
      {programme && salles ? (
        <Card style={styles.timelineCard}>
          <SalleTimeline interventions={programme} salles={salles} />
        </Card>
      ) : (
        <SkeletonList rows={3} />
      )}
      {programme ? <ProgrammeDuJour interventions={programme} /> : null}

      {!gestion ? null : isPending ? (
        <SkeletonList rows={3} />
      ) : (
        groupes.map((g) => (
          <View key={g.titre} style={styles.groupe}>
            <Text variant="labelSm" tone="onSurfaceVariant">{t(g.titre).toUpperCase()}</Text>
            <View style={styles.tuiles}>
              {g.tuiles.map((tile) => (
                <CarteStat
                  key={tile.key}
                  icone={tile.icon}
                  titre={t(tile.key)}
                  valeur={tile.value}
                  ton={tile.alerte ? tile.ton : 'bleu'}
                />
              ))}
            </View>
          </View>
        ))
      )}

      {/* Counters say what is happening now. These two say whether the block is
          running well and whether the duration model is worth trusting — the
          questions a chef de service and an evaluator actually arrive with, and
          the figures the report quotes. They were only ever in the report. */}
      {gestion && stats ? (
        <Grid minColumnWidth={320}>
          <Card style={styles.panel}>
            <Text variant="labelSm" tone="onSurfaceVariant">
              {t('dashActivity').toUpperCase()}
            </Text>
            <MiniBars
              data={stats.activite.map((d) => ({ label: d.jour, value: d.cas }))}
              formatLabel={(iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7)}
            />
            <Text variant="labelSm" tone="onSurfaceVariant">
              {t('dashActivityCases')}
            </Text>
          </Card>

          <Card style={styles.panel}>
            <Text variant="labelSm" tone="onSurfaceVariant">
              {t('dashModel').toUpperCase()}
            </Text>
            {/* A hero figure, not a one-bar chart: it is a single number. */}
            <Row style={styles.heroRow}>
              <Text variant="monoData" style={styles.hero}>
                {stats.prediction_ecart_min ?? '—'}
              </Text>
              <Text variant="bodyLg" tone="onSurfaceVariant">{t('dashMinutes')}</Text>
            </Row>
            <Text variant="bodyMd" tone="onSurface">{t('dashModelError')}</Text>
            <Text variant="labelSm" tone="onSurfaceVariant">
              {t('dashModelBasis', { n: stats.prediction_n ?? 0 })}
            </Text>
            <Row style={styles.statRow}>
              <Stat
                label={t('dashMedianDuration')}
                value={`${stats.duree_mediane_min ?? '—'} ${t('dashMinutes')}`}
              />
              <Stat label={t('dashOccupancy')} value={`${stats.taux_occupation ?? '—'} %`} />
            </Row>
          </Card>
        </Grid>
      ) : null}

      {gestion ? <EquipesCard /> : null}

      {/* Passation : l'équipe sortante laisse ses remarques à la suivante. */}
      <RemarqueCard interventionId={null} />

      {gestion ? (
        <Row style={styles.actions}>
          <Button
            label={t('recallTitle')}
            variant="secondary"
            onPress={() => router.push('/tracabilite' as never)}
          />
        </Row>
      ) : null}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={2}>
        {label.toUpperCase()}
      </Text>
      <Text variant="monoData" tone="onSurface">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: 2 },
  date: { textTransform: 'capitalize' },
  groupe: { gap: space.sm },
  tuiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  // Not `panel`: that one stretches to its grid row (height 100%), which here
  // meant the whole page and pushed every tile out of view.
  timelineCard: { gap: space.sm },
  flex: { flex: 1 },
  tile: { gap: space.sm, height: '100%' },
  tileHead: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  badge: {
    alignItems: 'center',
    borderRadius: radius.lg,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  value: { fontSize: 36, lineHeight: 44 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  panel: { gap: space.sm, height: '100%' },
  heroRow: { alignItems: 'baseline', flexDirection: 'row', gap: space.xs },
  hero: { color: color.primary, fontSize: 44, lineHeight: 52 },
  statRow: { flexDirection: 'row', gap: space.lg, marginTop: space.xs },
  stat: { flex: 1, gap: 2 },
});
