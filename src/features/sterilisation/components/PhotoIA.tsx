import { useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { Button, Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTranslation } from '@/i18n';
import { origineWeb } from '@/lib/server-config';
import { color, space } from '@/theme/tokens';

import { Lien } from './Lien';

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
 * Application installée (Android) : la photo est analysée sur le téléphone, par le
 * même moteur que le navigateur.
 *
 * TensorFlow.js n'est pas éprouvé sous Hermes, et un autre moteur rendrait des
 * nombres proches, pas les mêmes : une empreinte apprise sur un PC ne vaudrait plus
 * tout à fait sur le téléphone. L'application ouvre donc, en son sein, la page
 * `/ia-encodeur` du serveur qui la sert déjà (le modèle WebAssembly, `app/ia-encodeur.tsx`)
 * et n'en reçoit que l'empreinte. La photo ne quitte pas le téléphone.
 */
export function PhotoIA({ label, multiple = false, variante = 'secondary', onEmpreinte }: PhotoIAProps) {
  const { t, locale } = useTranslation();
  const { serverUrl } = useAuth();
  const [ouvert, setOuvert] = useState(false);
  const [charge, setCharge] = useState(false);
  const [erreur, setErreur] = useState(false);
  // The hospital APK has no web address built in: its server serves the web app.
  const web =
    process.env.EXPO_PUBLIC_WEB_URL || (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ? '' : origineWeb(serverUrl));

  if (!web) {
    return (
      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('iaWebOnly')}
      </Text>
    );
  }

  function recevoir(e: WebViewMessageEvent) {
    let m: { vecteur?: unknown; ms?: unknown };
    try {
      m = JSON.parse(e.nativeEvent.data) as typeof m;
    } catch {
      return;
    }
    // Only a print of the model's size is accepted from the page.
    if (!Array.isArray(m.vecteur) || m.vecteur.length !== 1024 || !m.vecteur.every((x) => typeof x === 'number')) return;
    if (!multiple) setOuvert(false);
    void onEmpreinte(m.vecteur as number[], typeof m.ms === 'number' ? m.ms : 0);
  }

  const ouvrir = () => {
    setCharge(false);
    setErreur(false);
    setOuvert(true);
  };

  return (
    <View style={{ alignItems: 'flex-start' }}>
      {variante === 'discret' ? (
        <Lien label={label} icon="add-a-photo" onPress={ouvrir} />
      ) : (
        <Button label={label} variant={variante} onPress={ouvrir} />
      )}
      <Modal visible={ouvert} animationType="slide" onRequestClose={() => setOuvert(false)}>
        <SafeAreaView style={styles.modale}>
          <View style={styles.cadre}>
            {erreur ? (
              <Text variant="bodyMd" tone="error" style={styles.message}>
                {t('iaPhotoError')}
              </Text>
            ) : (
              <WebView
                source={{ uri: `${web}/ia-encodeur?multiple=${multiple ? 1 : 0}&lang=${locale}` }}
                onMessage={recevoir}
                onLoadEnd={() => setCharge(true)}
                onError={() => setErreur(true)}
                onHttpError={() => setErreur(true)}
                // The model is 6 MB: keep it in the WebView's cache between photos.
                cacheEnabled
                originWhitelist={['http://*', 'https://*']}
                style={styles.vue}
              />
            )}
            {!charge && !erreur ? <ActivityIndicator style={styles.attente} color={color.primary} size="large" /> : null}
          </View>
          <Button label={t('iaClose')} variant="secondary" block onPress={() => setOuvert(false)} />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  attente: { left: 0, position: 'absolute', right: 0, top: space.xl },
  cadre: { flex: 1 },
  message: { padding: space.lg },
  modale: { backgroundColor: color.surface, flex: 1, gap: space.sm, padding: space.md },
  vue: { backgroundColor: color.surface, flex: 1 },
});
