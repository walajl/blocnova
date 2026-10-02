import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Grid, Row, Screen, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { PhotoIA } from '@/features/sterilisation/components/PhotoIA';
import { Precision } from '@/features/sterilisation/components/ReconnaissanceCard';
import {
  useEmpreintes,
  useEnregistrerEmpreinte,
  useInstruments,
  useOublierEmpreintes,
} from '@/features/sterilisation/hooks/useSterilisation';
import { precisionMesuree } from '@/features/sterilisation/services/reconnaissance';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

/**
 * Apprendre ses instruments à l'IA.
 *
 * Le modèle embarqué ne connaît aucun instrument chirurgical : il sait
 * seulement dire si deux photos se ressemblent. C'est l'hôpital qui lui montre
 * les siens, quelques photos chacun, et la précision affichée en haut est
 * mesurée sur ces photos-là. Une photo mal prise se rattrape : on fait oublier
 * l'instrument et on recommence.
 */
export default function ApprendreInstrumentsScreen() {
  const rowDirection = useRowDirection();
  const { t } = useTranslation();
  const router = useRouter();
  const { role } = useAuth();
  const { data: instruments, isPending } = useInstruments();
  const { data: empreintes } = useEmpreintes();
  const enregistrer = useEnregistrerEmpreinte();
  const oublier = useOublierEmpreintes();

  const [erreur, setErreur] = useState<string | null>(null);
  // L'oubli se confirme : un premier appui arme, le second efface.
  const [aOublier, setAOublier] = useState<string | null>(null);

  const mesure = useMemo(() => (empreintes ? precisionMesuree(empreintes) : null), [empreintes]);
  const photos = useMemo(() => {
    const n = new Map<string, number>();
    for (const e of empreintes ?? []) n.set(e.instrument_id, (n.get(e.instrument_id) ?? 0) + 1);
    return n;
  }, [empreintes]);

  const surLeWeb = Platform.OS === 'web';
  const peutApprendre = surLeWeb && peut(role, 'empreinte');

  async function apprendre(instrument_id: string, vecteur: number[]) {
    setErreur(null);
    setAOublier(null);
    try {
      await enregistrer.mutateAsync({ instrument_id, vecteur });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    }
  }

  async function faireOublier(instrumentId: string) {
    if (aOublier !== instrumentId) {
      setAOublier(instrumentId);
      return;
    }
    setErreur(null);
    setAOublier(null);
    try {
      await oublier.mutateAsync(instrumentId);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    }
  }

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={[styles.back, rowDirection]}>
        <MaterialIcons name="arrow-back" size={20} color={color.onSurfaceVariant} />
        <Text variant="labelSm" tone="onSurfaceVariant">
          {t('actionBack').toUpperCase()}
        </Text>
      </Pressable>

      <Text variant="headlineMd" tone="onSurface">
        {t('iaLearnTitle')}
      </Text>

      <Card style={styles.section}>
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('iaLearnIntro')}
        </Text>
        {surLeWeb ? (
          empreintes ? <Precision mesure={mesure} /> : null
        ) : (
          <PhotoIA label={t('iaAddPhotos')} onEmpreinte={() => undefined} />
        )}
      </Card>

      {erreur ? (
        <Text variant="bodyMd" tone="error">
          {erreur}
        </Text>
      ) : null}

      {isPending ? (
        <SkeletonList rows={4} />
      ) : (
        <Grid minColumnWidth={320}>
          {(instruments ?? []).map((ins) => {
            const n = photos.get(ins.id) ?? 0;
            return (
              <Card key={ins.id} style={styles.instrument}>
                <View style={styles.texte}>
                  <Text variant="bodyLg" tone="onSurface" numberOfLines={2}>
                    {ins.libelle}
                  </Text>
                  <Text variant="monoData" tone="onSurfaceVariant">
                    {ins.code}
                  </Text>
                </View>
                <Row style={styles.ligne}>
                  <Text variant="bodyMd" tone="onSurfaceVariant">
                    {t('iaPhotosLearned')}
                  </Text>
                  <Text variant="monoData" tone={n > 0 ? 'onSurface' : 'onSurfaceVariant'}>
                    {n}
                  </Text>
                </Row>
                {peutApprendre ? (
                  <Row style={styles.ligne}>
                    <PhotoIA
                      label={t('iaAddPhotos')}
                      multiple
                      onEmpreinte={(vecteur) => apprendre(ins.id, vecteur)}
                    />
                    {n > 0 ? (
                      <Button
                        label={t(aOublier === ins.id ? 'iaForgetConfirm' : 'iaForget')}
                        variant={aOublier === ins.id ? 'danger' : 'secondary'}
                        loading={oublier.isPending && oublier.variables === ins.id}
                        onPress={() => void faireOublier(ins.id)}
                      />
                    ) : null}
                  </Row>
                ) : null}
              </Card>
            );
          })}
        </Grid>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignItems: 'center', flexDirection: 'row', gap: space.xs, paddingVertical: space.xs },
  section: { gap: space.md },
  instrument: { gap: space.sm, height: '100%' },
  texte: { gap: 2 },
  ligne: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
