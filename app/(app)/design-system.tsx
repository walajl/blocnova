import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  Button,
  Card,
  Input,
  PatientIdBar,
  Row,
  SkeletonList,
  StatusChip,
  SyncIndicator,
  Text,
} from '@/components/ui';
import { localeLabels, useTranslation, type Locale } from '@/i18n';
import { color, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

/**
 * Design-system reference screen.
 *
 * Temporary home route for Phase 1: it exercises every primitive so token and
 * typography regressions are visible immediately rather than discovered inside a
 * clinical flow. Replaced by the real dashboard once routing lands in Phase 3.
 */
export default function DesignSystemScreen() {
  const { t, locale, setLocale } = useTranslation();
  const { isDesktop } = useTheme();
  const [identifier, setIdentifier] = useState('');

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={[styles.content, isDesktop && styles.contentDesktop]}>
        <View style={styles.header}>
          <Text variant="displayLg" tone="primary">
            {t('appName')}
          </Text>
          <Text variant="bodyLg" tone="onSurfaceVariant">
            {t('appTagline')}
          </Text>
        </View>

        <Section title="Connectivité">
          <SyncIndicator status="connected" />
          <SyncIndicator status="pending" pendingCount={3} />
          <SyncIndicator status="offline" />
        </Section>

        <Section title="Identité patient">
          <PatientIdBar nom="Dubois" prenom="Sophie" mrn="849201-B" allergies={['Pénicilline']} />
          <PatientIdBar nom="Ben Salah" prenom="Karim" mrn="731544-A" />
        </Section>

        <Section title="États">
          <Row style={styles.row}>
            <StatusChip label="Stérile" tone="success" glyph="✓" />
            <StatusChip label="Expire bientôt" tone="warning" glyph="!" />
            <StatusChip label="Contaminé" tone="danger" glyph="✕" />
            <StatusChip label="En cours" tone="info" />
            <StatusChip label="Libre" tone="neutral" />
          </Row>
        </Section>

        <Section title="Saisie">
          <Input
            label={t('authIdentifier')}
            placeholder={t('authIdentifierHint')}
            icon="badge"
            value={identifier}
            onChangeText={setIdentifier}
            autoCapitalize="characters"
          />
          <Input
            label="Numéro de plateau"
            placeholder="TRAY-8492-ORT"
            icon="qr-code-2"
            mono
            error="Ce plateau n'est pas stérile."
          />
        </Section>

        <Section title="Actions">
          <Button label={t('authSignIn')} block />
          <Button label={t('actionCancel')} variant="secondary" block />
          <Button label="Signaler incident" variant="danger" block />
          <Button label={t('stateLoading')} loading block />
        </Section>

        <Section title="Données numériques">
          <Card accent="primary">
            <Text variant="labelSm" tone="onSurfaceVariant">
              TEMPS ÉCOULÉ
            </Text>
            <Text variant="monoData" style={styles.timer}>
              01:24:15
            </Text>
          </Card>
        </Section>

        <Section title="Chargement">
          <SkeletonList rows={2} />
        </Section>

        <Section title={t('settingsLanguage')}>
          <Row style={styles.row}>
            {(Object.keys(localeLabels) as Locale[]).map((code) => (
              <Button
                key={code}
                label={localeLabels[code]}
                variant={locale === code ? 'primary' : 'secondary'}
                onPress={() => setLocale(code)}
              />
            ))}
          </Row>
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {title.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    backgroundColor: color.background,
    flex: 1,
  },
  content: {
    gap: space.lg,
    padding: space.md,
  },
  contentDesktop: {
    alignSelf: 'center',
    maxWidth: 720,
    padding: space.xxl,
    width: '100%',
  },
  header: {
    gap: space.xs,
  },
  section: {
    gap: space.sm,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  timer: {
    fontSize: 32,
    lineHeight: 40,
  },
});
