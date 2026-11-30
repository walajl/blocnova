import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { PhotoIA } from '@/features/sterilisation/components/PhotoIA';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

/**
 * The recognition engine for the installed app, opened inside it (`PhotoIA.tsx`).
 *
 * The phone runs here the very WebAssembly model the browser runs, so a print taken on
 * the APK is the same number as one taken on a PC: prints learned on one hold on the
 * other. A second engine (TensorFlow under Hermes, ONNX) would give close numbers, not
 * the same ones. Only the print goes back to the app; the photo stays on the phone, and
 * this page reads no data and needs no session.
 */
export default function IaEncodeur() {
  const { t, setLocale } = useTranslation();
  const p = useLocalSearchParams<{ multiple?: string; lang?: string }>();

  useEffect(() => {
    if (p.lang === 'fr' || p.lang === 'ar') setLocale(p.lang);
  }, [p.lang, setLocale]);

  return (
    <View style={styles.page}>
      <PhotoIA
        label={t('iaTakePhoto')}
        variante="primary"
        apercu
        multiple={p.multiple === '1'}
        onEmpreinte={(vecteur, ms) => {
          window.ReactNativeWebView?.postMessage(JSON.stringify({ vecteur, ms }));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', backgroundColor: color.surface, flex: 1, padding: space.lg },
});
