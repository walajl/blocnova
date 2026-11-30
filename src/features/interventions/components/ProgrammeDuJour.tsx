import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, Row, Text } from '@/components/ui';
import { predictDuration } from '@/features/scheduling/duration';
import { useTranslation } from '@/i18n';
import { color, space, touchTarget } from '@/theme/tokens';

import { nomCourt, type Intervention } from '../types';
import { InterventionStatusChip } from './InterventionStatusChip';

/**
 * Le programme du jour, ligne par ligne, dans l'ordre que le carnet du 19/09
 * donne pour chaque lecteur :
 *
 *   bloc        (chef de service, surveillant)  acte · heure · salle · chirurgien · instrumentiste
 *   chirurgien                                  patient · salle · heure · instrumentiste
 *
 * Une ligne mène au dossier de l'intervention.
 */
export function ProgrammeDuJour({
  interventions,
  vue = 'bloc',
}: {
  interventions: Intervention[];
  vue?: 'bloc' | 'chirurgien';
}) {
  const { t } = useTranslation();
  const router = useRouter();

  if (interventions.length === 0) {
    return (
      <Card>
        <Text variant="bodyMd" tone="onSurfaceVariant">{t('interNoneToday')}</Text>
      </Card>
    );
  }

  return (
    <Card style={styles.carte}>
      {interventions.map((i) => {
        const heure = new Date(i.date_prevue).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis',
          hour: '2-digit',
          minute: '2-digit',
        });
        const titre =
          vue === 'chirurgien'
            ? `${i.patient.nom.toUpperCase()} ${i.patient.prenom}`
            : i.acte.libelle;
        // La durée prévue par le modèle (le même que l'agenda du chirurgien).
        const prevue = predictDuration({
          acteCode: i.acte.code,
          surgeonId: i.chirurgien_id,
          scoreAsa: i.score_asa,
          urgence: i.urgence,
        });
        const equipeBase =
          vue === 'chirurgien'
            ? `${i.acte.libelle} · ${t('roleInstrumentiste')} ${nomCourt(i.instrumentiste)}`
            : `${t('roleChirurgien')} ${nomCourt(i.chirurgien)} · ${t('roleInstrumentiste')} ${nomCourt(i.instrumentiste)}`;
        const equipe = prevue ? `${equipeBase} · ≈ ${Math.round(prevue.minutes)} min` : equipeBase;

        return (
          <Pressable
            key={i.id}
            accessibilityRole="button"
            onPress={() => router.push(`/interventions/${i.id}` as never)}
          >
            <Row style={styles.ligne}>
              {/* Heure et salle en chasse fixe : on les lit d'un coup d'œil. */}
              <View style={styles.repere}>
                <Text variant="monoData" tone="onSurface">{heure}</Text>
                <Text variant="monoData" tone="onSurfaceVariant">{i.salle?.code ?? '—'}</Text>
                {i.salle?.bloc ? (
                  <Text variant="labelSm" tone="onSurfaceVariant">{i.salle.bloc.code}</Text>
                ) : null}
              </View>
              <View style={styles.flex}>
                <Text variant="bodyLg" tone="onSurface" numberOfLines={1}>{titre}</Text>
                <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={2}>{equipe}</Text>
              </View>
              <InterventionStatusChip statut={i.statut} />
            </Row>
          </Pressable>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  carte: { gap: 0, paddingVertical: space.xs },
  ligne: {
    alignItems: 'center',
    borderBottomColor: color.outlineVariant,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget,
    paddingVertical: space.xs,
  },
  repere: { minWidth: 72 },
  flex: { flex: 1 },
});
