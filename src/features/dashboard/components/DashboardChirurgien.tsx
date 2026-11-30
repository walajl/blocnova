import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Button, Row, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { aujourdhui } from '@/features/absences/absences';
import { useAuth } from '@/features/auth/AuthProvider';
import { useBoitesDesInterventions } from '@/features/dashboard/hooks/useDashboard';
import { InterventionStatusChip } from '@/features/interventions/components/InterventionStatusChip';
import { useInterventionsDuJour } from '@/features/interventions/hooks/useInterventions';
import type { BoiteDuCas } from '@/features/interventions/services/interventions';
import type { Intervention } from '@/features/interventions/types';
import { nomAffiche } from '@/features/navigation/components/Coquille';
import { usePreparationJour } from '@/features/qualite/qualite';
import { useSalles, type Salle } from '@/features/supervision/hooks/useSupervision';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, radius, space, ton as TON } from '@/theme/tokens';

import { Banniere, CarteStat, LigneVerifiee, QrMini, RangeeStats, Section, TuilesAcces } from './Elements';
import { nomDeSalle, numeroIntervention, plageHoraire, TableauInterventions } from './TableauInterventions';

const JOUR_MS = 86_400_000;

/** Les interventions du jour d'une personne, sans les annulées. */
export function siennes(liste: Intervention[] | undefined, profileId: string | undefined, champ: 'chirurgien_id' | 'instrumentiste_id' | 'panseur_id') {
  return (liste ?? []).filter((i) => i.statut !== 'annulee' && i[champ] === profileId);
}

/**
 * Le tableau de bord du chirurgien, tel que la maquette du 24/11 le dessine :
 * la bannière et quatre chiffres sur toute la largeur ; ses interventions et le
 * détail de celle qu'il choisit ; puis la salle, l'équipe et le matériel, la
 * journée du bloc et les accès rapides.
 */
export function DashboardChirurgien() {
  const { t } = useTranslation();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { profile, role } = useAuth();
  const { data: jour, isPending } = useInterventionsDuJour();
  const { data: demain } = useInterventionsDuJour(new Date(Date.now() + JOUR_MS));
  const { data: besoins } = usePreparationJour(aujourdhui());

  const mesCas = siennes(jour, profile?.id, 'chirurgien_id');
  const { data: boites } = useBoitesDesInterventions(mesCas.map((i) => i.id));
  const [selection, setSelection] = useState<string | null>(null);
  const choisie = mesCas.find((i) => i.id === selection) ?? mesCas.find((i) => i.statut !== 'terminee') ?? mesCas[0];

  const enCours = mesCas.filter((i) => i.statut === 'en_cours').length;
  const aVenir = mesCas.filter((i) => i.statut === 'planifiee' || i.statut === 'patient_pret').length;
  const patientsDemain = new Set(siennes(demain, profile?.id, 'chirurgien_id').map((i) => i.patient?.id)).size;
  const patientsAuj = new Set(mesCas.map((i) => i.patient?.id)).size;
  // Les besoins de ses interventions (préparation du jour, par type de boîte).
  const mesBesoins = (besoins ?? []).filter((b) => mesCas.some((i) => i.id === b.intervention_id));
  const necessaires = mesBesoins.reduce((s, b) => s + b.quantite, 0);
  const associees = mesBesoins.reduce((s, b) => s + Math.min(b.associees, b.quantite), 0);
  const taux = necessaires ? Math.round((associees / necessaires) * 100) : 0;
  const large = width >= 1200;

  return (
    <View style={styles.page}>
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
          valeur={patientsAuj}
          detail={t('dashStatPatientsSub', { auj: patientsAuj, demain: patientsDemain })}
        />
        <CarteStat
          icone="cube-outline"
          titre={t('dashStatNeeded')}
          valeur={necessaires}
          detail={t('dashStatNeededSub', { faites: associees, reste: necessaires - associees })}
        />
        <CarteStat
          icone="shield-check-outline"
          titre={t('dashStatReady')}
          valeur={necessaires ? `${taux}%` : '—'}
          detail={t('dashStatReadySub', { pretes: associees, total: necessaires })}
          detailTon={necessaires > 0 && associees === necessaires ? 'success' : undefined}
        />
      </RangeeStats>

      <View style={[styles.rangee, large && styles.ligne]}>
        <Section
          icone="calendar-check-outline"
          titre={t('navMesInterventions')}
          style={large ? styles.gauche : undefined}
          action={<Button label={t('seeAll')} variant="secondary" onPress={() => router.push('/interventions' as never)} />}
        >
          {isPending ? (
            <SkeletonList rows={3} />
          ) : (
            <TableauInterventions interventions={mesCas} boites={boites} selection={choisie?.id ?? null} onSelection={setSelection} />
          )}
        </Section>
        <View style={large ? styles.droite : undefined}>
          <DetailsIntervention intervention={choisie} boite={choisie ? (boites?.get(choisie.id)?.find(Boolean) ?? null) : null} />
        </View>
      </View>

      <View style={[styles.rangee, large && styles.ligne]}>
        <View style={large ? styles.tiers : undefined}>
          <InformationsImportantes intervention={choisie} avecBoite={!!choisie && (boites?.get(choisie.id)?.length ?? 0) > 0} />
        </View>
        <View style={large ? styles.milieu : undefined}>
          <Planification />
        </View>
        <View style={large ? styles.tiers : undefined}>
          <Section icone="lightning-bolt" titre={t('quickAccess')}>
            <TuilesAcces
              tuiles={[
                { icone: 'calendar-month-outline', label: t('quickProgramme'), onPress: () => router.push('/agenda' as never) },
                { icone: 'cube-outline', label: t('navBoitesOperatoires'), onPress: () => router.push('/boites' as never) },
                { icone: 'qrcode-scan', label: t('quickTraceability'), onPress: () => router.push('/tracabilite' as never) },
                { icone: 'bell-outline', label: t('quickAlerts'), onPress: () => router.push('/alertes' as never) },
              ]}
            />
          </Section>
        </View>
      </View>
    </View>
  );
}

