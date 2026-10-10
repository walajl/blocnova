import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { Lien } from '@/features/sterilisation/components/Lien';
import { useTranslation } from '@/i18n';
import { space } from '@/theme/tokens';

import { ouvrirPiece, useJoindreTrace, useTracesCycle } from './documents';
import { PhotoDocument } from './PhotoDocument';

/**
 * Carnet : « après chaque cycle d'autoclave, on met le tracé de stérilisation
 * dans l'application ». Le tracé (le ticket imprimé, l'écran de l'autoclave)
 * se photographie et reste attaché au cycle.
 */
export function TracesCycle({ cycleId }: { cycleId: string }) {
  const { t } = useTranslation();
  const { client, role } = useAuth();
  const { data: traces } = useTracesCycle(cycleId);
  const joindre = useJoindreTrace(cycleId);

  return (
    <View style={styles.bloc}>
      {(traces ?? []).length === 0 ? (
        <Text variant="labelSm" tone="error">
          {t('traceMissing')}
        </Text>
      ) : (
        (traces ?? []).map((tr, i) => (
          <Lien
            key={tr.id}
            icon="receipt-long"
            label={t('traceOpen', { n: i + 1 })}
            onPress={() => void ouvrirPiece(client!, 'traces_cycle', tr.id)}
          />
        ))
      )}
      {peut(role, 'composer') ? (
        <PhotoDocument label={t('traceAdd')} onPiece={(p) => joindre.mutateAsync(p)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ bloc: { gap: space.xs, marginTop: space.xs } });
