import { Linking, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTranslation } from '@/i18n';
import { origineWeb } from '@/lib/server-config';
import { space } from '@/theme/tokens';

export interface PhotoIAProps {
  label: string;
  /** Plusieurs photos d'un coup, pour l'apprentissage. */
  multiple?: boolean;
  /** Montre la dernière photo analysée : l'agent voit ce que l'IA a regardé. */
  apercu?: boolean;
  /**
   * Le poids du geste à l'écran : le bouton plein quand photographier est ce
   * qu'on vient faire, le lien discret quand il se répète sur chaque ligne
   * d'une liste.
   */
  variante?: 'primary' | 'secondary' | 'discret';
  /** L'empreinte d'une photo, et le temps mis à la calculer. */
  onEmpreinte: (vecteur: number[], ms: number) => void | Promise<void>;
}

/**
 * Application installée (Android, iOS) : la photo n'est pas analysée ici.
 *
 * TensorFlow.js n'a pas été éprouvé sous Hermes, et une reconnaissance qui n'a
 * pas été mesurée n'a rien à faire dans la composition d'une boîte stérile.
 * L'application garde donc le scan du code, et le dit ; la reconnaissance par
 * photo vit dans l'application web (`PhotoIA.web.tsx`), que le navigateur du
 * même téléphone ouvre.
 */
export function PhotoIA(_props: PhotoIAProps) {
  const { t } = useTranslation();
  const { serverUrl } = useAuth();
  // The hospital APK has no web address built in: its server serves the web app.
  const web =
    process.env.EXPO_PUBLIC_WEB_URL || (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ? '' : origineWeb(serverUrl));

  return (
    <View style={{ gap: space.sm }}>
      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('iaWebOnly')}
      </Text>
      {web ? (
        <Button label={t('iaOpenWeb')} variant="secondary" onPress={() => void Linking.openURL(web)} />
      ) : null}
    </View>
  );
}
