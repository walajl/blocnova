import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Row, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useBoitesDesInterventions } from '@/features/dashboard/hooks/useDashboard';
import { SalleTimeline } from '@/features/interventions/components/SalleTimeline';
import { useInterventionsDuJour } from '@/features/interventions/hooks/useInterventions';
import type { Intervention } from '@/features/interventions/types';
import { nomAffiche } from '@/features/navigation/components/Coquille';
import { useSalles, type Salle } from '@/features/supervision/hooks/useSupervision';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, space } from '@/theme/tokens';

import { Banniere, CarteStat, LigneVerifiee, ListeAcces, RangeeStats, Section } from './Elements';
import { PanneauIntervention } from './PanneauIntervention';
import { nomDeSalle, TableauInterventions } from './TableauInterventions';

const JOUR_MS = 86_400_000;

/** Les interventions du jour d'une personne, sans les annulées. */
export function siennes(liste: Intervention[] | undefined, profileId: string | undefined, champ: 'chirurgien_id' | 'instrumentiste_id' | 'panseur_id') {
  return (liste ?? []).filter((i) => i.statut !== 'annulee' && i[champ] === profileId);
}

/**
 * Le tableau de bord du chirurgien, tel que la maquette du 24/11 le dessine :
 * ses interventions du jour et leur préparation, le détail de celle qu'il
 * choisit avec sa boîte, puis l'état de la salle, l'équipe et le matériel.
 */
export function DashboardChirurgien() {
  const { t } = useTranslation();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { profile, role } = useAuth();
  const { data: jour, isPending } = useInterventionsDuJour();
  const { data: demain } = useInterventionsDuJour(new Date(Date.now() + JOUR_MS));

  const mesCas = siennes(jour, profile?.id, 'chirurgien_id');
  const { data: boites } = useBoitesDesInterventions(mesCas.map((i) => i.id));
  const [selection, setSelection] = useState<string | null>(null);
  const choisie = mesCas.find((i) => i.id === selection) ?? mesCas.find((i) => i.statut !== 'terminee') ?? mesCas[0];

  const enCours = mesCas.filter((i) => i.statut === 'en_cours').length;
  const aVenir = mesCas.filter((i) => i.statut === 'planifiee' || i.statut === 'patient_pret').length;
  const patientsDemain = new Set(siennes(demain, profile?.id, 'chirurgien_id').map((i) => i.patient?.id)).size;
  const avecBoite = mesCas.filter((i) => (boites?.get(i.id)?.length ?? 0) > 0).length;
  const taux = mesCas.length ? Math.round((avecBoite / mesCas.length) * 100) : 0;
  const large = width >= 1280;

  return (
    <View style={styles.page}>
      <View style={[styles.haut, large && styles.hautLarge]}>
        <View style={[styles.principal, large && styles.flex2]}>
          <Banniere
            titre={t('dashHello', { nom: nomAffiche(profile, role) })}
            sousTitre={t('dashSubChirurgien')}
            citation={t('dashQuote')}
          />
          <RangeeStats>
            <CarteStat
              icone="calendar-month-outline"
              titre={t('dashStatCases')}
              valeur={mesCas.length}
              detail={t('dashStatCasesSub', { encours: enCours, avenir: aVenir })}
            />
            <CarteStat
              icone="account-multiple-outline"
              titre={t('dashStatPatients')}
              valeur={new Set(mesCas.map((i) => i.patient?.id)).size}
              detail={t('dashStatPatientsSub', { auj: new Set(mesCas.map((i) => i.patient?.id)).size, demain: patientsDemain })}
            />
            <CarteStat
              icone="cube-outline"
              titre={t('dashStatTrays')}
              valeur={avecBoite}
              detail={t('dashStatTraysSub', { sans: mesCas.length - avecBoite })}
            />
            <CarteStat
              icone="check-circle-outline"
              titre={t('dashStatReady')}
              valeur={`${taux}%`}
              detail={t('dashStatReadySub', { pretes: avecBoite, total: mesCas.length, restent: mesCas.length - avecBoite })}
              detailTon={avecBoite === mesCas.length && mesCas.length > 0 ? 'success' : undefined}
            />
          </RangeeStats>
          <Section icone="clipboard-list-outline" titre={t('navMesInterventions')}>
            {isPending ? (
              <SkeletonList rows={3} />
            ) : (
              <TableauInterventions
                interventions={mesCas}
                boites={boites}
                selection={choisie?.id ?? null}
                onSelection={setSelection}
              />
            )}
          </Section>
          <View style={[styles.bas, large && styles.basLarge]}>
            <InformationsImportantes intervention={choisie} avecBoite={!!choisie && (boites?.get(choisie.id)?.length ?? 0) > 0} />
            <Planification />
          </View>
        </View>
        <View style={[styles.panneau, large && styles.droite]}>
          <PanneauIntervention intervention={choisie} boites={choisie ? boites?.get(choisie.id) : undefined} />
          <Section icone="lightning-bolt-outline" titre={t('quickAccess')}>
            <ListeAcces
              liens={[
                { icone: 'calendar-month-outline', label: t('quickProgramme'), onPress: () => router.push('/agenda' as never) },
                { icone: 'cube-outline', label: t('navBoitesOperatoires'), onPress: () => router.push('/boites' as never) },
                { icone: 'shield-check-outline', label: t('quickTraceability'), onPress: () => router.push('/tracabilite' as never) },
              ]}
            />
          </Section>
        </View>
      </View>
    </View>
  );
}

