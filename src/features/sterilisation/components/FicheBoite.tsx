import { StyleSheet, View } from 'react-native';

import { Card, Row, Text } from '@/components/ui';
import { useTranslation } from '@/i18n';
import { space } from '@/theme/tokens';

import { daysUntilExpiry, type Boite } from '../types';
import { BoiteStatusChip } from './BoiteStatusChip';

/**
 * L'identité d'une boîte : code, nom, statut, cycles et dates. La même carte
 * sur la fiche ouverte par un scan et sur l'écran de vérification.
 */
export function FicheBoite({ boite }: { boite: Boite }) {
  const { t } = useTranslation();
  const jours = daysUntilExpiry(boite);
  // Le scan la refuse ; la fiche dit pourquoi et ce qu'il reste à faire.
  const perimee = boite.statut === 'sterile' && jours !== null && jours < 0;

  return (
    <Card accent={boite.statut === 'contamine' || perimee ? 'error' : 'primary'} style={styles.gap}>
      <Text variant="monoData" tone="onSurfaceVariant">
        {boite.code}
      </Text>
      <Text variant="headlineMd" tone="onSurface">
        {boite.libelle}
      </Text>
      <BoiteStatusChip boite={boite} />
      {perimee ? (
        <Text variant="bodyMd" tone="error">
          {t('boxExpiredReprocess', { date: formatDate(boite.date_expiration) })}
        </Text>
      ) : null}

      <Row style={styles.facts}>
        <Fact label={t('sterilCycleCount')} value={String(boite.cycle_count)} />
        <Fact label={t('sterilSterilisedOn')} value={formatDate(boite.date_sterilisation)} />
        <Fact label={t('sterilExpiresOn')} value={formatDate(boite.date_expiration)} />
      </Row>
    </Card>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {label.toUpperCase()}
      </Text>
      <Text variant="monoData" tone="onSurface">
        {value}
      </Text>
    </View>
  );
}

export function formatDate(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const styles = StyleSheet.create({
  gap: { gap: space.xs },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, marginTop: space.sm },
  fact: { gap: 2 },
});
