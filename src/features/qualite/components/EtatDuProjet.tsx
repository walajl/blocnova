import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { Card, Row, Text, useRowDirection } from '@/components/ui';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

/**
 * Ce qui est développé et ce qui viendra (Fiche et Recommandations : « distinguer
 * clairement les fonctionnalités déjà développées de celles proposées pour une
 * version future »). Une liste par langue, séparée par « · ».
 */
export function EtatDuProjet() {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const liste = (texte: string, fait: boolean) =>
    texte.split(' · ').map((item) => (
      <Row key={item} style={[styles.ligne, rowDirection]}>
        <MaterialCommunityIcons
          name={fait ? 'check-circle-outline' : 'clock-outline'}
          size={18}
          color={fait ? color.success : color.outline}
          accessibilityLabel={fait ? t('aboutDoneTitle') : t('aboutNextTitle')}
        />
        <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
          {item}
        </Text>
      </Row>
    ));

  return (
    <Card style={styles.carte}>
      <Text variant="titleMd" tone="onSurface">
        {t('aboutTitle')}
      </Text>
      <View style={styles.colonne}>
        <Text variant="labelLg" tone="onSurface">
          {t('aboutDoneTitle')}
        </Text>
        {liste(t('aboutDone'), true)}
      </View>
      <View style={styles.colonne}>
        <Text variant="labelLg" tone="onSurface">
          {t('aboutNextTitle')}
        </Text>
        {liste(t('aboutNext'), false)}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  carte: { gap: space.md },
  colonne: { gap: space.xs },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: 28 },
});
