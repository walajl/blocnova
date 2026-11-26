import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack, usePathname, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { titrePourChemin } from '@/features/navigation/routes';
import { I18nProvider, useTranslation } from '@/i18n';
import { createQueryClient } from '@/lib/query-client';
import { color } from '@/theme/tokens';

void SplashScreen.preventAutoHideAsync();

/** Keeps a route failure recoverable during a live case or demonstration. */
/** The browser tab's title, « Stocks · BlocNova », for screen readers and tabs (WCAG 2.4.2). */
function TitreDePage() {
  const chemin = usePathname();
  const { t } = useTranslation();
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const cle = titrePourChemin(chemin);
    document.title = cle ? `${t(cle)} · BlocNova` : 'BlocNova';
  }, [chemin, t]);
  return null;
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <SafeAreaProvider>
      <View style={styles.errorScreen}>
        <Text variant="headlineMd">BlocNova</Text>
        <Text variant="bodyLg" style={styles.errorMessage}>
          Une erreur inattendue est survenue. Réessayez pour reprendre.
        </Text>
        {/* Hors du fournisseur de langue : les deux langues, toujours. */}
        <Text variant="bodyLg" style={styles.errorMessage}>
          حدث خطأ غير متوقع. أعد المحاولة للمتابعة.
        </Text>
        <Button label="Réessayer · إعادة المحاولة" onPress={() => void retry()} />
        {__DEV__ ? <Text variant="bodyMd">{error.message}</Text> : null}
      </View>
    </SafeAreaProvider>
  );
}

/**
 * Le sens de lecture n'est pas posé ici, et c'est un choix corrigé.
 *
 * Il a existé à cet endroit un conteneur unique portant `direction: 'rtl'`,
 * censé inverser `flexDirection: 'row'` pour toute l'application d'un seul
 * geste. Le raccourci était séduisant et il était faux : ce style est annoté
 * `@platform ios` dans React Native, et `LayoutShadowNode` côté Android n'expose
 * aucune propriété `direction` — seulement `flexDirection` et `layoutDirection`,
 * qui ne font pas ce travail. Le correctif fonctionnait donc dans le navigateur
 * et sur iPhone, et n'avait aucun effet dans l'APK, c'est-à-dire précisément là
 * où le personnel du bloc travaille. Le typage TypeScript ne porte pas
 * l'annotation de plateforme, donc rien ne l'a signalé.
 *
 * L'inversion est désormais explicite, dans le composant `Row` de
 * `src/components/ui/Layout.tsx`. Voir le commentaire qui l'accompagne.
 */
export default function RootLayout() {
  /**
   * Fonts are bundled rather than fetched from the Google CDN. The hospital
   * deployment runs on an isolated LAN with no route to the internet, so a
   * webfont request would hang and the app would silently fall back to system
   * type — losing the monospace ramp that keeps clinical digits unambiguous.
   */
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    JetBrainsMono_500Medium,
  });

  // Created once per app lifetime; recreating it would discard the cache that
  // makes the app usable when the WiFi drops mid-case.
  const [queryClient] = useState(createQueryClient);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  // Hold the splash while fonts load, but never block on a font failure:
  // degraded typography is recoverable, an app that will not open during a
  // case is not.
  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <I18nProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <TitreDePage />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: color.background },
              }}
            />
          </AuthProvider>
        </QueryClientProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  errorScreen: {
    alignItems: 'center',
    backgroundColor: color.background,
    flex: 1,
    gap: 16,
    justifyContent: 'center',
    padding: 24,
  },
  errorMessage: {
    maxWidth: 480,
    textAlign: 'center',
  },
});
