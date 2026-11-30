import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Button, Row, SkeletonList, StatusChip, Text, useRowDirection } from '@/components/ui';
import { aujourdhui } from '@/features/absences/absences';
import { useAuth } from '@/features/auth/AuthProvider';
import { TachesSterilisation } from '@/features/qualite/components/Organisation';
import { etatBesoin, usePreparationJour } from '@/features/qualite/qualite';
import { useActiviteRecente, type Activite } from '@/features/dashboard/hooks/useDashboard';
import { nomAffiche } from '@/features/navigation/components/Coquille';
import { BoiteStatusChip } from '@/features/sterilisation/components/BoiteStatusChip';
import { formatDate } from '@/features/sterilisation/components/FicheBoite';
import { useAutoclaves, useBoites, useCycles } from '@/features/sterilisation/hooks/useSterilisation';
import { daysUntilExpiry, EXPIRY_WARNING_DAYS, type CycleAutoclave } from '@/features/sterilisation/types';
import { useTranslation } from '@/i18n';
import { jourTunis } from '@/lib/tunis';
import { color, radius, space } from '@/theme/tokens';

import { ActionsRapides, Banniere, CarteStat, Progression, QrMini, RangeeStats, Section } from './Elements';

const heure = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' }) : '—';
/** Finished today in Tunis, not on the device's own day. */
const estAujourdhui = (iso: string | null) => !!iso && jourTunis(new Date(iso)) === jourTunis();
export const codeCycle = (c: Pick<CycleAutoclave, 'numero'>) => (c.numero ? `C-${c.numero}` : '—');

/**
 * Le tableau de bord de l'agent de stérilisation (maquette du 24/11) : les
 * boîtes à traiter, les cycles et la boîte en cours, ses gestes, ce qui vient
 * de se passer. Rien de clinique : la base ne lui montre aucun patient.
 */
export function DashboardAgent() {
  const { t } = useTranslation();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { profile, role } = useAuth();
  const { data: boites } = useBoites();
  const { data: cycles, isPending } = useCycles();
  const { data: autoclaves } = useAutoclaves();
  const large = width >= 1280;

  const enAttente = (boites ?? []).filter((b) =>
    ['en_composition', 'a_steriliser', 'contamine', 'en_attente_liberation'].includes(b.statut),
  ).length;
  const pretes = (boites ?? []).filter((b) => b.statut === 'sterile' && (daysUntilExpiry(b) ?? 1) >= 0).length;
  const enCours = (cycles ?? []).filter((c) => c.statut === 'en_cours');
  const termines = (cycles ?? []).filter((c) => c.statut !== 'en_cours' && estAujourdhui(c.fin)).length;
  const aSurveiller = (boites ?? [])
    .filter((b) => b.statut === 'sterile' && (daysUntilExpiry(b) ?? 99) <= EXPIRY_WARNING_DAYS)
    .sort((a, b) => (a.date_expiration ?? '').localeCompare(b.date_expiration ?? ''));

  return (
    <View style={styles.page}>
      <Banniere
        titre={t('dashHello', { nom: nomAffiche(profile, role) })}
        sousTitre={t('dashSubAgent')}
        citation={t('dashQuoteSteril')}
        photo="sterilisation"
      />
      <RangeeStats>
        <CarteStat icone="tray-full" titre={t('dashStatWaiting')} valeur={enAttente} detail={t('dashStatWaitingSub')} detailTon={enAttente > 0 ? 'warning' : undefined} />
        <CarteStat
          icone="autorenew"
          titre={t('dashStatRunning')}
          valeur={enCours.length}
          detail={t('dashStatRunningSub', { total: autoclaves?.length ?? 0 })}
        />
        <CarteStat icone="check-circle-outline" titre={t('dashStatDone')} valeur={termines} detail={t('dashStatTraceSub')} />
        <CarteStat
          icone="calendar-check-outline"
          titre={t('dashStatReadyTrays')}
          valeur={pretes}
          detail={t('dashStatReadyTraysSub')}
          detailTon="success"
        />
      </RangeeStats>

      <View style={[styles.bloc, large && styles.ligne]}>
        <Section
          icone="autorenew"
          titre={t('cyclesTitle')}
          style={large ? styles.flex16 : undefined}
          action={<Button label={t('cyclesAll')} onPress={() => router.push('/sterilisation/cycles' as never)} />}
        >
          {isPending ? <SkeletonList rows={4} /> : <TableauCycles cycles={(cycles ?? []).slice(0, 6)} />}
        </Section>
        <View style={[styles.colonne, large && styles.flex1]}>
          <BoiteEnCours cycle={enCours[0]} />
        </View>
      </View>

      <View style={[styles.bloc, large && styles.ligne]}>
        <Section icone="lightning-bolt-outline" titre={t('myQuickActions')} style={large ? styles.flex16 : undefined}>
          <ActionsRapides
            actions={[
              { icone: 'qrcode-scan', label: t('qaScan'), onPress: () => router.push('/scanner' as never) },
              { icone: 'cube-outline', label: t('qaPrepare'), onPress: () => router.push('/sterilisation/nouveau' as never) },
              { icone: 'check-circle-outline', label: t('qaValidateCycle'), onPress: () => router.push('/sterilisation/cycles' as never) },
              { icone: 'file-document-outline', label: t('navRapports'), onPress: () => router.push('/rapports' as never) },
            ]}
          />
        </Section>
        <View style={[styles.colonne, large && styles.flex1]}>
          <DernieresActivites />
        </View>
      </View>

      <TachesSterilisation />
      <PreparationDemain />

      <Section icone="alert-outline" titre={t('watchTitle')}>
        {aSurveiller.length === 0 ? (
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('watchNone')}
          </Text>
        ) : (
          aSurveiller.slice(0, 8).map((b, i) => (
            <Row key={b.id} style={[styles.surveille, i > 0 && styles.filet]}>
              <Text variant="monoData" tone="onSurface" style={styles.code}>
                {b.code}
              </Text>
              <Text variant="bodyMd" tone="onSurface" numberOfLines={1} style={styles.flex1}>
                {b.libelle}
              </Text>
              <BoiteStatusChip boite={b} />
            </Row>
          ))
        )}
      </Section>
    </View>
  );
}

