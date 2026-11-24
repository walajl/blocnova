import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Row, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { ROLE_LABEL } from '@/features/navigation/routes';
import { useTranslation } from '@/i18n';
import { APP_ROLES } from '@/types/domain';
import { color, space, touchTarget } from '@/theme/tokens';

import { CarteStat, RangeeStats, Section, TuilesAcces } from './Elements';

/**
 * L'administrateur gère les comptes, les rôles et les réglages. Son tableau de
 * bord ne montre aucun patient : la base ne lui en rend aucun.
 */
export function DashboardAdministrateur() {
  const { t } = useTranslation();
  const { client } = useAuth();
  const router = useRouter();
  const rowDirection = useRowDirection();
  const { data: comptes, isPending } = useQuery({
    queryKey: ['administration', 'comptes'],
    queryFn: async () => {
      const { data, error } = await client!.from('profiles').select('role, actif');
      if (error) throw new Error(error.message);
      return data as { role: (typeof APP_ROLES)[number]; actif: boolean }[];
    },
    enabled: !!client,
  });
  const actifs = (comptes ?? []).filter((c) => c.actif);

  return (
    <View style={styles.page}>
      <Text variant="headlineMd" tone="onSurface">
        {t('adminTitle')}
      </Text>
      <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
        {t('adminIntro')}
      </Text>
      <RangeeStats>
        <CarteStat icone="account-check-outline" titre={t('adminActive')} valeur={isPending ? '—' : actifs.length} />
        <CarteStat
          icone="account-off-outline"
          titre={t('adminInactive')}
          valeur={isPending ? '—' : (comptes ?? []).length - actifs.length}
        />
      </RangeeStats>
      <Section icone="account-group-outline" titre={t('adminByRole')}>
        {isPending ? (
          <SkeletonList rows={4} />
        ) : (
          APP_ROLES.map((r, i) => (
            <Row key={r} style={[styles.ligne, rowDirection, i > 0 && styles.filet]}>
              <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
                {t(ROLE_LABEL[r])}
              </Text>
              <Text variant="monoData" tone="onSurface">
                {actifs.filter((c) => c.role === r).length}
              </Text>
            </Row>
          ))
        )}
      </Section>
      <Section icone="lightning-bolt-outline" titre={t('myQuickActions')}>
        <TuilesAcces
          tuiles={[
            { label: t('navPersonnel'), icone: 'account-group-outline', onPress: () => router.push('/personnel' as never) },
            { label: t('navJournal'), icone: 'history', onPress: () => router.push('/journal' as never) },
            { label: t('navSettings'), icone: 'cog-outline', onPress: () => router.push('/settings' as never) },
          ]}
        />
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: space.lg },
  paragraphe: { maxWidth: 640 },
  flex: { flex: 1 },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: touchTarget },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
});
