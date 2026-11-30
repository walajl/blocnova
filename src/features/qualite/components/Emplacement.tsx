import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Card, Row, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import type { Boite } from '@/features/sterilisation/types';
import { useSalles } from '@/features/supervision/hooks/useSupervision';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, fontFamily, radius, space, touchTarget } from '@/theme/tokens';

import { useMouvements, useRangerBoite } from '../qualite';

/** Les lieux du circuit ; les salles du bloc s'y ajoutent, lues dans la base. */
const LIEUX: TranslationKey[] = ['placeSterileStore', 'placeWashing', 'placeControl', 'placePackaging', 'placeAutoclave'];

/**
 * Où est la boîte : son dernier emplacement, posé après un scan, et ses
 * déplacements (Fiche : « localisation des boîtes »). Rayon et étagère se
 * précisent en texte libre.
 */
export function Emplacement({ boite }: { boite: Boite & { emplacement?: string | null } }) {
  const { t } = useTranslation();
  const { role } = useAuth();
  const rowDirection = useRowDirection();
  const { data: salles } = useSalles();
  const { data: mouvements } = useMouvements(boite.id);
  const ranger = useRangerBoite();
  const [precision, setPrecision] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  const lieux = [...LIEUX.map((k) => t(k)), ...(salles ?? []).map((s) => s.nom ?? s.code)];

  async function poser(lieu: string) {
    setErreur(null);
    try {
      await ranger.mutateAsync({ boiteId: boite.id, emplacement: precision.trim() ? `${lieu} — ${precision.trim()}` : lieu });
      setPrecision('');
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    }
  }

  return (
    <Card style={styles.carte}>
      <Row style={[styles.titre, rowDirection]}>
        <MaterialCommunityIcons name="map-marker-outline" size={20} color={color.primary} />
        <Text variant="labelLg" tone="onSurface" style={styles.flex}>
          {t('placeTitle')}
        </Text>
        <Text variant="bodyMd" tone={boite.emplacement ? 'onSurface' : 'onSurfaceVariant'}>
          {boite.emplacement ?? t('placeUnknown')}
        </Text>
      </Row>
      {peut(role, 'ranger') ? (
        <View style={styles.gap}>
          <TextInput
            value={precision}
            onChangeText={setPrecision}
            placeholder={t('placeDetail')}
            placeholderTextColor={color.placeholder}
            accessibilityLabel={t('placeDetail')}
            style={styles.saisie}
          />
          <Row style={[styles.lieux, rowDirection]}>
            {lieux.map((l) => (
              <Pressable key={l} accessibilityRole="button" onPress={() => void poser(l)} style={styles.lieu} disabled={ranger.isPending}>
                <Text variant="labelSm" tone="onSurface">
                  {l}
                </Text>
              </Pressable>
            ))}
          </Row>
          {erreur ? (
            <Text variant="bodyMd" tone="error">
              {erreur}
            </Text>
          ) : null}
        </View>
      ) : null}
      {mouvements && mouvements.length > 0 ? (
        <View style={styles.historique}>
          {mouvements.slice(0, 6).map((m) => (
            <Row key={m.id} style={[styles.mouvement, rowDirection]}>
              <Text variant="monoData" tone="onSurfaceVariant">
                {new Date(m.fait_le).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
              </Text>
              <Text variant="bodyMd" tone="onSurface" style={styles.flex} numberOfLines={1}>
                {m.emplacement}
              </Text>
              {m.auteur ? (
                <Text variant="labelSm" tone="onSurfaceVariant">
                  {m.auteur.prenom.charAt(0)}. {m.auteur.nom}
                </Text>
              ) : null}
            </Row>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.sm },
  carte: { gap: space.sm },
  titre: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  lieux: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  lieu: {
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  saisie: {
    borderColor: color.outlineVariant,
    borderRadius: radius.xl,
    borderWidth: 1,
    color: color.onSurface,
    fontFamily: fontFamily.regular,
    fontSize: 14,
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  historique: { borderTopColor: color.outlineVariant, borderTopWidth: 1, gap: 4, paddingTop: space.sm },
  mouvement: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
});
