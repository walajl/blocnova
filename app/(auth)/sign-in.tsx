import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, ImageBackground, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Input, LanguageToggle, Row, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTranslation, type TranslationKey } from '@/i18n';
import { usingSpring } from '@/lib/api';
import { cleServeur } from '@/lib/server-config';
import { color, radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

export default function SignInScreen() {
  const rowDirection = useRowDirection();
  const { t, isRTL } = useTranslation();
  const { signIn, serverUrl } = useAuth();
  const { isDesktop } = useTheme();
  const router = useRouter();

  const [matricule, setMatricule] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const serverConfigured = serverUrl.length > 0;

  // Is the server actually answering? The footer used to say "Serveur
  // connecté" whenever an address was configured, reachable or not.
  // null while the question is open.
  const [joignable, setJoignable] = useState<boolean | null>(null);
  useEffect(() => {
    if (!serverConfigured || usingSpring()) return;
    let actif = true;
    const abandon = new AbortController();
    const delai = setTimeout(() => abandon.abort(), 8000);
    setJoignable(null);
    fetch(`${serverUrl}/auth/v1/settings`, { headers: { apikey: cleServeur() }, signal: abandon.signal })
      .then((r) => actif && setJoignable(r.ok))
      .catch(() => actif && setJoignable(false))
      .finally(() => clearTimeout(delai));
    return () => {
      actif = false;
      abandon.abort();
      clearTimeout(delai);
    };
  }, [serverUrl, serverConfigured]);

  async function handleSubmit() {
    if (busy) return;
    setError(null);

    if (!matricule.trim() || !code) {
      setError(t('authInvalidCredentials'));
      return;
    }

    setBusy(true);
    try {
      await signIn(matricule, code);
      // Navigation is not forced here: the (auth) layout redirects as soon as
      // the session lands, so there is one place that decides where a signed-in
      // user belongs.
    } catch (e) {
      // A network failure is not a wrong password: saying so would send staff
      // retyping a correct code against a server they cannot reach.
      const reseau = e instanceof Error && e.message === 'AUTH_NETWORK_ERROR';
      if (reseau) setJoignable(false);
      setError(t(reseau ? 'authServerUnreachable' : 'authInvalidCredentials'));
    } finally {
      setBusy(false);
    }
  }

  const points: TranslationKey[] = ['authBrandPoint1', 'authBrandPoint2', 'authBrandPoint3'];

  /**
   * The identity half of the screen.
   *
   * On a hospital PC the form alone left most of a 1366×768 display empty, which
   * reads as an unfinished page rather than a focused one. This panel fills that
   * space with the three things the product actually claims, so the first screen
   * a jury or a ward manager meets states the case instead of apologising for it.
   * It is desktop-only: on a phone the same content would push the form below the
   * fold, and staff signing in between cases need the fields, not the pitch.
   */
  const brandPanel = (
    // La photo du bloc en bichromie bleue (maquette du 24/11), fondue dans le bleu
    // nuit : le texte, en bas, ne passe que sur le bleu nuit uni (13:1).
    <ImageBackground
      source={PANNEAU}
      resizeMode="cover"
      style={[styles.brandPanel, isRTL && styles.brandPanelRTL]}
      accessibilityIgnoresInvertColors
    >
      <Row style={styles.brandMark}>
        <Image source={LOGO} style={styles.logoImage} accessibilityIgnoresInvertColors />
        <Text variant="headlineLg" style={styles.brandName}>{t('appName')}</Text>
      </Row>
      <Text variant="titleMd" role="none" style={styles.brandTagline}>{t('appTagline')}</Text>
      <View style={styles.points}>
        {points.map((key) => (
          <Row key={key} style={styles.point}>
            <MaterialIcons name="check-circle" size={18} color={color.sidebarAccent} />
            <Text variant="bodyMd" style={styles.pointText}>{t(key)}</Text>
          </Row>
        ))}
      </View>
    </ImageBackground>
  );

  const form = (
    <Card style={[styles.card, isDesktop && styles.cardDesktop]}>
      {/* The language switch sits above everything, because a nurse who reads
          only Arabic has to be able to find it without first reading French.
          It used to live in Settings, which is behind the login. */}
      <View style={[styles.langRow, isRTL && styles.langRowRTL]}>
        <LanguageToggle />
      </View>

      {/* On a phone there is no brand panel, so the mark belongs here. */}
      {!isDesktop ? (
        <View style={styles.brand}>
          <Image source={BANDE} style={styles.photoMobile} resizeMode="cover" accessibilityIgnoresInvertColors />
          <Image source={LOGO} style={styles.logoImage} accessibilityIgnoresInvertColors />
          <Text variant="displayLg" tone="primary" role="heading" style={styles.centered}>
            {t('appName')}
          </Text>
          <Text variant="bodyLg" tone="onSurfaceVariant" style={styles.centered}>
            {t('appTagline')}
          </Text>
        </View>
      ) : (
        <View style={styles.titre}>
          <Image source={LOGO} style={styles.logoImage} accessibilityIgnoresInvertColors />
          <Text variant="headlineMd" tone="onSurface">{t('authWelcome')}</Text>
          <Text variant="bodyMd" tone="onSurfaceVariant">{t('authWelcomeSub')}</Text>
        </View>
      )}

      <View style={styles.form}>
        <Input
          label={t('authIdentifier')}
          placeholder={t('authIdentifierHint')}
          icon="badge"
          mono
          value={matricule}
          onChangeText={setMatricule}
          autoCapitalize="characters"
          autoCorrect={false}
          editable={!busy}
          returnKeyType="next"
        />
        <Input
          label={t('authAccessCode')}
          placeholder="••••••"
          icon="lock"
          secureTextEntry
          value={code}
          onChangeText={setCode}
          editable={!busy}
          returnKeyType="go"
          onSubmitEditing={handleSubmit}
          error={error}
        />
        <Button
          label={t('authSignIn')}
          block
          loading={busy}
          disabled={!serverConfigured}
          onPress={handleSubmit}
        />
      </View>

      {/* Without a server address nothing can succeed, so say so plainly
          rather than letting sign-in fail with a credentials error. */}
      {!serverConfigured ? (
        <Pressable accessibilityRole="link" onPress={() => router.push('/server-setup')} style={[styles.notice, rowDirection]}>
          <MaterialIcons name="settings-ethernet" size={16} color={color.onWarningContainer} />
          <Text variant="labelSm" style={styles.noticeText}>
            {t('settingsServerAddress').toUpperCase()}
          </Text>
        </Pressable>
      ) : (
        /* Previously this printed the raw backend URL. It told clinical staff
           nothing they could act on, published infrastructure detail on the one
           unauthenticated screen in the product, and made a login page look like
           a debug build. What staff need to know is whether the address is set;
           what it actually is belongs in the setup screen this still opens. */
        <Pressable
          onPress={() => router.push('/server-setup')}
          accessibilityRole="button"
          accessibilityHint={t('settingsServerAddress')}
          style={[styles.serverRow, rowDirection]}
        >
          {/* The words carry the state; the dot only repeats it. */}
          <View
            style={[
              styles.dot,
              joignable === false && styles.dotDown,
              joignable === null && !usingSpring() && styles.dotPending,
            ]}
          />
          <Text variant="labelSm" tone={joignable === false ? 'error' : 'onSurfaceVariant'}>
            {t(
              joignable === false
                ? 'authServerUnreachable'
                : joignable === null && !usingSpring()
                  ? 'authServerChecking'
                  : 'authServerConnected',
            ).toUpperCase()}
          </Text>
        </Pressable>
      )}
      <Row style={[styles.securite, rowDirection]}>
        <MaterialIcons name="verified-user" size={16} color={color.onSurfaceVariant} />
        <Text variant="labelSm" tone="onSurfaceVariant">{t('authSecure')}</Text>
      </Row>
    </Card>
  );

  return (
    <SafeAreaView role="main" style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={[styles.scroll, isDesktop && styles.scrollDesktop]}
          keyboardShouldPersistTaps="handled"
        >
          {isDesktop ? (
            <Row style={styles.split}>
              {brandPanel}
              <View style={styles.formSide}>{form}</View>
            </Row>
          ) : (
            form
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const LOGO = require('../../assets/images/logo-cube.png');
const BANDE = require('../../assets/images/bande-bloc.jpg');
const PANNEAU = require('../../assets/images/panneau-connexion.jpg');

const styles = StyleSheet.create({
  safe: { backgroundColor: color.background, flex: 1 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: space.md },
  scrollDesktop: { padding: 0 },

  split: { flex: 1, flexDirection: 'row', minHeight: '100%' },
  // One rule, applied wherever an icon pairs with text. Flipping the row is the
  // whole of RTL here because Text and Input already handle their own alignment.
  // Aucune inversion locale : le sens de lecture est posé une fois pour toute
  // l'application par DirectionGate dans app/_layout.tsx. Inverser ici en plus
  // annulerait le premier retournement et remettrait la rangée à l'endroit.
  // flexBasis 0 et overflow : sans eux, la photo impose sa largeur (1 200 px)
  // et le panneau passe sous le formulaire.
  brandPanel: {
    backgroundColor: color.sidebar,
    flexBasis: 0,
    flexGrow: 1,
    overflow: 'hidden',
    gap: space.lg,
    justifyContent: 'flex-end',
    paddingHorizontal: space.xxl,
    paddingVertical: space.xl,
  },
  brandMark: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  // An explicit width: in the APK an image from require() otherwise takes its own pixel
  // width and overflows the screen (seen on the first phone, 30/11/2026).
  photoMobile: { alignSelf: 'stretch', borderRadius: radius.xl, height: 110, marginBottom: space.sm, width: '100%' },
  logoImage: { height: 48, width: 48 },
  brandName: { color: color.onSidebar },
  brandPanelRTL: { alignItems: 'flex-end' },
  // White, not mint: pale tints on the brand colour fell to 6.6:1.
  brandTagline: { color: color.onSidebar },
  points: { gap: space.md, marginTop: space.sm },
  point: { alignItems: 'flex-start', flexDirection: 'row', gap: space.sm, maxWidth: 460 },
  pointText: { color: color.onSidebar, flex: 1 },

  formSide: {
    alignItems: 'center',
    backgroundColor: color.surfaceContainerLowest,
    flexBasis: 0,
    flexGrow: 1,
    justifyContent: 'center',
    padding: space.xl,
  },

  card: { gap: space.lg, padding: space.lg },
  // Sur PC le formulaire est posé sur le blanc du panneau, sans cadre.
  cardDesktop: { alignSelf: 'center', borderWidth: 0, elevation: 0, maxWidth: 400, shadowOpacity: 0, width: '100%' },
  titre: { gap: space.xs },
  securite: { alignItems: 'center', flexDirection: 'row', gap: space.xs, justifyContent: 'center' },
  langRow: { alignSelf: 'flex-start' },
  langRowRTL: { alignSelf: 'flex-end' },
  brand: { alignItems: 'center', gap: space.xs },
  logo: {
    alignItems: 'center',
    backgroundColor: color.primaryContainer,
    borderRadius: 999,
    height: 64,
    justifyContent: 'center',
    marginBottom: space.sm,
    width: 64,
  },
  centered: { textAlign: 'center' },
  form: { gap: space.md },
  notice: {
    alignItems: 'center',
    backgroundColor: color.warningContainer,
    borderRadius: radius.base,
    flexDirection: 'row',
    gap: space.xs,
    justifyContent: 'center',
    padding: space.sm,
  },
  noticeText: { color: color.onWarningContainer },
  serverRow: {
    alignItems: 'center',
    borderTopColor: color.outlineVariant,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: space.xs,
    justifyContent: 'center',
    paddingTop: space.sm,
  },
  // Status is carried by a filled dot next to a word, never by colour alone.
  dotDown: { backgroundColor: color.error },
  dotPending: { backgroundColor: color.outline },
  dot: {
    backgroundColor: color.primary,
    borderRadius: radius.full,
    height: 8,
    width: 8,
  },
});
