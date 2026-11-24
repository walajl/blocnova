import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Row, Screen, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { Section } from '@/features/dashboard/components/Elements';
import { nomDeSalle, plageHoraire } from '@/features/dashboard/components/TableauInterventions';
import { RemarqueCard } from '@/features/interventions/components/Carnet';
import { InterventionStatusChip } from '@/features/interventions/components/InterventionStatusChip';
import { useInterventionsDuJour } from '@/features/interventions/hooks/useInterventions';
import { useNonConformites } from '@/features/qualite/qualite';
import { BoiteStatusChip } from '@/features/sterilisation/components/BoiteStatusChip';
import { useBoites } from '@/features/sterilisation/hooks/useSterilisation';
import { useSalles } from '@/features/supervision/hooks/useSupervision';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

/**
 * La relève (Recommandations, priorité 2) : sur un seul écran, ce que l'équipe
 * qui arrive doit savoir — les interventions en cours, les boîtes hors circuit,
 * les non-conformités ouvertes, les salles à nettoyer — puis la remarque de
 * transmission, envoyée à l'équipe suivante et gardée.
 */
export default function ReleveScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();
  const { data: cas } = useInterventionsDuJour();
  const { data: boites } = useBoites();
  const { data: ncs } = useNonConformites();
  const { data: salles } = useSalles();

  const enCours = (cas ?? []).filter((i) => i.statut === 'en_cours' || i.statut === 'patient_pret');
  const horsCircuit = (boites ?? []).filter((b) => b.statut === 'indisponible' || b.statut === 'en_attente_liberation');
  const ouvertes = (ncs ?? []).filter((n) => !n.resolue_at);
  const aNettoyer = (salles ?? []).filter((s) => s.statut === 'nettoyage');

  const vide = (cle: Parameters<typeof t>[0]) => (
    <Text variant="bodyMd" tone="onSurfaceVariant">
      {t(cle)}
    </Text>
  );

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('navReleve')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('handoverIntro')}
        </Text>
      </View>

      <Section icone="play-circle-outline" titre={`${t('handoverRunning')} · ${enCours.length}`}>
        {!cas ? <SkeletonList rows={2} /> : enCours.length === 0 ? vide('handoverNothing') : enCours.map((i) => (
          <Pressable key={i.id} accessibilityRole="link" onPress={() => router.push(`/interventions/${i.id}` as never)} style={[styles.ligne, rowDirection]}>
            <Text variant="monoData" tone="onSurface">{plageHoraire(i)}</Text>
            <Text variant="bodyMd" tone="onSurface" style={styles.flex} numberOfLines={1}>
              {i.acte?.libelle} · {nomDeSalle(i.salle)}
            </Text>
            <InterventionStatusChip statut={i.statut} />
          </Pressable>
        ))}
      </Section>

      <Section icone="cube-off-outline" titre={`${t('handoverTrays')} · ${horsCircuit.length}`}>
        {!boites ? <SkeletonList rows={2} /> : horsCircuit.length === 0 ? vide('handoverNothing') : horsCircuit.map((b) => (
          <Pressable key={b.id} accessibilityRole="link" onPress={() => router.push(`/boites/${b.id}` as never)} style={[styles.ligne, rowDirection]}>
            <Text variant="monoData" tone="onSurface">{b.code}</Text>
            <Text variant="bodyMd" tone="onSurface" style={styles.flex} numberOfLines={1}>
              {b.motif_indisponibilite ?? b.libelle}
            </Text>
            <BoiteStatusChip boite={b} />
          </Pressable>
        ))}
      </Section>

      <Section icone="alert-octagon-outline" titre={`${t('handoverNc')} · ${ouvertes.length}`}>
        {!ncs ? <SkeletonList rows={2} /> : ouvertes.length === 0 ? vide('handoverNothing') : ouvertes.slice(0, 10).map((n) => (
          <Pressable key={n.id} accessibilityRole="link" onPress={() => router.push('/non-conformites' as never)} style={[styles.ligne, rowDirection]}>
            <Text variant="bodyMd" tone="onSurface" style={styles.flex} numberOfLines={2}>{n.description}</Text>
            <Text variant="labelSm" tone="onSurfaceVariant">
              {n.assigne ? `${n.assigne.prenom} ${n.assigne.nom}` : t('handoverUnassigned')}
            </Text>
          </Pressable>
        ))}
      </Section>

      <Section icone="broom" titre={`${t('handoverRooms')} · ${aNettoyer.length}`}>
        {!salles ? <SkeletonList rows={1} /> : aNettoyer.length === 0 ? vide('handoverNothing') : (
          <Text variant="bodyMd" tone="onSurface">{aNettoyer.map((s) => s.nom ?? s.code).join(' · ')}</Text>
        )}
      </Section>

      {/* La transmission elle-même : une remarque à l'équipe suivante, gardée. */}
      <RemarqueCard interventionId={null} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
  flex: { flex: 1 },
  ligne: {
    alignItems: 'center',
    borderTopColor: color.outlineVariant,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: 48,
  },
});
