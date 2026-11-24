import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, Input, Row, Screen, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { useRecherche } from '@/features/interventions/hooks/useInterventions';
import type { ResultatRecherche } from '@/features/interventions/services/interventions';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, space, touchTarget } from '@/theme/tokens';

type Genre = ResultatRecherche['genre'];

const GENRES: Record<Genre, { label: TranslationKey; icon: keyof typeof MaterialIcons.glyphMap }> = {
  intervention: { label: 'rechercheInterventions', icon: 'medical-services' },
  patient: { label: 'recherchePatients', icon: 'person' },
  boite: { label: 'rechercheBoites', icon: 'inventory-2' },
  instrument: { label: 'rechercheInstruments', icon: 'construction' },
  salle: { label: 'rechercheSalles', icon: 'meeting-room' },
  personnel: { label: 'recherchePersonnel', icon: 'badge' },
  equipe: { label: 'rechercheEquipes', icon: 'groups' },
};

/**
 * Carnet, point 12 : la recherche du bloc. Une saisie, tous les objets ; la base
 * ne rend à chacun que ce que son rôle lui permet de lire.
 */
export default function RechercheScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();
  // Le champ de la barre haute arrive ici avec ce qu'on y a tapé.
  const { q } = useLocalSearchParams<{ q?: string }>();
  const [saisie, setSaisie] = useState(q ?? '');
  const [terme, setTerme] = useState(q ?? '');
  useEffect(() => {
    if (q) setSaisie(q);
  }, [q]);

  // On attend que la frappe se pose avant d'interroger la base.
  useEffect(() => {
    const minuterie = setTimeout(() => setTerme(saisie), 300);
    return () => clearTimeout(minuterie);
  }, [saisie]);

  const { data, isFetching } = useRecherche(terme);
  const groupes = (Object.keys(GENRES) as Genre[])
    .map((g) => [g, (data ?? []).filter((r) => r.genre === g)] as const)
    .filter(([, lignes]) => lignes.length > 0);

  return (
    <Screen>
      <Text variant="headlineMd" tone="onSurface">{t('navRecherche')}</Text>
      <Input
        label={t('rechercheLabel')}
        placeholder={t('recherchePlaceholder')}
        icon="search"
        value={saisie}
        onChangeText={setSaisie}
        autoFocus
        autoCorrect={false}
      />
      {terme.trim().length < 2 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">{t('rechercheAide')}</Text>
      ) : isFetching && !data ? (
        <SkeletonList rows={3} />
      ) : groupes.length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">{t('rechercheAucun')}</Text>
      ) : (
        groupes.map(([genre, lignes]) => (
          <View key={genre} style={styles.groupe}>
            <Text variant="labelSm" tone="onSurfaceVariant">{t(GENRES[genre].label).toUpperCase()}</Text>
            <Card flush>
              {lignes.map((r, n) => (
                <Pressable
                  key={`${r.genre}-${r.id}`}
                  accessibilityRole={r.lien ? 'link' : undefined}
                  disabled={!r.lien}
                  onPress={() => r.lien && router.push(r.lien as never)}
                  style={[styles.ligne, rowDirection, n > 0 && styles.separation]}
                >
                  <MaterialIcons name={GENRES[genre].icon} size={20} color={color.primary} />
                  <View style={styles.flex}>
                    <Text variant="bodyLg" tone="onSurface" numberOfLines={1}>{r.titre}</Text>
                    {r.detail ? (
                      <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={1}>{r.detail}</Text>
                    ) : null}
                  </View>
                  {r.lien ? <MaterialIcons name="chevron-right" size={20} color={color.onSurfaceVariant} /> : null}
                </Pressable>
              ))}
            </Card>
          </View>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  groupe: { gap: space.xs },
  ligne: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget + 8,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  separation: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
  flex: { flex: 1 },
});
