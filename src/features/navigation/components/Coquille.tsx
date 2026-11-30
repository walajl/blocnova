import { MaterialCommunityIcons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { onlineManager, useMutationState } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ViewStyle } from 'react-native';

import { LanguageToggle, Row, SyncIndicator, Text, useRowDirection, type SyncStatus } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTranslation } from '@/i18n';
import { color, fontFamily, radius, space, touchTarget } from '@/theme/tokens';

import { MORE, ROLE_LABEL, splitTabs, type NavItem } from '../routes';

/*
 * La coquille de l'application, telle que la maquette du 24/11 la dessine :
 * une barre bleu nuit à gauche (logo, « Espace <rôle> », la liste), une barre
 * haute (recherche, scanner, cloche, date et heure, profil). Sur téléphone, une
 * barre haute compacte et des onglets en bas.
 */

const LOGO = require('../../../../assets/images/logo-cube.png');
const ECG = require('../../../../assets/images/ecg-barre.png');

/** The rail's navy gradient where the platform draws one; flat navy otherwise. */
const DEGRADE: ViewStyle = Platform.select({
  web: { backgroundImage: `linear-gradient(180deg, ${color.sidebar} 0%, ${color.sidebarDeep} 100%)` } as ViewStyle,
  default: { experimental_backgroundImage: `linear-gradient(180deg, ${color.sidebar}, ${color.sidebarDeep})` } as ViewStyle,
}) as ViewStyle;

function useNav() {
  const pathname = usePathname();
  const router = useRouter();
  return {
    pathname,
    actif: (href: string) => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)),
    aller: (href: string) => router.replace(href as never),
  };
}

/** Le nom tel que l'équipe le dit : « Dr. Ben Ali » pour un médecin, « Inès Habibi » sinon. */
export function nomAffiche(profile: { nom: string; prenom: string; role?: string } | null, role: string | null) {
  if (!profile) return '';
  const medecin = role === 'chirurgien' || role === 'chef_service' || role === 'resident';
  return medecin ? `Dr. ${profile.nom}` : `${profile.prenom} ${profile.nom}`;
}

function initiales(profile: { nom: string; prenom: string } | null) {
  return profile ? `${profile.prenom.charAt(0)}${profile.nom.charAt(0)}`.toUpperCase() : '';
}

export function Rail({ items, nbAlertes }: { items: NavItem[]; nbAlertes: number }) {
  const { role } = useAuth();
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const { actif, aller } = useNav();
  const reglages = items.filter((i) => i.href === '/settings');
  const liste = items.filter((i) => i.href !== '/settings' && !i.barre);

  const lien = (item: NavItem) => {
    const estActif = actif(item.href);
    const badge = item.href === '/alertes' ? nbAlertes : 0;
    return (
      <Pressable
        key={item.href}
        accessibilityRole="link"
        {...(estActif ? { 'aria-current': 'page' } : null)}
        onPress={() => aller(item.href)}
        style={(etat) => [
          styles.lien,
          rowDirection,
          (etat as { hovered?: boolean }).hovered && !estActif && styles.lienSurvol,
          estActif && styles.lienActif,
        ]}
      >
        <MaterialCommunityIcons name={item.icon} size={20} color={estActif ? color.onSidebar : color.onSidebarMuted} />
        <Text
          variant={estActif ? 'labelLg' : 'bodyMd'}
          numberOfLines={1}
          style={[styles.lienTexte, { color: color.onSidebar }]}
        >
          {t(item.labelKey)}
        </Text>
        {badge > 0 ? <Pastille n={badge} /> : null}
      </Pressable>
    );
  };

  return (
    <View role="navigation" style={[styles.rail, DEGRADE]}>
      <Row style={[styles.marque, rowDirection]}>
        <Image source={LOGO} style={styles.logo} accessibilityIgnoresInvertColors />
        <View style={styles.flex}>
          <Text style={styles.nomMarque}>BlocNova</Text>
          <Text style={styles.devise} numberOfLines={1}>
            {t('shellTagline')}
          </Text>
        </View>
      </Row>

      {role ? (
        <Row style={[styles.espace, rowDirection]}>
          <MaterialCommunityIcons name="card-account-details-outline" size={20} color={color.onSidebar} />
          <Text variant="labelLg" numberOfLines={1} style={[styles.flex, { color: color.onSidebar }]}>
            {t('shellEspace', { role: t(ROLE_LABEL[role]) })}
          </Text>
        </Row>
      ) : null}

      <ScrollView style={styles.flex} contentContainerStyle={styles.liste}>
        {liste.map(lien)}
        <View style={styles.separateur} />
        {reglages.map(lien)}
      </ScrollView>

      <Image source={ECG} style={styles.ecg} resizeMode="contain" accessibilityIgnoresInvertColors />
      <Text variant="bodyMd" style={styles.pied}>
        {t('shellFooter')}
      </Text>
    </View>
  );
}

