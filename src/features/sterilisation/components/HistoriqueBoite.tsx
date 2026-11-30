import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card, Row, SkeletonList, StatusChip, Text } from '@/components/ui';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

import { useHistoriqueBoite } from '../hooks/useSterilisation';
import { Lien } from './Lien';

/** Les derniers passages d'abord ; une boîte en service en compte des dizaines. */
const VISIBLES = 5;

/**
 * Chaque passage de la boîte à l'autoclave : quand, sur quel appareil, par qui,
 * et le verdict. Une liste, un filet entre deux lignes.
 */
export function HistoriqueBoite({ boiteId }: { boiteId: string }) {
  const { t } = useTranslation();
  const { data: passages, isPending } = useHistoriqueBoite(boiteId);
  const [tout, setTout] = useState(false);
  const montres = tout ? (passages ?? []) : (passages ?? []).slice(0, VISIBLES);

  return (
    <Card flush>
      <Text variant="labelSm" tone="onSurfaceVariant" style={styles.titre}>
        {t('sterilHistory').toUpperCase()}
      </Text>
      {isPending ? (
        <SkeletonList rows={2} />
      ) : (passages ?? []).length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.ligne}>
          {t('sterilHistoryNone')}
        </Text>
      ) : (
        montres.map((p) => {
          const ok = p.statut === 'termine';
          return (
            <View key={p.cycle_id} style={[styles.ligne, styles.separee]}>
              <Row style={styles.haut}>
                <Text variant="monoData" tone="onSurface" style={styles.flex}>
                  {new Date(p.debut).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short' })}
                  {p.autoclave ? `  ·  ${p.autoclave}` : ''}
                </Text>
                {p.statut === 'en_cours' ? (
                  <StatusChip label={t('sterilCycleRunning')} tone="info" glyph="→" />
                ) : (
                  <StatusChip
                    label={ok ? t('sterilCycleDone') : t('sterilCycleFailed')}
                    tone={ok ? 'success' : 'danger'}
                    glyph={ok ? '✓' : '✕'}
                  />
                )}
              </Row>
              <Text variant="bodyMd" tone="onSurfaceVariant">
                {t('sterilHistoryBy', { nom: p.operateur ?? '—' })}
              </Text>
            </View>
          );
        })
      )}
      {!tout && (passages ?? []).length > VISIBLES ? (
        <View style={styles.ligne}>
          <Lien label={t('sterilHistoryAll', { n: (passages ?? []).length })} icon="history" onPress={() => setTout(true)} />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  titre: { paddingHorizontal: space.md, paddingTop: space.md },
  ligne: { gap: 2, paddingHorizontal: space.md, paddingVertical: space.sm },
  separee: { borderTopColor: color.outlineVariant, borderTopWidth: 1 },
  haut: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  flex: { flexGrow: 1, flexShrink: 1 },
});
