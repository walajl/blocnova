import { MaterialIcons } from '@expo/vector-icons';
import { Redirect, Slot, usePathname, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar, Row, Text, useRowDirection } from '@/components/ui';
import { AlertOverlay } from '@/features/alerts/components/AlertOverlay';
import { useAuth } from '@/features/auth/AuthProvider';
import { MORE, navItemsForRole, splitTabs, type NavItem } from '@/features/navigation/routes';
import { garderEtiquette } from '@/features/sterilisation/services/lecture';
import { lireEtiquette } from '@/features/sterilisation/services/qr';
import { useTranslation } from '@/i18n';
import { color, space, touchTarget } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

export default function AppLayout() {
  const { session, initialising, role } = useAuth();
  const { isDesktop } = useTheme();
  const pathname = usePathname();

  if (initialising) return null;
  if (!session) {
    // Une étiquette lue par l'appareil photo d'un téléphone pas encore connecté :
    // son secret attend la connexion, puis /b ouvre la fiche (layout (auth)).
    const secret = pathname === '/b' ? lireEtiquette(globalThis.location?.hash ?? '') : null;
    if (secret) garderEtiquette(secret);
    return <Redirect href="/sign-in" />;
  }

  const items = navItemsForRole(role);

  // Desktop gets a persistent sidebar so vertical space stays with the data —
  // the supervision grid is the reason a PC is used at all. Phones get bottom
  // tabs, reachable one-handed by staff carrying something in the other.
  return isDesktop ? (
    <SafeAreaView style={styles.safe}>
      <Row style={styles.desktopShell}>
        <Sidebar items={items} />
        <View style={styles.content}>
          <Slot />
        </View>
      </Row>
      {/* Rendered last so it sits above every screen, and outside the router
          so navigating cannot dismiss an unacknowledged alert. */}
      <AlertOverlay />
    </SafeAreaView>
  ) : (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.content}>
        <Slot />
      </View>
      <BottomTabs items={items} />
      <AlertOverlay />
    </SafeAreaView>
  );
}

function useNavState() {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useTranslation();
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  return { t, isActive, go: (href: string) => router.replace(href as never) };
}

function Sidebar({ items }: { items: NavItem[] }) {
  const rowDirection = useRowDirection();
  const { t, isActive, go } = useNavState();
  const { isRTL } = useTranslation();
  const { profile } = useAuth();

  return (
    <View style={styles.sidebar}>
      <Row style={styles.sidebarBrand}>
        <MaterialIcons name="local-hospital" size={24} color={color.sidebarAccent} />
        <Text variant="titleMd" style={{ color: color.onSidebar }}>
          BlocNova
        </Text>
      </Row>

      <ScrollView contentContainerStyle={styles.sidebarNav}>
        {items.map((item) => {
          const active = isActive(item.href);
          return (
            <Pressable
              key={item.href}
              accessibilityRole="link"
              accessibilityState={{ selected: active }}
              onPress={() => go(item.href)}
              style={[styles.sidebarItem, active && styles.sidebarItemActive, rowDirection]}
            >
              {/* The marker says "you are here" without leaning on colour
                  alone: position and weight change with it. */}
              {active ? <View style={[styles.sidebarMarker, isRTL ? { right: 0 } : { left: 0 }]} /> : null}
              <MaterialIcons
                name={item.icon}
                size={20}
                color={active ? color.sidebarAccent : color.onSidebarMuted}
              />
              <Text
                variant={active ? 'titleMd' : 'bodyMd'}
                numberOfLines={1}
                style={{ color: color.onSidebar }}
              >
                {t(item.labelKey)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {profile ? (
        <Row style={[styles.sidebarFooter, rowDirection]}>
          <Avatar nom={profile.nom} prenom={profile.prenom} />
          <View style={styles.flex}>
            <Text variant="labelSm" numberOfLines={1} style={{ color: color.onSidebar }}>
              {profile.prenom} {profile.nom.toUpperCase()}
            </Text>
            <Text variant="monoData" numberOfLines={1} style={{ color: color.onSidebarMuted }}>
              {profile.matricule}
            </Text>
          </View>
        </Row>
      ) : null}
    </View>
  );
}

function BottomTabs({ items }: { items: NavItem[] }) {
  const { t, isActive, go } = useNavState();
  const { tabs, more } = splitTabs(items);
  const shown = more.length > 0 ? [...tabs, MORE] : tabs;

  return (
    <Row style={styles.tabBar}>
      {shown.map((item) => {
        // "Plus" stays lit while the user is on one of the screens it lists.
        const active =
          item === MORE ? isActive(MORE.href) || more.some((m) => isActive(m.href)) : isActive(item.href);
        return (
          <Pressable
            key={item.href}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => go(item.href)}
            style={[styles.tab, active && styles.tabActive]}
          >
            <MaterialIcons
              name={item.icon}
              size={22}
              color={active ? color.onPrimary : color.onSurfaceVariant}
            />
            <Text
              variant="labelSm"
              numberOfLines={2}
              style={[styles.tabLabel, { color: active ? color.onPrimary : color.onSurfaceVariant }]}
            >
              {t(item.labelKey)}
            </Text>
          </Pressable>
        );
      })}
    </Row>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: color.background, flex: 1 },
  desktopShell: { flex: 1, flexDirection: 'row' },
  content: { flex: 1 },
  flex: { flex: 1 },
  sidebar: {
    backgroundColor: color.sidebar,
    paddingVertical: space.md,
    width: 248,
  },
  sidebarBrand: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.sm,
    paddingBottom: space.lg,
    paddingHorizontal: space.md,
    paddingTop: space.xs,
  },
  sidebarNav: { gap: 2, paddingHorizontal: space.sm },
  sidebarItem: {
    alignItems: 'center',
    borderRadius: 6,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget,
    overflow: 'hidden',
    paddingHorizontal: space.sm,
  },
  sidebarItemActive: { backgroundColor: color.sidebarActive },
  sidebarMarker: {
    backgroundColor: color.sidebarAccent,
    bottom: 10,
    position: 'absolute',
    top: 10,
    width: 3,
  },
  sidebarFooter: {
    alignItems: 'center',
    borderTopColor: color.sidebarActive,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.md,
    paddingHorizontal: space.md,
    paddingTop: space.md,
  },
  tabBar: {
    backgroundColor: color.surfaceContainerLowest,
    borderTopColor: color.outlineVariant,
    borderTopWidth: 1,
    flexDirection: 'row',
    paddingHorizontal: space.xs,
    paddingVertical: space.xs,
  },
  tab: {
    alignItems: 'center',
    borderRadius: 4,
    flex: 1,
    gap: 2,
    justifyContent: 'center',
    minHeight: touchTarget + 8,
    paddingVertical: space.xs,
  },
  tabActive: { backgroundColor: color.primary },
  // Two short lines rather than one truncated: "Tableau de / bord" reads,
  // "Tableau d…" does not.
  tabLabel: { fontSize: 11, letterSpacing: 0, lineHeight: 14, textAlign: 'center' },
});
