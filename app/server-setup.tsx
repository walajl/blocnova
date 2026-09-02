import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Input, Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTranslation } from '@/i18n';
import { isValidServerUrl } from '@/lib/server-config';
import { color, space } from '@/theme/tokens';

/**
 * Server address configuration, reachable before signing in.
 *
 * Deliberately outside the authenticated group: if the address is wrong or
 * unset, no one can sign in, so the screen that fixes it must not sit behind
 * sign-in.
 */
export default function ServerSetupScreen() {
  const { t } = useTranslation();
  const { serverUrl, changeServerUrl } = useAuth();
  const router = useRouter();

  const [value, setValue] = useState(serverUrl);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!isValidServerUrl(value)) {
      setError(t('settingsServerInvalid'));
      return;
    }
    setBusy(true);
    try {
      await changeServerUrl(value.trim());
      router.back();
    } catch {
      setError(t('settingsServerInvalid'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Card style={styles.card}>
          <Text variant="titleMd" tone="onSurface">
            {t('settingsServerAddress')}
          </Text>
          <Input
            label={t('settingsServerAddress')}
            placeholder={t('settingsServerHint')}
            icon="dns"
            mono
            value={value}
            onChangeText={(next) => {
              setValue(next);
              setError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            editable={!busy}
            error={error}
          />
          <Button label={t('actionConfirm')} block loading={busy} onPress={save} />
          <Button label={t('actionBack')} variant="secondary" block onPress={() => router.back()} />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: color.background, flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: space.md },
  card: { alignSelf: 'center', gap: space.md, maxWidth: 420, padding: space.lg, width: '100%' },
});
