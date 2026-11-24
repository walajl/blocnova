import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Button, Row, SkeletonList, StatusChip, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useBoitesDesInterventions, useTelemetry } from '@/features/dashboard/hooks/useDashboard';
import { useInterventionsDuJour } from '@/features/interventions/hooks/useInterventions';
import { nomAffiche } from '@/features/navigation/components/Coquille';
import { useBoites, useComposition } from '@/features/sterilisation/hooks/useSterilisation';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

import { siennes } from './DashboardChirurgien';
import { ActionsRapides, Banniere, CarteStat, Conseil, QrMini, RangeeStats, Section } from './Elements';
import { nomDeSalle, plageHoraire, TableauInterventions } from './TableauInterventions';

/**
 * Le tableau de bord de l'instrumentiste (maquette du 24/11) : ses
 * interventions, la boîte de la prochaine avec son contenu à vérifier, et les
 * gestes du jour à portée de main.
 */
export function DashboardInstrumentiste({ champ = 'instrumentiste_id' }: { champ?: 'instrumentiste_id' | 'panseur_id' }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { profile, role } = useAuth();
  const { data: jour, isPending } = useInterventionsDuJour();
  const { data: telemetrie } = useTelemetry();
  const { data: toutesBoites } = useBoites();

  const mesCas = siennes(jour, profile?.id, champ);
  const { data: boites } = useBoitesDesInterventions(mesCas.map((i) => i.id));
  const actives = mesCas.filter((i) => i.statut !== 'terminee');
  const sansBoite = actives.filter((i) => !(boites?.get(i.id)?.length ?? 0)).length;
  const tracees = mesCas.filter((i) => (boites?.get(i.id)?.length ?? 0) > 0).length;
  const prochaine = actives[0];
  const boiteDuJour = prochaine ? (boites?.get(prochaine.id)?.find(Boolean) ?? null) : null;
  const large = width >= 1280;

  const demanderBoite = () =>
    router.push({
      pathname: '/messages',
      params: prochaine
        ? {
            texte: t('messagesRequestTray', {
              acte: prochaine.acte?.libelle ?? '',
              heure: plageHoraire(prochaine).slice(0, 5),
              salle: nomDeSalle(prochaine.salle),
            }),
            intervention: prochaine.id,
          }
        : {},
    } as never);

  return (
    <View style={styles.page}>
      <Banniere
        titre={t('dashHello', { nom: nomAffiche(profile, role) })}
        sousTitre={t(champ === 'panseur_id' ? 'dashSubPanseur' : 'dashSubInstrumentiste')}
        citation={t('dashQuote')}
      />
      <RangeeStats>
        <CarteStat
          icone="calendar-month-outline"
          titre={t('dashStatCases')}
          valeur={mesCas.length}
          detail={t('dashStatCasesSub', {
            encours: mesCas.filter((i) => i.statut === 'en_cours').length,
            avenir: mesCas.filter((i) => i.statut === 'planifiee' || i.statut === 'patient_pret').length,
          })}
        />
        <CarteStat
          icone="cube-outline"
          titre={t('dashStatToAssociate')}
          valeur={sansBoite}
          detail={t('dashStatToAssociateSub', { total: actives.length })}
          detailTon={sansBoite > 0 ? 'warning' : undefined}
        />
        <CarteStat
          icone="progress-clock"
          titre={t('dashStatInSteril')}
          valeur={telemetrie?.boites_en_sterilisation ?? '—'}
          detail={t('dashStatInSterilSub', { total: toutesBoites?.length ?? 0 })}
        />
        <CarteStat
          icone="shield-check-outline"
          titre={t('quickTraceability')}
          valeur={mesCas.length ? `${Math.round((tracees / mesCas.length) * 100)}%` : '—'}
          detail={t('dashStatTraceSub')}
        />
      </RangeeStats>

      <View style={[styles.milieu, large && styles.ligne]}>
        <Section icone="clipboard-list-outline" titre={t('navMesInterventions')} style={large ? styles.flex16 : undefined}>
          {isPending ? <SkeletonList rows={3} /> : <TableauInterventions interventions={mesCas} boites={boites} avecChirurgien={false} />}
        </Section>
        <View style={[styles.colonne, large && styles.flex1]}>
          <BoiteDuJour boite={boiteDuJour} />
        </View>
      </View>

      <View style={[styles.milieu, large && styles.ligne]}>
        <Section icone="lightning-bolt-outline" titre={t('myQuickActions')} style={large ? styles.flex16 : undefined}>
          <ActionsRapides
            actions={[
              { icone: 'qrcode-scan', label: t('qaScan'), onPress: () => router.push('/scanner' as never) },
              { icone: 'cube-outline', label: t('qaContents'), onPress: () => router.push((boiteDuJour ? `/boites/${boiteDuJour.id}` : '/boites') as never) },
              {
                icone: 'alert-outline',
                label: t('qaReport'),
                onPress: () => router.push((prochaine ? `/interventions/${prochaine.id}` : '/alertes') as never),
              },
              { icone: 'message-text-outline', label: t('qaRequestTray'), onPress: demanderBoite },
            ]}
          />
        </Section>
        <View style={[styles.colonne, large && styles.flex1]}>
          <Conseil texte={t('tipContents')} />
        </View>
      </View>
    </View>
  );
}