/** La pastille rouge d'un compte (Alertes, cloche) : un chiffre blanc sur un disque. */
function Pastille({ n, flottante = false }: { n: number; flottante?: boolean }) {
  return (
    <View style={[styles.pastille, flottante && styles.pastilleFlottante]}>
      <Text style={styles.pastilleTexte}>{n > 9 ? '9+' : String(n)}</Text>
    </View>
  );
}

function useHorloge() {
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setMaintenant(new Date()), 20_000);
    return () => clearInterval(id);
  }, []);
  return maintenant;
}

/**
 * L'état de la connexion, toujours visible (CLAUDE.md : « Offline is always a
 * visible state »). Hors ligne, les écrans gardent ce qu'ils ont lu, en mémoire
 * seulement : rien de clinique n'est écrit sur l'appareil. Une écriture qui n'a
 * pas atteint le serveur attend le retour du réseau et se compte ici.
 */
function useConnexion(): { statut: SyncStatus; enAttente: number } {
  const enLigne = useSyncExternalStore(
    (prevenir) => onlineManager.subscribe(() => prevenir()),
    () => onlineManager.isOnline(),
  );
  const enAttente = useMutationState({ filters: { status: 'pending' }, select: (m) => m.state.isPaused }).filter(Boolean).length;
  return { statut: !enLigne ? 'offline' : enAttente > 0 ? 'pending' : 'connected', enAttente };
}

