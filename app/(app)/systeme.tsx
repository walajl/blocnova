import { useQuery } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Row, Screen, SkeletonList, StatusChip, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTranslation } from '@/i18n';
import { space } from '@/theme/tokens';

interface Sante {
  heure_serveur: string;
  version: string;
  taille_base: number;
  connexions: number;
  derniere_sauvegarde: string | null;
  taille_sauvegarde: number | null;
  sauvegardes_30j: number;
  echecs_30j: number;
  journal_lignes: number;
  journal_depuis: string | null;
  tables: { nom: string; octets: number }[];
}

const octets = (n: number | null | undefined, u: string[], loc: string) => {
  if (n == null) return '—';
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString(loc, { maximumFractionDigits: 1 })} ${u[i]}`;
};
const quand = (d: string | null, loc: string) =>
  d ? new Date(d).toLocaleString(loc, { timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short' }) : '—';

/**
 * The server's health, for a hospital that runs it untouched: did last night's
 * backup run, how large is the base, what grows. A backup older than 36 hours is
 * shown as a problem: on the hospital server the dump runs every night at 02:00.
 */
export default function SystemeScreen() {
  const { t, locale } = useTranslation();
  const loc = locale === 'ar' ? 'ar-TN' : 'fr-FR';
  const u = t('sysUnites').split(',');
  const { client, role } = useAuth();
  // Same roles as sante_systeme(): anyone else typing /systeme goes home, without calling it.
  const autorise = role === 'chef_service' || role === 'surveillant' || role === 'administrateur';
  const rowDirection = useRowDirection();
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['systeme', 'sante'],
    queryFn: async () => {
      const { data: d, error } = await client!.rpc('sante_systeme' as never);
      if (error) throw new Error(error.message);
      return d as unknown as Sante;
    },
    enabled: !!client && autorise,
    refetchInterval: 60_000,
  });

  const heures = data?.derniere_sauvegarde ? (Date.now() - new Date(data.derniere_sauvegarde).getTime()) / 3_600_000 : null;
  const sauvegardeOk = heures !== null && heures < 36;

  if (!autorise) return <Redirect href="/" />;

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">{t('navSysteme')}</Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>{t('sysIntro')}</Text>
      </View>
      {isPending ? (
        <SkeletonList rows={4} />
      ) : isError || !data ? (
        <Card>
          <Text variant="bodyMd" tone="error" role="alert">{t('stateError')}</Text>
          <Button label={t('actionRetry')} variant="secondary" onPress={() => void refetch()} />
        </Card>
      ) : (
        <>
          <Card style={styles.carte}>
            <Row style={[styles.ligne, rowDirection]}>
              <Text variant="titleMd" tone="onSurface" style={styles.flex}>{t('sysBackup')}</Text>
              <StatusChip
                label={sauvegardeOk ? t('sysOk') : t('sysCheck')}
                tone={sauvegardeOk ? 'success' : 'warning'}
                glyph={sauvegardeOk ? '✓' : '!'}
              />
            </Row>
            <Text variant="bodyMd" tone="onSurface">
              {data.derniere_sauvegarde
                ? t('sysBackupLast', { date: quand(data.derniere_sauvegarde, loc), taille: octets(data.taille_sauvegarde, u, loc) })
                : t('sysBackupNone')}
            </Text>
            <Text variant="bodyMd" tone="onSurfaceVariant">
              {t('sysBackup30', { n: data.sauvegardes_30j, echecs: data.echecs_30j })}
            </Text>
          </Card>

          <Card style={styles.carte}>
            <Text variant="titleMd" tone="onSurface">{t('sysBase')}</Text>
            <Text variant="figure" tone="primary">{octets(data.taille_base, u, loc)}</Text>
            {data.tables.map((tb) => (
              <Row key={tb.nom} style={[styles.ligne, rowDirection]}>
                <Text variant="monoData" tone="onSurface" style={styles.flex}>{tb.nom}</Text>
                <Text variant="monoData" tone="onSurfaceVariant">{octets(tb.octets, u, loc)}</Text>
              </Row>
            ))}
          </Card>

          <Card style={styles.carte}>
            <Text variant="titleMd" tone="onSurface">{t('sysJournal')}</Text>
            <Text variant="bodyMd" tone="onSurface">
              {t('sysJournalLines', { n: data.journal_lignes.toLocaleString(loc), date: quand(data.journal_depuis, loc) })}
            </Text>
          </Card>

          <Card style={styles.carte}>
            <Text variant="titleMd" tone="onSurface">{t('sysServer')}</Text>
            <Text variant="bodyMd" tone="onSurface">
              {t('sysServerLine', { heure: quand(data.heure_serveur, loc), version: data.version, n: data.connexions })}
            </Text>
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
  carte: { gap: space.sm },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
});
