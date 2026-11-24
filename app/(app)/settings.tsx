import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Grid,
  LanguageToggle,
  Row,
  Screen,
  Text,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { AnonymisationCard } from '@/features/qualite/components/Pilotage';
import { EtatDuProjet } from '@/features/qualite/components/EtatDuProjet';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { profile, serverUrl, signOut } = useAuth();
  const router = useRouter();

  return (
    <Screen>
      <Text variant="headlineMd" tone="onSurface">
        {t('navSettings')}
      </Text>

      <Grid minColumnWidth={320}>
      {profile ? (
        <Card style={styles.card}>
          <Text variant="labelSm" tone="onSurfaceVariant">
            {t('settingsAccount').toUpperCase()}
          </Text>
          <Text variant="titleMd" tone="onSurface">
            {profile.prenom} {profile.nom.toUpperCase()}
          </Text>
          <Text variant="monoData" tone="onSurfaceVariant">
            {profile.matricule}
          </Text>
        </Card>
      ) : null}

      <Card style={styles.card}>
        <Text variant="labelSm" tone="onSurfaceVariant">
          {t('settingsLanguage').toUpperCase()}
        </Text>
        {/* The same control as the sign-in screen. Two different-looking
            language switches in one product is one too many. */}
        <Row style={styles.row}>
          <LanguageToggle />
        </Row>
      </Card>

      <Card style={styles.card}>
        <Text variant="labelSm" tone="onSurfaceVariant">
          {t('settingsServerAddress').toUpperCase()}
        </Text>
        <Text variant="monoData" tone="onSurface" numberOfLines={2}>
          {serverUrl || '—'}
        </Text>
        <Button
          label={t('settingsServerAddress')}
          variant="secondary"
          block
          onPress={() => router.push('/server-setup')}
        />
      </Card>
      </Grid>

      {/* Sign-out stays outside the grid and full width: it is destructive, so
          it should not sit in a column where it could be mistaken for one more
          settings tile. */}
      <Button label={t('authSignOut')} variant="danger" block onPress={() => void signOut()} />
      <AnonymisationCard />
      <EtatDuProjet />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm, height: '100%' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
