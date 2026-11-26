import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Row, Screen, SkeletonList, Text, useRowDirection } from '@/components/ui';
import {
  useCompteRenduData,
  useCompteRenduSignature,
  useValiderCompteRendu,
} from '@/features/reporting/hooks/useCompteRendu';
import { CompteRenduOperatoireCard } from '@/features/reporting/components/CompteRenduOperatoireCard';
import { renderCompteRendu } from '@/features/reporting/template';
import { useIntervention } from '@/features/interventions/hooks/useInterventions';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

export default function CompteRenduScreen() {
  const rowDirection = useRowDirection();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();

  const { data, isPending, isError } = useCompteRenduData(id);
  const { data: signature } = useCompteRenduSignature(id);
  const valider = useValiderCompteRendu(id);
  const { data: intervention } = useIntervention(id);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The person who signed, never the person exporting; unsigned prints « — ».
  const signataire = signature && 'signataire' in signature ? signature.signataire : null;
  const signedBy = signataire ? `${signataire.prenom} ${signataire.nom.toUpperCase()}` : '—';
  const signedAt = signature?.valide_at ?? new Date().toISOString();

  async function sign() {
    setError(null);
    if (!data) return;
    try {
      await valider.mutateAsync(data);
    } catch (e) {
      // The server refuses a report for an operation that is not closed, because
      // its counts are not yet reconciled. Surface that reason.
      setError(e instanceof Error ? e.message : t('stateError'));
    }
  }

  async function exportPdf() {
    if (!data) return;
    setBusy(true);
    setError(null);
    try {
      const html = renderCompteRendu(data, signedBy, signedAt);
      if (Platform.OS === 'web') {
        // A browser has no filesystem to share from; its print dialog is how a
        // PDF gets produced.
        await Print.printAsync({ html });
      } else {
        const { uri } = await Print.printToFileAsync({ html });
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t('stateError'));
    } finally {
      setBusy(false);
    }
  }

  if (isPending) {
    return (
      <Screen>
        <SkeletonList rows={4} />
      </Screen>
    );
  }

  if (isError || !data) {
    return (
      <Screen>
        <Text variant="bodyMd" tone="error">{t('stateError')}</Text>
        <Button label={t('actionBack')} variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  const isSigned = !!signature?.valide_at;

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={[styles.back, rowDirection]}>
        <MaterialIcons name="arrow-back" size={20} color={color.onSurfaceVariant} />
        <Text variant="labelSm" tone="onSurfaceVariant">{t('actionBack').toUpperCase()}</Text>
      </Pressable>

      <Text variant="headlineMd" tone="onSurface">{t('reportTitle')}</Text>
      <Text variant="bodyMd" tone="onSurfaceVariant">{t('reportDeterministic')}</Text>

      <Card style={styles.gap}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('reportPreview').toUpperCase()}</Text>
        <Ligne label={t('reportPatient')} value={`${data.patient.nom.toUpperCase()} ${data.patient.prenom}`} />
        <Ligne label={t('reportDossier')} value={data.patient.mrn} mono />
        <Ligne label={t('reportActe')} value={`${data.acte.libelle} (${data.acte.code})`} />
        <Ligne
          label={t('reportDuree')}
          value={data.intervention.duree_min ? `${data.intervention.duree_min} min` : '—'}
          mono
        />
        <Ligne label={t('preopTrays')} value={String(data.plateaux.length)} mono />
        <Ligne label={t('preopConsumables')} value={String(data.consommables.length)} mono />
        <Ligne label={t('reportIncidents')} value={String(data.alertes.length)} mono />
      </Card>

      {/* Le récit du chirurgien, à part du compte rendu assemblé du bloc. */}
      <CompteRenduOperatoireCard interventionId={id} chirurgienId={intervention?.chirurgien_id ?? null} />

      {error ? (
        <Card style={styles.errCard}>
          <Text variant="bodyMd" style={{ color: color.onErrorContainer }}>{error}</Text>
        </Card>
      ) : null}

      {isSigned ? (
        <Card style={styles.okCard}>
          <Row style={styles.row}>
            <MaterialIcons name="verified" size={18} color={color.onPrimaryFixed} />
            <Text variant="bodyMd" style={{ color: color.onPrimaryFixed }}>
              {t('reportSigned')}
            </Text>
          </Row>
        </Card>
      ) : (
        <Button
          label={t('reportSign')}
          block
          loading={valider.isPending}
          onPress={() => void sign()}
        />
      )}

      <Button
        label={t('reportExport')}
        variant="secondary"
        block
        loading={busy}
        onPress={() => void exportPdf()}
      />
    </Screen>
  );
}

function Ligne({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  const rowDirection = useRowDirection();
  return (
    <Row style={styles.row}>
      <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.rowLabel}>
        {label}
      </Text>
      <Text
        variant={mono ? 'monoData' : 'bodyMd'}
        tone="onSurface"
        style={styles.flex}
        numberOfLines={2}
      >
        {value}
      </Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.xs },
  flex: { flex: 1 },
  back: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  rowLabel: { minWidth: 110 },
  okCard: { backgroundColor: color.primaryFixed, borderColor: color.primary },
  errCard: { backgroundColor: color.errorContainer, borderColor: color.error },
});
