import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Card, Grid, Row, SkeletonList, Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { VigilancesCard } from '@/features/interventions/components/Carnet';
import { BoiteStatusChip } from '@/features/sterilisation/components/BoiteStatusChip';
import { useBoites } from '@/features/sterilisation/hooks/useSterilisation';
import type { Boite } from '@/features/sterilisation/types';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

/**
 * Trays needing action first. A CSSD operator opens this to find what to do
 * next, not to browse an inventory.
 */
const STATUS_PRIORITY: Record<string, number> = {
  contamine: 0,
  perime: 1,
  a_steriliser: 2,
  en_composition: 3,
  en_cours_sterilisation: 4,
  sterile: 5,
  en_utilisation: 6,
};

export default function SterilisationListScreen() {
  const { t } = useTranslation();
  const { gutter } = useTheme();
  const router = useRouter();
  const { role } = useAuth();
  const { data: boites, isPending, isError, refetch, isRefetching } = useBoites();

  const ordered = useMemo(
    () =>
      [...(boites ?? [])].sort(
        (a, b) =>
          (STATUS_PRIORITY[a.statut] ?? 9) - (STATUS_PRIORITY[b.statut] ?? 9) ||
          a.code.localeCompare(b.code),
      ),
    [boites],
  );

  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={{ padding: gutter, gap: space.md }}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
    >
      <View style={styles.header}>
        <Text variant="headlineMd" tone="onSurface">
          {t('navSterilisation')}
        </Text>
        <Row style={styles.headerActions}>
          <Button
            label={t('sterilCycles')}
            variant="secondary"
            onPress={() => router.push('/sterilisation/cycles' as never)}
          />
          {/* Le chef de service consulte l'état des boîtes ; il ne compose pas. */}
          {peut(role, 'composer') ? (
            <Button
              label={t('sterilNewTray')}
              onPress={() => router.push('/sterilisation/nouveau' as never)}
            />
          ) : null}
          {/* La reconnaissance par photo tourne dans le navigateur : c'est là
              qu'on lui apprend les instruments. */}
          {Platform.OS === 'web' && peut(role, 'empreinte') ? (
            <Button
              label={t('iaLearn')}
              variant="secondary"
              onPress={() => router.push('/sterilisation/apprendre' as never)}
            />
          ) : null}
        </Row>
      </View>

      <VigilancesCard />

      {isPending ? (
        <SkeletonList rows={4} />
      ) : isError ? (
        <View style={styles.centered}>
          <Text variant="bodyMd" tone="error">
            {t('stateError')}
          </Text>
          <Button label={t('actionRetry')} variant="secondary" onPress={() => void refetch()} />
        </View>
      ) : ordered.length === 0 ? (
        <View style={styles.centered}>
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('stateEmpty')}
          </Text>
        </View>
      ) : (
        // 300px minimum keeps a tray code, its label and its status legible; the
        // row fits as many of those as the screen allows.
        <Grid minColumnWidth={300}>
          {ordered.map((boite) => (
            <BoiteCard
              key={boite.id}
              boite={boite}
              onPress={() => router.push(`/sterilisation/${boite.id}` as never)}
            />
          ))}
        </Grid>
      )}
    </ScrollView>
  );
}

function BoiteCard({ boite, onPress }: { boite: Boite; onPress: () => void }) {
  const { t } = useTranslation();

  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.fill}>
      <Card style={styles.card}>
        <Row style={styles.cardHead}>
          {/* Monospace: tray codes are read against a printed label, where a
              transposed digit is easy to miss in a proportional face. */}
          <Text variant="monoData" tone="onSurfaceVariant">
            {boite.code}
          </Text>
          <MaterialIcons name="chevron-right" size={20} color={color.onSurfaceVariant} />
        </Row>

        <Text variant="titleMd" tone="onSurface" numberOfLines={2}>
          {boite.libelle}
        </Text>

        <Row style={styles.cardMeta}>
          <BoiteStatusChip boite={boite} />
          <Text variant="labelSm" tone="onSurfaceVariant">
            {t('sterilCycleCount')}: {boite.cycle_count}
          </Text>
        </Row>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { gap: space.sm },
  headerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  centered: { alignItems: 'center', gap: space.md, padding: space.xl },
  card: { gap: space.xs, height: '100%' },
  cardHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  cardMeta: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
