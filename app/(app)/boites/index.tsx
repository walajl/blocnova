import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Card, Input, Row, Screen, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { BoiteStatusChip } from '@/features/sterilisation/components/BoiteStatusChip';
import { formatDate } from '@/features/sterilisation/components/FicheBoite';
import { useBoites } from '@/features/sterilisation/hooks/useSterilisation';
import { plier } from '@/features/sterilisation/services/catalogue';
import { daysUntilExpiry, type Boite } from '@/features/sterilisation/types';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, radius, space, touchTarget } from '@/theme/tokens';

type Filtre = 'toutes' | 'pretes' | 'attente' | 'sterilisation' | 'hors';

const FILTRES: [Filtre, TranslationKey, (b: Boite) => boolean][] = [
  ['toutes', 'boxesFilterAll', () => true],
  ['pretes', 'boxesFilterReady', (b) => b.statut === 'sterile' && (daysUntilExpiry(b) ?? 1) >= 0],
  ['attente', 'boxesFilterWaiting', (b) => b.statut === 'en_composition' || b.statut === 'a_steriliser'],
  ['sterilisation', 'boxesFilterRunning', (b) => b.statut === 'en_cours_sterilisation'],
  [
    'hors',
    'boxesFilterOut',
    (b) => b.statut === 'contamine' || b.statut === 'perime' || (b.statut === 'sterile' && (daysUntilExpiry(b) ?? 0) < 0),
  ],
];

/**
 * Toutes les boîtes, pour chaque rôle : leur statut et leur date limite, une
 * fiche à ouvrir. La liste des actions de stérilisation reste dans
 * « Stérilisation » ; ici on consulte.
 */
export default function BoitesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();
  // Sur un téléphone, l'expiration et le statut passent sous le nom : sinon le nom n'a plus de place.
  const etroit = useWindowDimensions().width < 640;
  const { data: boites, isPending } = useBoites();
  const [recherche, setRecherche] = useState('');
  const [filtre, setFiltre] = useState<Filtre>('toutes');

  const terme = plier(recherche.trim());
  const garde = FILTRES.find(([f]) => f === filtre)![2];
  const liste = (boites ?? []).filter(
    (b) => garde(b) && (!terme || plier(`${b.code} ${b.libelle}`).includes(terme)),
  );

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('navBoitesOperatoires')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('boxesIntro')}
        </Text>
      </View>

      <Input
        label={t('boxesSearch')}
        icon="search"
        value={recherche}
        onChangeText={setRecherche}
        autoCorrect={false}
      />

      <Row style={[styles.filtres, rowDirection]}>
        {FILTRES.map(([f, label, garde]) => {
          const actif = filtre === f;
          return (
            <Pressable
              key={f}
              accessibilityRole="tab"
              accessibilityState={{ selected: actif }}
              onPress={() => setFiltre(f)}
              style={[styles.filtre, actif && styles.filtreActif]}
            >
              <Text variant="labelLg" tone={actif ? 'onPrimary' : 'onSurface'}>
                {t(label)} · {(boites ?? []).filter(garde).length}
              </Text>
            </Pressable>
          );
        })}
      </Row>

      <Card style={styles.carte}>
        {isPending ? (
          <SkeletonList rows={6} />
        ) : liste.length === 0 ? (
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('boxesNone')}
          </Text>
        ) : (
          liste.map((b, i) => (
            <Pressable
              key={b.id}
              accessibilityRole="link"
              onPress={() => router.push(`/boites/${b.id}` as never)}
              style={(etat) => [
                styles.ligne,
                rowDirection,
                i > 0 && styles.filet,
                (etat as { hovered?: boolean }).hovered && styles.survol,
              ]}
            >
              <MaterialCommunityIcons name="cube-outline" size={22} color={color.primary} />
              <View style={styles.flex}>
                <Text variant="labelLg" tone="onSurface" numberOfLines={1}>
                  {b.libelle}
                </Text>
                <Text variant="monoData" tone="onSurfaceVariant">
                  {b.code}
                </Text>
                {etroit ? (
                  <Row style={[styles.sousLigne, rowDirection]}>
                    <BoiteStatusChip boite={b} />
                    <Text variant="labelSm" tone="onSurfaceVariant">
                      {t('colExpiration')} {formatDate(b.date_expiration)}
                    </Text>
                  </Row>
                ) : null}
              </View>
              {etroit ? null : (
                <>
                  <Text variant="labelSm" tone="onSurfaceVariant" style={styles.expire}>
                    {t('colExpiration')} {formatDate(b.date_expiration)}
                  </Text>
                  <BoiteStatusChip boite={b} />
                </>
              )}
              <MaterialCommunityIcons name="chevron-right" size={20} color={color.onSurfaceVariant} />
            </Pressable>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
  flex: { flex: 1 },
  filtres: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  filtre: {
    backgroundColor: color.surfaceContainerLowest,
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  filtreActif: { backgroundColor: color.primary, borderColor: color.primary },
  carte: { gap: 0, paddingVertical: space.xs },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: touchTarget + 16, paddingHorizontal: space.xs },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
  survol: { backgroundColor: color.surfaceContainerLow },
  expire: { minWidth: 130 },
  sousLigne: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: 4 },
});