/** « Détails de l'intervention » : l'acte, son numéro, sa salle et son heure, le patient, la boîte et son QR. */
function DetailsIntervention({ intervention: i, boite }: { intervention: Intervention | undefined; boite: BoiteDuCas['boite'] }) {
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();

  return (
    <Section icone="calendar-text-outline" titre={t('panelDetails')}>
      {!i ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('panelChoose')}
        </Text>
      ) : (
        <View style={styles.details}>
          <Text variant="titleMd" tone="primary">
            {i.acte?.specialite ? `${i.acte.specialite} – ${i.acte.libelle}` : i.acte?.libelle}
          </Text>
          <Row style={[styles.meta, rowDirection]}>
            {i.numero ? <Meta icone="card-text-outline" texte={`ID : ${numeroIntervention(i.numero)}`} /> : null}
            <Meta icone="door-open" texte={nomDeSalle(i.salle)} />
            <Meta icone="clock-outline" texte={plageHoraire(i)} />
          </Row>
          <Row style={[styles.corps, rowDirection]}>
            <View style={styles.faits}>
              <Fait icone="account-outline" label={t('colPatient')} valeur={i.patient?.mrn ?? '—'} />
              <Fait icone="doctor" label={t('colChirurgien')} valeur={i.chirurgien ? `Dr. ${i.chirurgien.nom}` : '—'} />
              <Fait icone="cube-outline" label={t('colBoite')} valeur={boite?.code ?? '—'} />
              <InterventionStatusChip statut={i.statut} />
            </View>
            {boite ? <QrMini secret={boite.qr_hash} taille={92} /> : null}
          </Row>
          {boite ? (
            <Button label={`${t('panelSeeContents')} →`} block onPress={() => router.push(`/boites/${boite.id}` as never)} />
          ) : (
            <Text variant="bodyMd" tone="onSurfaceVariant">
              {t('panelNoTray')}
            </Text>
          )}
        </View>
      )}
    </Section>
  );
}

function Meta({ icone, texte }: { icone: 'card-text-outline' | 'door-open' | 'clock-outline'; texte: string }) {
  const rowDirection = useRowDirection();
  return (
    <Row style={[styles.metaItem, rowDirection]}>
      <MaterialCommunityIcons name={icone} size={16} color={color.onSurfaceVariant} />
      <Text variant="labelSm" tone="onSurfaceVariant">
        {texte}
      </Text>
    </Row>
  );
}

function Fait({ icone, label, valeur }: { icone: 'account-outline' | 'doctor' | 'cube-outline'; label: string; valeur: string }) {
  const rowDirection = useRowDirection();
  return (
    <Row style={[styles.fait, rowDirection]}>
      <MaterialCommunityIcons name={icone} size={18} color={color.primary} />
      <Text variant="labelSm" tone="onSurfaceVariant">
        {label}
      </Text>
      <Text variant="monoData" tone="onSurface">
        {valeur}
      </Text>
    </Row>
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
  const salleOk = salle?.statut === 'libre' || intervention?.statut === 'en_cours';

  return (
    <Section icone="information-outline" titre={t('infoTitle')}>
      {!intervention ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('panelChoose')}
        </Text>
      ) : (
        <View style={styles.lignes}>
          <LigneVerifiee
            icone="alert-outline"
            ton={salleOk ? 'bleu' : 'rose'}
            titre={t('infoRoom')}
            detail={salle ? t(SALLE_DETAIL[salle.statut], { salle: nomDeSalle(intervention.salle) }) : nomDeSalle(intervention.salle)}
            ok={salleOk}
          />
          <LigneVerifiee
            icone="account-group-outline"
            ton="bleu"
            titre={t('infoTeam')}
            detail={manque.length ? t('infoTeamMissing', { qui: manque.join(', ') }) : t('infoTeamComplete')}
            ok={manque.length === 0}
          />
          <LigneVerifiee
            icone="plus-circle-outline"
            ton="teal"
            titre={t('infoTrays')}
            detail={avecBoite ? t('infoTraysOk') : t('infoTraysNone')}
            ok={avecBoite}
          />
        </View>
      )}
    </Section>
  );
}

