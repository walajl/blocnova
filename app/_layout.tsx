import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { I18nProvider } from '@/i18n';
import { color } from '@/theme/tokens';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  /**
   * Fonts are bundled rather than fetched from the Google Fonts CDN.
   *
   * The hospital deployment runs on an isolated LAN with no route to the internet, so
   * a webfont request would simply hang and the app would fall back to system type —
   * silently losing the monospace ramp that keeps clinical digits unambiguous.
   */
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    JetBrainsMono_500Medium,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  // Hold the splash while fonts load, but never block on a font failure: degraded
  // typography is recoverable, an app that refuses to open during a case is not.
  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <I18nProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: color.background },
        }}
      />
    </I18nProvider>
  );
}
