import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Row, Text, useRowDirection } from '@/components/ui';
import { InterventionStatusChip } from '@/features/interventions/components/InterventionStatusChip';
import type { BoiteDuCas } from '@/features/interventions/services/interventions';
import type { Intervention } from '@/features/interventions/types';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, radius, space, touchTarget } from '@/theme/tokens';

/** « 08:30 – 12:00 » : le début prévu et la fin estimée par la durée de l'acte. */
export function plageHoraire(i: Pick<Intervention, 'date_prevue' | 'acte'>): string {
  const debut = new Date(i.date_prevue);
  const fin = new Date(debut.getTime() + (i.acte?.duree_estimee_min ?? 60) * 60_000);
  const h = (d: Date) => d.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' });
  return `${h(debut)} – ${h(fin)}`;
}

export const nomDeSalle = (s: Intervention['salle']) => s?.nom ?? s?.code ?? '—';
export const numeroIntervention = (n?: number | null) => (n ? `INT-${String(n).padStart(4, '0')}` : '');

/**
 * Le tableau « Mes interventions » de la maquette : Heure, Patient (son numéro
 * de dossier, jamais son nom ici), Intervention, Chirurgien, Salle, Statut,
 * Boîte, Voir. Sur un écran étroit, une carte par intervention.
 */
export function TableauInterventions({
  interventions,
  boites,
  avecChirurgien = true,
  selection,
  onSelection,
}: {
  interventions: Intervention[];
  boites?: Map<string, BoiteDuCas['boite'][]>;
  avecChirurgien?: boolean;
  selection?: string | null;
  onSelection?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();
  const { width } = useWindowDimensions();
  const large = width >= 1100;

  if (interventions.length === 0) {
    return (
      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('dashNoCases')}
      </Text>
    );
  }

  const boiteDe = (id: string) => boites?.get(id)?.find(Boolean)?.code ?? '—';
  const voir = (id: string) => router.push(`/interventions/${id}` as never);

  if (!large) {
    return (
      <View style={styles.cartes}>
        {interventions.map((i) => (
          <Pressable
            key={i.id}
            accessibilityRole="button"
            onPress={() => (onSelection ? onSelection(i.id) : voir(i.id))}
            style={[styles.carte, selection === i.id && styles.ligneChoisie]}
          >
            <Row style={[styles.carteTete, rowDirection]}>
              <Text variant="monoData" tone="onSurface">
                {plageHoraire(i)}
              </Text>
              <InterventionStatusChip statut={i.statut} />
            </Row>
            <Text variant="labelLg" tone="onSurface">
              {i.acte?.specialite ? `${i.acte.specialite} (${i.acte.libelle})` : i.acte?.libelle}
            </Text>
            <Text variant="labelSm" tone="onSurfaceVariant">
              {[i.patient?.mrn, nomDeSalle(i.salle), avecChirurgien && i.chirurgien ? `Dr. ${i.chirurgien.nom}` : null, boiteDe(i.id)]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </Pressable>
        ))}
      </View>
    );
  }

  const colonnes: [TranslationKey, number][] = [
    ['colHeure', 1.2],
    ['colPatient', 1],
    ['colIntervention', 2.4],
    ...(avecChirurgien ? [['colChirurgien', 1.2] as [TranslationKey, number]] : []),
    ['colSalle', 0.9],
    ['colStatut', 1.3],
    ['colBoite', 1.2],
    ['colActions', 0.9],
  ];

  return (
    <View>
      <Row style={[styles.entete, rowDirection]}>
        {colonnes.map(([cle, flex]) => (
          <Text key={cle} variant="labelSm" tone="onSurfaceVariant" style={{ flex }}>
            {t(cle)}
          </Text>
        ))}
      </Row>
      {interventions.map((i) => (
        <Pressable
          key={i.id}
          // Mouse convenience only: a button may not contain the « Voir » link (WCAG 4.1.2),
          // which is the keyboard and screen-reader path to the case.
          focusable={false}
          role="none"
          onPress={() => onSelection?.(i.id)}
          style={(etat) => [
            styles.ligne,
            rowDirection,
            (etat as { hovered?: boolean }).hovered && styles.ligneSurvol,
            selection === i.id && styles.ligneChoisie,
          ]}
        >
          {onSelection ? (
            // The keyboard and screen-reader way to fill « Détails de l'intervention »:
            // its own button, since the row may not be one around the « Voir » link.
            <Pressable
              accessibilityRole="button"
              aria-pressed={selection === i.id}
              onPress={() => onSelection(i.id)}
              style={styles.choisir}
            >
              <Text variant="monoData" tone="onSurface">
                {plageHoraire(i)}
              </Text>
            </Pressable>
          ) : (
            <Text variant="monoData" tone="onSurface" style={{ flex: 1.2 }}>
              {plageHoraire(i)}
            </Text>
          )}
          <Text variant="monoData" tone="onSurface" style={{ flex: 1 }}>
            {i.patient?.mrn ?? '—'}
          </Text>
          <View style={{ flex: 2.4 }}>
            <Text variant="bodyMd" tone="onSurface" numberOfLines={1}>
              {i.acte?.specialite ?? i.acte?.libelle}
            </Text>
            {i.acte?.specialite ? (
              <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={1}>
                ({i.acte.libelle})
              </Text>
            ) : null}
          </View>
          {avecChirurgien ? (
            <Text variant="bodyMd" tone="onSurface" numberOfLines={1} style={{ flex: 1.2 }}>
              {i.chirurgien ? `Dr. ${i.chirurgien.nom}` : '—'}
            </Text>
          ) : null}
          <Text variant="bodyMd" tone="onSurface" numberOfLines={1} style={{ flex: 0.9 }}>
            {nomDeSalle(i.salle)}
          </Text>
          <View style={{ flex: 1.3 }}>
            <InterventionStatusChip statut={i.statut} />
          </View>
          <Text variant="monoData" tone="onSurface" numberOfLines={1} style={{ flex: 1.2 }}>
            {boiteDe(i.id)}
          </Text>
          <View style={{ flex: 0.9 }}>
            <Pressable
              accessibilityRole="link"
              onPress={() => voir(i.id)}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              style={[styles.voir, rowDirection]}
            >
              <Text variant="labelSm" tone="onPrimaryContainer">
                {t('actionView')}
              </Text>
              <MaterialCommunityIcons name="arrow-right" size={16} color={color.primary} />
            </Pressable>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // L'en-tête teinté de la maquette.
  entete: {
    backgroundColor: color.surfaceContainer,
    borderRadius: radius.lg,
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.sm,
    paddingVertical: space.sm,
  },
  ligne: {
    alignItems: 'center',
    borderBottomColor: color.outlineVariant,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget + 12,
    paddingHorizontal: space.sm,
  },
  ligneSurvol: { backgroundColor: color.surfaceContainerLow },
  ligneChoisie: { backgroundColor: color.primaryContainer },
  choisir: { flex: 1.2, justifyContent: 'center', minHeight: touchTarget },
  voir: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: color.primaryContainer,
    borderColor: color.primaryContainer,
    borderRadius: radius.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 2,
    minHeight: 32,
    paddingHorizontal: space.sm,
  },
  cartes: { gap: space.sm },
  carte: {
    borderColor: color.outlineVariant,
    borderRadius: radius.xl,
    borderWidth: 1,
    gap: space.xs,
    minHeight: touchTarget,
    padding: space.md,
  },
  carteTete: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
});