const SALLE_DETAIL: Record<Salle['statut'], TranslationKey> = {
  libre: 'infoRoomLibre',
  occupee: 'infoRoomOccupee',
  nettoyage: 'infoRoomNettoyage',
  maintenance: 'infoRoomMaintenance',
};

/**
 * Trois vérifications réelles pour l'intervention choisie : la salle (son état
 * dans la base), l'équipe (instrumentiste et panseur désignés ; la base refuse
 * d'y mettre un absent), le matériel (une boîte associée par scan, donc stérile
 * et non périmée à ce moment-là).
 */
export function InformationsImportantes({ intervention, avecBoite }: { intervention: Intervention | undefined; avecBoite: boolean }) {
  const { t } = useTranslation();
  const { data: salles } = useSalles();
  const salle = salles?.find((s) => s.id === intervention?.salle?.id);
  const manque = intervention
    ? [!intervention.instrumentiste_id && t('roleInstrumentiste'), !intervention.panseur_id && t('rolePanseur')].filter(Boolean)
    : [];

  return (
    <Section icone="alert-circle-outline" titre={t('infoTitle')} style={styles.flex1}>
      {!intervention ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('panelChoose')}
        </Text>
      ) : (
        <View style={styles.lignes}>
          <LigneVerifiee
            icone="door-open"
            titre={t('infoRoom')}
            detail={salle ? t(SALLE_DETAIL[salle.statut], { salle: nomDeSalle(intervention.salle) }) : nomDeSalle(intervention.salle)}
            ok={salle?.statut === 'libre' || intervention.statut === 'en_cours'}
          />
          <LigneVerifiee
            icone="account-group-outline"
            titre={t('infoTeam')}
            detail={manque.length ? t('infoTeamMissing', { qui: manque.join(', ') }) : t('infoTeamComplete')}
            ok={manque.length === 0}
          />
          <LigneVerifiee
            icone="cube-outline"
            titre={t('infoTrays')}
            detail={avecBoite ? t('infoTraysOk') : t('infoTraysNone')}
            ok={avecBoite}
          />
        </View>
      )}
    </Section>
  );
}

/** « Planification du bloc » : la frise des salles, jour par jour. */
export function Planification() {
  const { t, locale } = useTranslation();
  const rowDirection = useRowDirection();
  const [decalage, setDecalage] = useState(0);
  const jour = new Date(Date.now() + decalage * JOUR_MS);
  const { data: programme } = useInterventionsDuJour(jour);
  const { data: salles } = useSalles();
  const libelle =
    decalage === 0
      ? t('planToday')
      : jour.toLocaleDateString(locale === 'ar' ? 'ar-TN' : 'fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <Section
      icone="calendar-check-outline"
      titre={t('planTitle')}
      style={styles.flex14}
      action={
        <Row style={[styles.jours, rowDirection]}>
          <Fleche icone="chevron-left" onPress={() => setDecalage((d) => d - 1)} />
          <Text variant="labelLg" tone="onSurface" style={styles.jour}>
            {libelle}
          </Text>
          <Fleche icone="chevron-right" onPress={() => setDecalage((d) => d + 1)} />
        </Row>
      }
    >
      {programme && salles ? <SalleTimeline interventions={programme} salles={salles} /> : <SkeletonList rows={3} />}
    </Section>
  );
}

function Fleche({ icone, onPress }: { icone: 'chevron-left' | 'chevron-right'; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={styles.fleche}>
      <MaterialCommunityIcons name={icone} size={20} color={color.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { gap: space.md },
  flex1: { flex: 1, flexBasis: 280 },
  droite: { flex: 32 },
  // 68 % / 32 %, comme la maquette.
  flex2: { flex: 68 },
  flex14: { flex: 1.4, flexBasis: 360 },
  haut: { gap: space.md },
  hautLarge: { alignItems: 'flex-start', flexDirection: 'row' },
  principal: { gap: space.md },
  panneau: { gap: space.md, minWidth: 320 },
  bas: { gap: space.md },
  basLarge: { alignItems: 'stretch', flexDirection: 'row' },
  lignes: { gap: space.xs },
  jours: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  jour: { minWidth: 96, textAlign: 'center', textTransform: 'capitalize' },
  fleche: {
    alignItems: 'center',
    borderColor: color.outlineVariant,
    borderRadius: 8,
    borderWidth: 1,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
});