/**
 * « Préparation de demain » : pour chaque intervention, les boîtes que son acte
 * demande, celles déjà associées, celles qui attendent en réserve stérile. Ce qui
 * n'est pas couvert est à stériliser en priorité, dans l'ordre des heures.
 */
function PreparationDemain() {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const { data: besoins } = usePreparationJour(aujourdhui(1));
  return (
    <Section icone="calendar-arrow-right" titre={t('prepTomorrow')}>
      {!besoins ? (
        <SkeletonList rows={3} />
      ) : besoins.length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">{t('prepNone')}</Text>
      ) : (
        besoins.map((b, i) => {
          const etat = etatBesoin(b);
          return (
            <Row key={`${b.intervention_id}-${b.type_boite}`} style={[styles.surveille, rowDirection, i > 0 && styles.filet]}>
              <Text variant="monoData" tone="onSurface">{heure(b.debut)}</Text>
              <Text variant="bodyMd" tone="onSurface" numberOfLines={1} style={styles.flex1}>
                {b.acte}{b.salle ? ` · ${b.salle}` : ''}
              </Text>
              <Text variant="monoData" tone="onSurfaceVariant">
                {t('prepNeed', { type: b.type_boite, n: b.quantite, dispo: b.disponibles })}
              </Text>
              {etat === 'prete' ? (
                <StatusChip label={t('prepReady')} tone="success" glyph="✓" />
              ) : etat === 'a_preparer' ? (
                <StatusChip label={t('prepToDo')} tone="info" glyph="→" />
              ) : (
                <StatusChip label={t('prepBlocking')} tone="danger" glyph="!" />
              )}
            </Row>
          );
        })
      )}
    </Section>
  );
}

function StatutCycle({ statut }: { statut: CycleAutoclave['statut'] }) {
  const { t } = useTranslation();
  if (statut === 'en_cours') return <StatusChip label={t('sterilCycleRunning')} tone="info" glyph="↻" />;
  if (statut === 'termine') return <StatusChip label={t('sterilCycleDone')} tone="success" glyph="✓" />;
  return <StatusChip label={t('sterilCycleFailed')} tone="danger" glyph="✕" />;
}

/** Les derniers cycles : Code, Boîte, Autoclave, Début, Fin, Statut. */
export function TableauCycles({ cycles }: { cycles: CycleAutoclave[] }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  // Sur un téléphone, six colonnes ne tiennent pas : code, boîte et statut seulement.
  // L'autoclave et les heures restent sur PC et dans le registre imprimé.
  const etroit = useWindowDimensions().width < 640;
  const colonnes = (
    [
      ['colCode', 0.9],
      ['colBoite', 1.4],
      ['colAutoclave', 1.1],
      ['colDebut', 0.8],
      ['colFin', 0.8],
      ['colStatut', 1.3],
    ] as const
  ).filter(([cle]) => !etroit || cle === 'colCode' || cle === 'colBoite' || cle === 'colStatut');
  return (
    <View>
      <Row style={[styles.entete, rowDirection]}>
        {colonnes.map(([cle, flex]) => (
          <Text key={cle} variant="labelSm" tone="onSurfaceVariant" style={{ flex }}>
            {t(cle)}
          </Text>
        ))}
      </Row>
      {cycles.map((c) => {
        const boites = (c.cycle_boites ?? []).map((cb) => cb.boite?.code).filter(Boolean);
        return (
          <Row key={c.id} style={[styles.rangee, rowDirection]}>
            <Text variant="monoData" tone="onSurface" style={{ flex: 0.9 }}>
              {codeCycle(c)}
            </Text>
            <Text variant="monoData" tone="onSurface" numberOfLines={1} style={{ flex: 1.4 }}>
              {boites[0] ?? '—'}
              {boites.length > 1 ? ` +${boites.length - 1}` : ''}
            </Text>
            {etroit ? null : (
              <>
                <Text variant="bodyMd" tone="onSurface" numberOfLines={1} style={{ flex: 1.1 }}>
                  {c.autoclave?.code ?? '—'}
                </Text>
                <Text variant="monoData" tone="onSurface" style={{ flex: 0.8 }}>
                  {heure(c.debut)}
                </Text>
                <Text variant="monoData" tone="onSurface" style={{ flex: 0.8 }}>
                  {heure(c.fin)}
                </Text>
              </>
            )}
            <View style={{ flex: 1.3 }}>
              <StatutCycle statut={c.statut} />
            </View>
          </Row>
        );
      })}
    </View>
  );
}