/** « Planification du bloc » : les interventions du jour choisi, de haut en bas, avec leur statut. */
export function Planification() {
  const { t, locale } = useTranslation();
  const rowDirection = useRowDirection();
  const [decalage, setDecalage] = useState(0);
  const jour = new Date(Date.now() + decalage * JOUR_MS);
  const { data: programme } = useInterventionsDuJour(jour);
  const libelle =
    decalage === 0
      ? t('planToday')
      : jour.toLocaleDateString(locale === 'ar' ? 'ar-TN' : 'fr-FR', { timeZone: 'Africa/Tunis', weekday: 'short', day: 'numeric', month: 'short' });
  const cas = (programme ?? []).filter((i) => i.statut !== 'annulee');

  return (
    <Section
      icone="calendar-month-outline"
      titre={t('planTitle')}
      action={
        <Row style={[styles.jours, rowDirection]}>
          <Fleche icone="chevron-left" onPress={() => setDecalage((d) => d - 1)} />
          <View style={styles.jour}>
            <Text variant="labelLg" tone="onSurface" style={styles.jourTexte}>
              {libelle}
            </Text>
          </View>
          <Fleche icone="chevron-right" onPress={() => setDecalage((d) => d + 1)} />
        </Row>
      }
    >
      {!programme ? (
        <SkeletonList rows={3} />
      ) : cas.length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('dashNoCases')}
        </Text>
      ) : (
        <View>
          {cas.map((i, n) => (
            <Row key={i.id} style={[styles.creneau, rowDirection]}>
              {/* Le fil de la journée : un point par intervention. */}
              <View style={styles.fil}>
                <View style={[styles.trait, n === 0 && styles.traitDebut, n === cas.length - 1 && styles.traitFin]} />
                <View style={styles.point} />
              </View>
              <View style={styles.creneauCarte}>
                <Text variant="monoData" tone="onSurface" style={styles.heure}>
                  {plageHoraire(i)}
                </Text>
                <View style={styles.separateur} />
                <Text variant="bodyMd" tone="onSurface" numberOfLines={1} style={styles.flex}>
                  {i.acte?.specialite ?? i.acte?.libelle} ({nomDeSalle(i.salle)})
                </Text>
                <InterventionStatusChip statut={i.statut} />
              </View>
            </Row>
          ))}
        </View>
      )}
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
  flex: { flex: 1 },
  rangee: { gap: space.md },
  ligne: { alignItems: 'stretch', flexDirection: 'row' },
  // 68 % / 32 %, comme la maquette.
  gauche: { flex: 68 },
  droite: { flex: 32 },
  tiers: { flex: 1 },
  milieu: { flex: 1.35 },
  details: { gap: space.sm },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  metaItem: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  corps: { alignItems: 'center', borderTopColor: color.outlineVariant, borderTopWidth: 1, flexDirection: 'row', gap: space.md, paddingTop: space.sm },
  faits: { flex: 1, gap: space.xs },
  fait: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  lignes: { gap: space.xs },
  jours: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  jour: {
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 32,
    paddingHorizontal: space.md,
  },
  jourTexte: { textAlign: 'center', textTransform: 'capitalize' },
  fleche: {
    alignItems: 'center',
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  creneau: { alignItems: 'stretch', flexDirection: 'row', gap: space.sm },
  fil: { alignItems: 'center', width: 14 },
  trait: { backgroundColor: TON.bleu.trait, flex: 1, width: 2 },
  traitDebut: { marginTop: 22 },
  traitFin: { marginBottom: 22 },
  point: { backgroundColor: TON.bleu.trait, borderRadius: radius.full, height: 10, position: 'absolute', top: 18, width: 10 },
  creneauCarte: {
    alignItems: 'center',
    backgroundColor: color.surfaceContainerLow,
    borderColor: color.outlineVariant,
    borderRadius: radius.xl,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: space.sm,
    marginVertical: 4,
    minHeight: 44,
    paddingHorizontal: space.sm,
  },
  heure: { minWidth: 112 },
  separateur: { alignSelf: 'stretch', backgroundColor: TON.bleu.trait, marginVertical: space.sm, width: 2 },
});
