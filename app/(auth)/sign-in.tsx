import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Input, Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

export default function SignInScreen() {
  const { t } = useTranslation();
  const { signIn, serverUrl } = useAuth();
  const { isDesktop } = useTheme();
  const router = useRouter();

  const [matricule, setMatricule] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const serverConfigured = serverUrl.length > 0;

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
    } catch {
      setError(t('authInvalidCredentials'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Card style={[styles.card, isDesktop && styles.cardDesktop]}>
            <View style={styles.brand}>
              <View style={styles.logo}>
                <MaterialIcons name="local-hospital" size={32} color={color.onPrimaryContainer} />
              </View>
              <Text variant="displayLg" tone="primary" style={styles.centered}>
                {t('appName')}
              </Text>
              <Text variant="bodyLg" tone="onSurfaceVariant" style={styles.centered}>
                {t('appTagline')}
              </Text>
            </View>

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
              <Pressable onPress={() => router.push('/server-setup')} style={styles.notice}>
                <MaterialIcons name="settings-ethernet" size={16} color={color.onWarningContainer} />
                <Text variant="labelSm" style={styles.noticeText}>
                  {t('settingsServerAddress').toUpperCase()}
                </Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => router.push('/server-setup')} style={styles.serverRow}>
                <MaterialIcons name="dns" size={14} color={color.onSurfaceVariant} />
                <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={1}>
                  {serverUrl}
                </Text>
              </Pressable>
            )}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: color.background, flex: 1 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: space.md },
  card: { gap: space.lg, padding: space.lg },
  cardDesktop: { alignSelf: 'center', maxWidth: 420, width: '100%' },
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
    borderRadius: 4,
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
});
