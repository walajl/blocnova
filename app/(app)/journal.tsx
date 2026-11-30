import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, Row, Screen, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { useCollegues } from '@/features/messages/messages';
import { ROLE_LABEL } from '@/features/navigation/routes';
import { useJournal, type LigneJournal } from '@/features/qualite/qualite';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, radius, space, touchTarget } from '@/theme/tokens';

const ACTION: Record<string, TranslationKey> = { INSERT: 'auditInsert', UPDATE: 'auditUpdate', DELETE: 'auditDelete' };

/** Les champs qui ont changé, sans les horodatages techniques. */
function champsModifies(l: LigneJournal): string[] {
  if (!l.old_data || !l.new_data) return [];
  return Object.keys(l.new_data).filter(
    (k) => !['updated_at', 'created_at'].includes(k) && JSON.stringify(l.old_data![k]) !== JSON.stringify(l.new_data![k]),
  );
}

/**
 * Le journal d'audit (Recommandations, sécurité) : qui a fait quoi et quand,
 * sur chaque table sensible. Les triggers l'écrivent depuis 1.0 ; la base n'en
 * laisse la lecture qu'au chef de service.
 */
export default function JournalScreen() {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const { data: lignes, isPending, isError } = useJournal();
  const { data: collegues } = useCollegues();
  const [table, setTable] = useState<string | null>(null);

  const noms = useMemo(() => new Map((collegues ?? []).map((c) => [c.id, c])), [collegues]);
  const tables = [...new Set((lignes ?? []).map((l) => l.table_name))].sort();
  const vues = (lignes ?? []).filter((l) => !table || l.table_name === table);

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('navJournal')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('auditIntro')}
        </Text>
      </View>
      <Row role="tablist" style={[styles.filtres, rowDirection]}>
        {[null, ...tables].map((nom) => (
          <Pressable
            key={nom ?? 'toutes'}
            accessibilityRole="tab"
            aria-selected={table === nom}
            onPress={() => setTable(nom)}
            style={[styles.filtre, table === nom && styles.filtreActif]}
          >
            <Text variant="labelSm" tone={table === nom ? 'onPrimary' : 'onSurface'}>
              {nom ?? t('boxesFilterAll')}
            </Text>
          </Pressable>
        ))}
      </Row>
      <Card style={styles.liste}>
        {isPending ? (
          <SkeletonList rows={8} />
        ) : isError ? (
          <Text variant="bodyMd" tone="error">
            {t('auditDenied')}
          </Text>
        ) : vues.length === 0 ? (
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('stateEmpty')}
          </Text>
        ) : (
          vues.map((l, i) => {
            const qui = l.actor_id ? noms.get(l.actor_id) : undefined;
            const champs = champsModifies(l);
            return (
              <Row key={l.id} style={[styles.ligne, rowDirection, i > 0 && styles.filet]}>
                <Text variant="monoData" tone="onSurfaceVariant" style={styles.quand}>
                  {new Date(l.created_at).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </Text>
                <View style={styles.flex}>
                  <Text variant="labelLg" tone="onSurface">
                    {t(ACTION[l.action] ?? 'auditUpdate')} · {l.table_name}
                  </Text>
                  {champs.length ? (
                    <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={2}>
                      {champs.join(', ')}
                    </Text>
                  ) : null}
                </View>
                <Text variant="labelSm" tone="onSurfaceVariant" style={styles.qui}>
                  {qui ? `${qui.prenom} ${qui.nom} · ${t(ROLE_LABEL[qui.role])}` : t('auditSystem')}
                </Text>
              </Row>
            );
          })
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
  flex: { flex: 1 },
  filtres: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  filtre: {
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  filtreActif: { backgroundColor: color.primary, borderColor: color.primary },
  liste: { gap: 0 },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.md, paddingVertical: space.sm },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
  quand: { minWidth: 96 },
  qui: { maxWidth: 260 },
});