/** « Ma boîte du jour » : la boîte associée à la prochaine intervention, son QR et son contenu attendu. */
function BoiteDuJour({ boite }: { boite: { id: string; code: string; libelle: string; qr_hash: string; statut: string } | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();
  const { data: composition } = useComposition(boite?.id);

  return (
    <Section
      icone="cube-outline"
      titre={t('myTray')}
      action={boite ? <StatusChip label={t('boxSterile')} tone="success" glyph="✓" /> : null}
    >
      {!boite ? (
        <View style={styles.gap}>
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('myTrayNone')}
          </Text>
          <Button label={t('qaScan')} onPress={() => router.push('/scanner' as never)} />
        </View>
      ) : (
        <View style={styles.gap}>
          <Text variant="labelLg" tone="onSurface">
            {boite.code} – {boite.libelle}
          </Text>
          <Row style={[styles.boite, rowDirection]}>
            <QrMini secret={boite.qr_hash} taille={88} />
            <View style={[styles.flex1, styles.gapPetit]}>
              <Text variant="monoData" tone="onSurface">
                {t('myTrayCode', { code: boite.code })}
              </Text>
              <Text variant="labelSm" tone="onSurfaceVariant">
                {t('myTrayContents')}
              </Text>
              {composition ? (
                composition.slice(0, 6).map((l) => (
                  <Row key={l.instrument_id} style={[styles.instrument, rowDirection]}>
                    <MaterialCommunityIcons name="check" size={16} color={color.success} />
                    <Text variant="bodyMd" tone="onSurface" numberOfLines={1} style={styles.flex1}>
                      {l.instrument.libelle}
                    </Text>
                    <Text variant="monoData" tone="onSurfaceVariant">
                      × {l.quantite_attendue}
                    </Text>
                  </Row>
                ))
              ) : (
                <SkeletonList rows={3} />
              )}
            </View>
          </Row>
          <Button label={t('myTrayDetail')} block onPress={() => router.push(`/boites/${boite.id}` as never)} />
        </View>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  page: { gap: space.md },
  milieu: { gap: space.md },
  ligne: { alignItems: 'flex-start', flexDirection: 'row' },
  flex1: { flex: 1 },
  flex16: { flex: 1.6 },
  colonne: { gap: space.md },
  gap: { gap: space.sm },
  gapPetit: { gap: 4 },
  boite: { alignItems: 'flex-start', flexDirection: 'row', gap: space.md },
  instrument: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
});
