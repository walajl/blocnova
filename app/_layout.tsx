import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { I18nProvider } from '@/i18n';
import { createQueryClient, queryPersister } from '@/lib/query-client';
import { color } from '@/theme/tokens';

void SplashScreen.preventAutoHideAsync();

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
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{ persister: queryPersister, maxAge: 24 * 60 * 60 * 1000 }}
        >
          <AuthProvider>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: color.background },
              }}
            />
          </AuthProvider>
        </PersistQueryClientProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
