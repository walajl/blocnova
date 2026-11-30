import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Row, Screen, SkeletonList, StatusChip, Text } from '@/components/ui';
import type { StatusTone } from '@/components/ui';
import {
  useAcquitterAlerte,
  useOpenAlerts,
  type Alerte,
} from '@/features/alerts/hooks/useAlerts';
import { RemarqueCard } from '@/features/interventions/components/Carnet';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

/**
 * Les alertes ouvertes, lisibles et acquittables.
 *
 * Il manquait un écran. `AlertOverlay` ne montre que les alertes `critique`, et
 * rien d'autre ne lisait la table : une alerte `info` ou `warning` était écrite
 * en base, comptait dans la fenêtre du destinataire, et n'apparaissait sur aucun
 * écran. Personne ne pouvait donc l'acquitter, ce qui la rendait éternelle.
 *
 * C'était particulièrement visible depuis que les recommandations du chirurgien
 * — instruments supplémentaires, position du patient — génèrent une notification
 * `info` à l'instrumentiste : le manuel §6 était tenu côté base et rompu côté
 * écran, ce qui revient à ne pas l'être.
 *
 * L'écran reste délibérément sobre : c'est une liste à traiter, pas un tableau
 * de bord. La superposition rouge garde le monopole de l'interruption.
 */
export default function AlertesScreen() {
  const { t } = useTranslation();
  const { data: alertes, isPending, isError, refetch, tempsReelActif } = useOpenAlerts();

  return (
    <Screen>
      <Text variant="headlineMd" tone="onSurface">
        {t('alertsInboxTitle')}
      </Text>
      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('alertsInboxSubtitle')}
      </Text>

      {/* L'état de la diffusion est affiché plutôt que supposé. Un socket qui
          n'arrive jamais à se connecter laissait l'écran parfaitement muet, et
          rien ne distinguait « aucune alerte » de « les alertes n'arrivent
          plus ». Le repli par sondage rend la panne supportable ; le dire la
          rend honnête. */}
      <Row style={styles.statut}>
        <MaterialIcons
          name={tempsReelActif ? 'bolt' : 'sync-problem'}
          size={16}
          color={tempsReelActif ? color.primary : color.onSurfaceVariant}
        />
        <Text variant="labelSm" tone="onSurfaceVariant">
          {tempsReelActif ? t('alertsRealtimeLive') : t('alertsRealtimeOffline')}
        </Text>
      </Row>

      {isPending ? (
        <SkeletonList rows={3} />
      ) : isError ? (
        /* L'échec ne doit surtout pas ressembler au vide. L'écran ne regardait
           que `isPending` et la longueur : une requête en échec laisse `data`
           indéfini sans être en attente, et la page affirmait alors « aucune
           alerte ouverte » pendant qu'une alerte critique était ouverte. C'est
           exactement l'ambiguïté que cet écran prétend supprimer. */
        <Card accent="error">
          <Text variant="bodyMd" tone="onSurface">
            {t('alertsInboxFailed')}
          </Text>
          <Button label={t('actionRetry')} variant="secondary" onPress={() => void refetch()} />
        </Card>
      ) : (alertes ?? []).length === 0 ? (
        <Card>
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('alertsInboxEmpty')}
          </Text>
        </Card>
      ) : (
        (alertes ?? []).map((alerte) => <LigneAlerte key={alerte.id} alerte={alerte} />)
      )}

      {/* Carnet : « la partie alerte reçoit et envoie ». Envoyer à un rôle ou à
          une équipe, depuis la même page où l'on reçoit. */}
      <RemarqueCard interventionId={null} />
    </Screen>
  );
}

const TONES: Record<Alerte['severite'], StatusTone> = {
  critique: 'danger',
  warning: 'warning',
  info: 'info',
};

const GLYPHS: Record<Alerte['severite'], string> = {
  critique: '!',
  warning: '△',
  info: 'i',
};

function LigneAlerte({ alerte }: { alerte: Alerte }) {
  const { t } = useTranslation();
  const router = useRouter();
  const acquitter = useAcquitterAlerte();

  const libelle = {
    critique: t('alertsSeverityCritique'),
    warning: t('alertsSeverityWarning'),
    info: t('alertsSeverityInfo'),
  }[alerte.severite];

  return (
    <Card accent={alerte.severite === 'critique' ? 'error' : null} style={styles.carte}>
      <Row style={styles.entete}>
        <StatusChip
          label={libelle}
          tone={TONES[alerte.severite]}
          glyph={GLYPHS[alerte.severite]}
        />
        <Text variant="monoData" tone="onSurfaceVariant">
          {new Date(alerte.created_at).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </Text>
      </Row>

      <Text variant="bodyLg" tone="onSurface">
        {alerte.message}
      </Text>

      {acquitter.isError ? (
        <Text variant="labelSm" tone="error">
          {t('alertsAckFailed')}
        </Text>
      ) : null}

      <View style={styles.actions}>
        {alerte.intervention_id ? (
          <Button
            label={t('alertsCaseLink')}
            variant="secondary"
            onPress={() => router.push(`/interventions/${alerte.intervention_id}` as never)}
          />
        ) : null}
        <Button
          label={t('alertAcknowledge')}
          loading={acquitter.isPending}
          onPress={() => acquitter.mutate(alerte.id)}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  statut: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  carte: { gap: space.sm },
  entete: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