/** La boîte du cycle en cours, son QR et l'avancement mesuré sur la durée programmée. */
function BoiteEnCours({ cycle }: { cycle: CycleAutoclave | undefined }) {
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();
  const boite = cycle?.cycle_boites?.find((cb) => cb.boite)?.boite ?? null;
  const ecoule = cycle ? (Date.now() - new Date(cycle.debut).getTime()) / 60_000 : 0;
  const duree = (cycle as (CycleAutoclave & { duree_min?: number | null }) | undefined)?.duree_min ?? null;

  return (
    <Section icone="cube-outline" titre={t('trayRunning')}>
      {!cycle || !boite ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('trayRunningNone')}
        </Text>
      ) : (
        <View style={styles.gap}>
          <Row style={[styles.enCours, rowDirection]}>
            <View style={[styles.flex1, styles.gap]}>
              <Text variant="labelLg" tone="onSurface">
                {boite.code} – {boite.libelle}
              </Text>
              <Text variant="labelSm" tone="onSurfaceVariant">
                {codeCycle(cycle)} · {cycle.autoclave?.code ?? ''} · {formatDate(cycle.debut)} {heure(cycle.debut)}
              </Text>
              <StatusChip label={t('sterilCycleRunning')} tone="info" glyph="↻" />
            </View>
            <QrMini secret={boite.qr_hash} taille={80} />
          </Row>
          {duree ? <Progression valeur={(ecoule / duree) * 100} /> : null}
          <Button label={t('panelSeeContents')} variant="secondary" onPress={() => router.push(`/boites/${boite.id}` as never)} />
        </View>
      )}
    </Section>
  );
}

const LIBELLE: Record<string, (a: Activite, t: ReturnType<typeof useTranslation>['t']) => string> = {
  debut_cycle: (a, t) => t('activityCycleStart', { n: a.cycle_numero ?? '' }),
  fin_cycle: (a, t) => t('activityCycleEnd', { n: a.cycle_numero ?? '' }),
  echec_cycle: (a, t) => t('activityCycleFail', { n: a.cycle_numero ?? '' }),
  scan: (_a, t) => t('activityScan'),
};

function DernieresActivites() {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const { data: activites } = useActiviteRecente(6);

  return (
    <Section icone="history" titre={t('activityTitle')}>
      {!activites ? (
        <SkeletonList rows={3} />
      ) : activites.length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('activityNone')}
        </Text>
      ) : (
        activites.map((a) => (
          <Row key={`${a.quand}-${a.genre}`} style={[styles.activite, rowDirection]}>
            <MaterialCommunityIcons
              name="circle"
              size={10}
              color={a.genre === 'echec_cycle' ? color.error : color.success}
            />
            <Text variant="monoData" tone="onSurfaceVariant">
              {heure(a.quand)}
            </Text>
            <Text variant="bodyMd" tone="onSurface" numberOfLines={1} style={styles.flex1}>
              {(LIBELLE[a.genre] ?? ((_x, tr) => tr('activityCheck')))(a, t)}
            </Text>
            <Text variant="monoData" tone="onSurfaceVariant" numberOfLines={1}>
              {a.boite_code ?? ''}
            </Text>
          </Row>
        ))
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  page: { gap: space.md },
  bloc: { gap: space.md },
  ligne: { alignItems: 'flex-start', flexDirection: 'row' },
  flex1: { flex: 1 },
  flex16: { flex: 1.6 },
  colonne: { gap: space.md },
  gap: { gap: space.sm },
  entete: {
    borderBottomColor: color.outlineVariant,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: space.sm,
    paddingBottom: space.sm,
    paddingHorizontal: space.sm,
  },
  rangee: {
    alignItems: 'center',
    borderBottomColor: color.outlineVariant,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: 48,
    paddingHorizontal: space.sm,
  },
  enCours: { alignItems: 'flex-start', flexDirection: 'row', gap: space.md },
  activite: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: 36 },
  surveille: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: 44 },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
  code: { minWidth: 130 },
  rond: { borderRadius: radius.full },
});
