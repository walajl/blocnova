import { MaterialIcons } from '@expo/vector-icons';
import { Redirect, Slot, usePathname, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Row, Text, useRowDirection } from '@/components/ui';
import { AlertOverlay } from '@/features/alerts/components/AlertOverlay';
import { useAuth } from '@/features/auth/AuthProvider';
import { navItemsForRole, type NavItem } from '@/features/navigation/routes';
import { useTranslation } from '@/i18n';
import { color, space, touchTarget } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

export default function AppLayout() {
  const rowDirection = useRowDirection();
  const { session, initialising, role } = useAuth();
  const { isDesktop } = useTheme();

  if (initialising) return null;
  if (!session) return <Redirect href="/sign-in" />;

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
  const { profile } = useAuth();

  return (
    <View style={styles.sidebar}>
      <Row style={styles.sidebarBrand}>
        <MaterialIcons name="local-hospital" size={24} color={color.primary} />
        <Text variant="titleMd" tone="primary">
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
              <MaterialIcons
                name={item.icon}
                size={20}
                color={active ? color.onPrimary : color.onSurfaceVariant}
              />
              <Text
                variant="bodyMd"
                numberOfLines={1}
                style={{ color: active ? color.onPrimary : color.onSurface }}
              >
                {t(item.labelKey)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {profile ? (
        <View style={styles.sidebarFooter}>
          <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={1}>
            {profile.prenom} {profile.nom.toUpperCase()}
          </Text>
          <Text variant="monoData" tone="onSurfaceVariant" numberOfLines={1}>
            {profile.matricule}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function BottomTabs({ items }: { items: NavItem[] }) {
  const rowDirection = useRowDirection();
  const { t, isActive, go } = useNavState();

  return (
    <Row style={styles.tabBar}>
      {items.map((item) => {
        const active = isActive(item.href);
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
              numberOfLines={1}
              style={{ color: active ? color.onPrimary : color.onSurfaceVariant }}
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
  sidebar: {
    backgroundColor: color.surfaceContainerLowest,
    borderRightColor: color.outlineVariant,
    borderRightWidth: 1,
    paddingVertical: space.md,
    width: 240,
  },
  sidebarBrand: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.sm,
    paddingBottom: space.md,
    paddingHorizontal: space.md,
  },
  sidebarNav: { gap: space.xs, paddingHorizontal: space.sm },
  sidebarItem: {
    alignItems: 'center',
    borderRadius: 4,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget,
    paddingHorizontal: space.sm,
  },
  sidebarItemActive: { backgroundColor: color.primary },
  sidebarFooter: {
    borderTopColor: color.outlineVariant,
    borderTopWidth: 1,
    marginTop: space.md,
    paddingHorizontal: space.md,
    paddingTop: space.sm,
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
});
