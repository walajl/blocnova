import { Redirect, Slot, usePathname } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Row } from '@/components/ui';
import { AlertOverlay } from '@/features/alerts/components/AlertOverlay';
import { useOpenAlerts } from '@/features/alerts/hooks/useAlerts';
import { useAuth } from '@/features/auth/AuthProvider';
import { BarreHaute, EnTeteMobile, OngletsBas, Rail } from '@/features/navigation/components/Coquille';
import { navItemsForRole } from '@/features/navigation/routes';
import { garderEtiquette } from '@/features/sterilisation/services/lecture';
import { lireEtiquette } from '@/features/sterilisation/services/qr';
import { color } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

export default function AppLayout() {
  const { session, initialising } = useAuth();
  const pathname = usePathname();

  if (initialising) return null;
  if (!session) {
    // Une étiquette lue par l'appareil photo d'un téléphone pas encore connecté :
    // son secret attend la connexion, puis /b ouvre la fiche (layout (auth)).
    const secret = pathname === '/b' ? lireEtiquette(globalThis.location?.hash ?? '') : null;
    if (secret) garderEtiquette(secret);
    return <Redirect href="/sign-in" />;
  }

  return <Coquille />;
}

/**
 * The maquette's frame: on a PC the navy rail and the top bar (search, scan,
 * bell, clock, profile) around the screen; on a phone a compact header and
 * bottom tabs, reachable one-handed by staff carrying something in the other.
 */
function Coquille() {
  const { role } = useAuth();
  const { isDesktop } = useTheme();
  const { data: alertes } = useOpenAlerts();
  const items = navItemsForRole(role);
  const nbAlertes = alertes?.length ?? 0;

  return isDesktop ? (
    <SafeAreaView style={styles.safe}>
      <Row style={styles.desktopShell}>
        <Rail items={items} nbAlertes={nbAlertes} />
        <View style={styles.content}>
          <BarreHaute nbAlertes={nbAlertes} avecScanner={items.some((i) => i.href === '/scanner')} />
          <View role="main" style={styles.content}>
            <Slot />
          </View>
        </View>
      </Row>
      {/* Rendered last so it sits above every screen, and outside the router
          so navigating cannot dismiss an unacknowledged alert. */}
      <AlertOverlay />
    </SafeAreaView>
  ) : (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <EnTeteMobile nbAlertes={nbAlertes} />
      <View role="main" style={styles.content}>
        <Slot />
      </View>
      <OngletsBas items={items} />
      <AlertOverlay />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: color.background, flex: 1 },
  desktopShell: { flex: 1, flexDirection: 'row' },
  content: { flex: 1 },
});
