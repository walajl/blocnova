import { MaterialIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, space, touchTarget } from '@/theme/tokens';

import { ITEMS_NETTOYAGE, useValiderNettoyage } from '../qualite';

const LIBELLE: Record<(typeof ITEMS_NETTOYAGE)[number], TranslationKey> = {
  dechets: 'cleanWaste',
  surfaces: 'cleanSurfaces',
  sol: 'cleanFloor',
  equipements: 'cleanEquipment',
  linge: 'cleanLinen',
};

/**
 * Le nettoyage de la salle après l'acte, point par point. La salle ne redevient
 * libre que quand tout est coché ; l'heure et la personne sont enregistrées
 * avec (Recommandations : « une vraie checklist, pas une simple déclaration »).
 */
export function ChecklistNettoyage({ salleId, code }: { salleId: string; code: string }) {
  const { t } = useTranslation();
  const { role } = useAuth();
  const rowDirection = useRowDirection();
  const valider = useValiderNettoyage();
  const [coches, setCoches] = useState<Record<string, boolean>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  if (!peut(role, 'nettoyer')) return null;
  const complet = ITEMS_NETTOYAGE.every((i) => coches[i]);

  return (
    <View style={styles.bloc}>
      <Text variant="labelLg" tone="onSurface">
        {t('cleanTitle', { salle: code })}
      </Text>
      {ITEMS_NETTOYAGE.map((i) => (
        <Pressable
          key={i}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: !!coches[i] }}
          onPress={() => setCoches((c) => ({ ...c, [i]: !c[i] }))}
          style={[styles.ligne, rowDirection]}
        >
          <MaterialIcons name={coches[i] ? 'check-box' : 'check-box-outline-blank'} size={24} color={coches[i] ? color.primary : color.outline} />
          <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
            {t(LIBELLE[i])}
          </Text>
        </Pressable>
      ))}
      {erreur ? (
        <Text variant="bodyMd" tone="error">
          {erreur}
        </Text>
      ) : null}
      <Button
        label={t('cleanValidate')}
        block
        disabled={!complet}
        loading={valider.isPending}
        onPress={async () => {
          setErreur(null);
          try {
            await valider.mutateAsync({
              salleId,
              items: Object.fromEntries(ITEMS_NETTOYAGE.map((i) => [i, !!coches[i]])) as Record<(typeof ITEMS_NETTOYAGE)[number], boolean>,
            });
            setCoches({});
          } catch (e) {
            setErreur(e instanceof Error ? e.message : t('stateError'));
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bloc: { gap: space.xs },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
});
