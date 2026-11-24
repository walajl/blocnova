import { useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { Card, Grid, SkeletonList, StatusChip, Text } from '@/components/ui';
import { aujourdhui, useAbsences } from '@/features/absences/absences';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, space } from '@/theme/tokens';
import type { AppRole } from '@/types/domain';

export const ROLE_KEYS: Record<AppRole, TranslationKey> = {
  chef_service: 'roleChefService',
  surveillant: 'roleSurveillant',
  chirurgien: 'roleChirurgien',
  instrumentiste: 'roleInstrumentiste',
  panseur: 'rolePanseur',
  agent_sterilisation: 'roleAgentSterilisation',
  resident: 'roleResident',
  administrateur: 'roleAdministrateur',
};

/** Carnet : « au tableau de bord, la liste de chaque équipe ». */
export function EquipesCard() {
  const { t } = useTranslation();
  const { client } = useAuth();
  const { data: absents } = useAbsences(aujourdhui());
  const { data: equipes, isPending } = useQuery({
    queryKey: ['equipes', 'membres'],
    queryFn: async () => {
      const { data, error } = await client!
        .from('equipes')
        .select('id, nom, membres:profiles!profiles_equipe_id_fkey(id, nom, prenom, role, actif)')
        .order('nom');
      if (error) throw new Error(error.message);
      return data;
    },
    enabled: !!client,
  });

  return (
    <View style={styles.bloc}>
      <Text variant="titleMd" tone="onSurface">
        {t('dashTeams')}
      </Text>
      {isPending ? (
        <SkeletonList rows={2} />
      ) : (equipes ?? []).length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('dashTeamsNone')}
        </Text>
      ) : (
        <Grid minColumnWidth={280}>
          {(equipes ?? []).map((e) => {
            const membres = e.membres.filter((m) => m.actif);
            return (
              <Card key={e.id} flush>
                <Text variant="labelSm" tone="onSurfaceVariant" style={styles.titre}>
                  {e.nom.toUpperCase()} · {membres.length}
                </Text>
                {membres.map((m) => (
                  <View key={m.id} style={[styles.ligne, styles.separee]}>
                    <Text variant="bodyMd" tone="onSurface" style={styles.nom} numberOfLines={1}>
                      {m.nom.toUpperCase()} {m.prenom}
                    </Text>
                    {absents?.has(m.id) ? (
                      <StatusChip tone="warning" glyph="!" label={t('absTeamToday')} />
                    ) : (
                      <Text variant="labelSm" tone="onSurfaceVariant">
                        {t(ROLE_KEYS[m.role])}
                      </Text>
                    )}
                  </View>
                ))}
              </Card>
            );
          })}
        </Grid>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: space.sm },
  titre: { paddingHorizontal: space.md, paddingVertical: space.sm },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  separee: { borderTopColor: color.outlineVariant, borderTopWidth: 1 },
  nom: { flex: 1 },
});
