import { Image, StyleSheet, View } from 'react-native';

import { useTranslation } from '@/i18n';
import { color, radius } from '@/theme/tokens';

import { useDessin } from '../hooks/useSterilisation';

/**
 * Le dessin du catalogue Holtex d'un instrument, à côté de son nom : l'agent
 * vérifie d'un coup d'œil que la proposition de l'IA, ou l'instrument qu'il va
 * photographier, est bien celui qu'il a en main. Sur fond blanc, comme sur la
 * page du catalogue, quel que soit le thème. Rien quand le catalogue n'a pas de
 * dessin pour cet instrument ; la place est gardée pendant le chargement.
 */
export function DessinCatalogue({ instrumentId, libelle, taille = 96 }: { instrumentId: string; libelle: string; taille?: number }) {
  const { t } = useTranslation();
  const { data, isPending } = useDessin(instrumentId);
  if (!isPending && !data) return null;
  return (
    <View style={[styles.cadre, { height: taille, width: taille }]}>
      {data ? (
        <Image
          source={{ uri: data.uri }}
          style={styles.image}
          resizeMode="contain"
          accessibilityLabel={t('iaDrawingAlt', { instrument: libelle })}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cadre: {
    backgroundColor: '#ffffff',
    borderColor: color.outlineVariant,
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 4,
  },
  image: { flex: 1 },
});
