import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { Button, Screen, SkeletonList, Text } from '@/components/ui';
import { useBoiteParEtiquette } from '@/features/sterilisation/hooks/useSterilisation';
import { etiquetteGardee, noterLecture, oublierEtiquetteGardee } from '@/features/sterilisation/services/lecture';
import { lireEtiquette } from '@/features/sterilisation/services/qr';
import { useTranslation } from '@/i18n';

/**
 * Où mène l'étiquette d'une boîte (`…/b#<secret>`) quand l'appareil photo d'un
 * téléphone la lit : la fiche de la boîte. Le secret est dans le « # », jamais
 * envoyé au serveur ; s'il a fallu se connecter d'abord, il a attendu dans
 * l'onglet (`garderEtiquette`).
 */
export default function EtiquetteScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const [secret] = useState(() => lireEtiquette(globalThis.location?.hash ?? '') ?? etiquetteGardee());
  const { data: boite, isPending, isError } = useBoiteParEtiquette(secret);

  useEffect(() => {
    if (!boite || !secret) return;
    oublierEtiquetteGardee();
    noterLecture(boite.id, secret);
    // Remplace l'entrée /b#secret de l'historique : le secret n'y reste pas.
    router.replace(`/boites/${boite.id}` as never);
  }, [boite, secret, router]);

  if (secret && isPending) {
    return (
      <Screen>
        <SkeletonList rows={3} />
      </Screen>
    );
  }

  if (!secret || isError || !boite) {
    return (
      <Screen>
        <Text variant="bodyMd" tone="error">
          {t('scanUnknown')}
        </Text>
        <Button label={t('navScanner')} variant="secondary" onPress={() => router.replace('/scanner' as never)} />
      </Screen>
    );
  }

  return null;
}