export function BarreHaute({ nbAlertes, avecScanner }: { nbAlertes: number; avecScanner: boolean }) {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();
  const { profile, role } = useAuth();
  const maintenant = useHorloge();
  const connexion = useConnexion();
  const [recherche, setRecherche] = useState('');
  const [rechercheActive, setRechercheActive] = useState(false);
  const [menu, setMenu] = useState(false);

  const langue = locale === 'ar' ? 'ar-TN' : 'fr-FR';
  const jour = maintenant.toLocaleDateString(langue, { timeZone: 'Africa/Tunis', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const heure = maintenant.toLocaleTimeString(langue, { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' });

  function chercher() {
    const terme = recherche.trim();
    router.push({ pathname: '/recherche', params: terme ? { q: terme } : {} } as never);
  }

  return (
    <Row role="banner" style={[styles.barre, rowDirection]}>
      {/* The field draws no outline of its own: the frame shows the focus instead (WCAG 2.4.7). */}
      <Row style={[styles.recherche, rowDirection, rechercheActive && styles.rechercheActive]}>
        <MaterialCommunityIcons name="magnify" size={20} color={color.outline} />
        <TextInput
          value={recherche}
          onChangeText={setRecherche}
          onSubmitEditing={chercher}
          onFocus={() => setRechercheActive(true)}
          onBlur={() => setRechercheActive(false)}
          returnKeyType="search"
          accessibilityLabel={t('navRecherche')}
          placeholder={t('shellSearch')}
          placeholderTextColor={color.placeholder}
          style={styles.saisie}
        />
      </Row>

      <View style={styles.flex} />

      {avecScanner ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/scanner' as never)}
          style={(etat) => [styles.scanner, rowDirection, (etat as { hovered?: boolean }).hovered && styles.scannerSurvol]}
        >
          <MaterialCommunityIcons name="qrcode-scan" size={18} color={color.onPrimary} />
          <Text variant="labelLg" style={{ color: color.onPrimary }}>
            {t('navScanner')}
          </Text>
        </Pressable>
      ) : null}

      <SyncIndicator status={connexion.statut} pendingCount={connexion.enAttente} />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={nbAlertes > 0 ? `${t('navAlertes')} ${nbAlertes}` : t('navAlertes')}
        onPress={() => router.push('/alertes' as never)}
        style={styles.cloche}
      >
        <MaterialCommunityIcons name="bell-outline" size={24} color={color.onSurfaceVariant} />
        {nbAlertes > 0 ? <Pastille n={nbAlertes} flottante /> : null}
      </Pressable>

      <View style={styles.horloge}>
        <Text variant="labelSm" tone="onSurfaceVariant" style={styles.capitale}>
          {jour}
        </Text>
        <Text variant="titleMd" tone="onSurface" role="none" style={styles.heure}>
          {heure}
        </Text>
      </View>

      <View>
        <Pressable
          accessibilityRole="button"
          aria-expanded={menu}
          onPress={() => setMenu((m) => !m)}
          style={[styles.profil, rowDirection]}
        >
          <View style={styles.avatar}>
            <Text style={styles.initiales}>{initiales(profile)}</Text>
          </View>
          <View>
            <Text variant="labelLg" tone="onSurface" numberOfLines={1}>
              {nomAffiche(profile, role)}
            </Text>
            {role ? (
              <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={1}>
                {t(ROLE_LABEL[role])}
              </Text>
            ) : null}
          </View>
          <MaterialCommunityIcons name={menu ? 'chevron-up' : 'chevron-down'} size={20} color={color.onSurfaceVariant} />
        </Pressable>
        {menu ? <MenuProfil fermer={() => setMenu(false)} /> : null}
      </View>
    </Row>
  );
}

function MenuProfil({ fermer }: { fermer: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { signOut, profile } = useAuth();

  return (
    <View style={styles.menu}>
      {profile ? (
        <Text variant="monoData" tone="onSurfaceVariant" style={styles.menuMatricule}>
          {profile.matricule}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="link"
        onPress={() => {
          fermer();
          router.push('/settings' as never);
        }}
        style={styles.menuLigne}
      >
        <MaterialCommunityIcons name="cog-outline" size={20} color={color.onSurfaceVariant} />
        <Text variant="bodyMd">{t('navSettings')}</Text>
      </Pressable>
      <View style={styles.menuLangue}>
        <LanguageToggle />
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          fermer();
          void signOut();
        }}
        style={styles.menuLigne}
      >
        <MaterialCommunityIcons name="logout" size={20} color={color.error} />
        <Text variant="bodyMd" tone="error">
          {t('authSignOut')}
        </Text>
      </Pressable>
    </View>
  );
}

/** Téléphone : le logo, la cloche et le profil, au-dessus de chaque écran. */
export function EnTeteMobile({ nbAlertes }: { nbAlertes: number }) {
  const router = useRouter();
  const rowDirection = useRowDirection();
  const { profile } = useAuth();
  const [menu, setMenu] = useState(false);
  const { t } = useTranslation();
  const connexion = useConnexion();

  return (
    <View role="banner" style={styles.enTeteConteneur}>
      <Row style={[styles.enTete, rowDirection, DEGRADE]}>
        <Image source={LOGO} style={styles.logoMobile} accessibilityIgnoresInvertColors />
        <Text style={[styles.nomMarque, styles.nomMarqueMobile]}>BlocNova</Text>
        <View style={styles.flex} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={nbAlertes > 0 ? `${t('navAlertes')} ${nbAlertes}` : t('navAlertes')}
          onPress={() => router.push('/alertes' as never)}
          style={styles.cloche}
        >
          <MaterialCommunityIcons name="bell-outline" size={24} color={color.onSidebar} />
          {nbAlertes > 0 ? <Pastille n={nbAlertes} flottante /> : null}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${initiales(profile)} · ${t('shellProfileMenu')}`}
          aria-expanded={menu}
          onPress={() => setMenu((m) => !m)}
          style={styles.cloche}
        >
          <View style={[styles.avatar, styles.avatarMobile]}>
            <Text style={styles.initiales}>{initiales(profile)}</Text>
          </View>
        </Pressable>
      </Row>
      {connexion.statut !== 'connected' ? <SyncIndicator status={connexion.statut} pendingCount={connexion.enAttente} /> : null}
      {menu ? <MenuProfil fermer={() => setMenu(false)} /> : null}
    </View>
  );
}

export function OngletsBas({ items }: { items: NavItem[] }) {
  const { t } = useTranslation();
  const { actif, aller } = useNav();
  const { tabs, more } = splitTabs(items);
  const montres = more.length > 0 ? [...tabs, MORE] : tabs;

  return (
    <Row role="tablist" style={styles.onglets}>
      {montres.map((item) => {
        // "Plus" stays lit while the user is on one of the screens it lists.
        const estActif = item === MORE ? actif(MORE.href) || more.some((m) => actif(m.href)) : actif(item.href);
        return (
          <Pressable
            key={item.href}
            accessibilityRole="tab"
            aria-selected={estActif}
            onPress={() => aller(item.href)}
            style={styles.onglet}
          >
            <View style={[styles.ongletIcone, estActif && styles.ongletIconeActive]}>
              <MaterialCommunityIcons name={item.icon} size={22} color={estActif ? color.primary : color.onSurfaceVariant} />
            </View>
            <Text
              variant="labelSm"
              numberOfLines={2}
              style={[styles.ongletTexte, { color: estActif ? color.primary : color.onSurfaceVariant }]}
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
  flex: { flex: 1 },
  rail: {
    backgroundColor: color.sidebar,
    gap: space.md,
    paddingBottom: space.lg,
    paddingHorizontal: space.md,
    paddingTop: space.lg,
    width: 264,
  },
  marque: { alignItems: 'center', flexDirection: 'row', gap: space.sm, paddingHorizontal: space.xs },
  logo: { height: 40, width: 40 },
  nomMarque: { color: color.onSidebar, fontFamily: fontFamily.bold, fontSize: 22, lineHeight: 28 },
  devise: { color: color.onSidebarMuted, fontFamily: fontFamily.medium, fontSize: 11, lineHeight: 14 },
  espace: {
    alignItems: 'center',
    backgroundColor: color.sidebarRaised,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: radius.xl,
    borderWidth: 1,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget + 4,
    paddingHorizontal: space.md,
  },
  liste: { gap: 4, paddingTop: space.xs },
  lien: {
    alignItems: 'center',
    borderRadius: radius.xl,
    flexDirection: 'row',
    gap: 12,
    minHeight: touchTarget,
    paddingHorizontal: 14,
  },
  lienSurvol: { backgroundColor: color.sidebarRaised },
  lienActif: {
    backgroundColor: color.sidebarActive,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
  },
  lienTexte: { flex: 1 },
  separateur: { backgroundColor: 'rgba(255,255,255,0.14)', height: 1, marginHorizontal: space.sm, marginVertical: space.sm },
  ecg: { height: 56, width: '100%' },
  pied: { color: color.onSidebarMuted, paddingHorizontal: space.sm },
  pastille: {
    alignItems: 'center',
    backgroundColor: color.badge,
    borderRadius: radius.full,
    height: 20,
    justifyContent: 'center',
    minWidth: 20,
    paddingHorizontal: 5,
  },
  pastilleFlottante: { position: 'absolute', right: 2, top: 2 },
  pastilleTexte: { color: color.onBadge, fontFamily: fontFamily.bold, fontSize: 11, lineHeight: 14 },
  barre: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm + 4,
    zIndex: 20,
  },
  recherche: {
    alignItems: 'center',
    backgroundColor: color.surfaceContainerLowest,
    borderColor: color.outlineVariant,
    borderRadius: radius.xl,
    borderWidth: 1,
    flexBasis: 420,
    flexDirection: 'row',
    flexShrink: 1,
    gap: space.sm,
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  rechercheActive: { borderColor: color.primary, borderWidth: 2 },
  saisie: {
    color: color.onSurface,
    flex: 1,
    fontFamily: fontFamily.regular,
    fontSize: 14,
    minHeight: touchTarget - 2,
    ...Platform.select({ web: { outlineStyle: 'none' } as object, default: {} }),
  },
  scanner: {
    alignItems: 'center',
    backgroundColor: color.primary,
    borderRadius: radius.xl,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  scannerSurvol: { backgroundColor: color.sidebarActive },
  cloche: { alignItems: 'center', height: touchTarget, justifyContent: 'center', width: touchTarget },
  horloge: { alignItems: 'flex-end' },
  capitale: { textTransform: 'capitalize' },
  heure: { fontFamily: fontFamily.bold, fontVariant: ['tabular-nums'] },
  profil: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  avatar: {
    alignItems: 'center',
    backgroundColor: color.sidebar,
    borderRadius: radius.full,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  avatarMobile: { height: 34, width: 34 },
  initiales: { color: color.onSidebar, fontFamily: fontFamily.semibold, fontSize: 14 },
  menu: {
    backgroundColor: color.surfaceContainerLowest,
    borderColor: color.outlineVariant,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: 2,
    minWidth: 220,
    padding: space.sm,
    position: 'absolute',
    right: 0,
    shadowColor: color.sidebar,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    top: touchTarget + space.sm,
    zIndex: 50,
  },
  menuMatricule: { paddingHorizontal: space.sm, paddingVertical: space.xs },
  menuLigne: {
    alignItems: 'center',
    borderRadius: radius.lg,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget,
    paddingHorizontal: space.sm,
  },
  menuLangue: { paddingHorizontal: space.sm, paddingVertical: space.xs },
  enTeteConteneur: { zIndex: 20 },
  enTete: {
    alignItems: 'center',
    backgroundColor: color.sidebar,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: 56,
    paddingHorizontal: space.md,
  },
  logoMobile: { height: 30, width: 30 },
  nomMarqueMobile: { fontSize: 18, lineHeight: 24 },
  onglets: {
    backgroundColor: color.surfaceContainerLowest,
    borderTopColor: color.outlineVariant,
    borderTopWidth: 1,
    flexDirection: 'row',
    paddingHorizontal: space.xs,
    paddingVertical: space.xs,
  },
  onglet: { alignItems: 'center', flex: 1, gap: 2, justifyContent: 'center', minHeight: touchTarget + 12 },
  ongletIcone: { alignItems: 'center', borderRadius: radius.full, height: 30, justifyContent: 'center', width: 56 },
  ongletIconeActive: { backgroundColor: color.primaryContainer },
  // Two short lines rather than one truncated: "Tableau de / bord" reads,
  // "Tableau d…" does not.
  ongletTexte: { fontSize: 11, letterSpacing: 0, lineHeight: 14, textAlign: 'center' },
});
