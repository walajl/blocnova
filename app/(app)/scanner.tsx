import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen, Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { QrScanner } from '@/features/interventions/components/QrScanner';
import { noterLecture } from '@/features/sterilisation/services/lecture';
import { lireEtiquette } from '@/features/sterilisation/services/qr';
import { boiteParCode, boiteParEtiquette } from '@/features/sterilisation/services/sterilisation';
import { useTranslation } from '@/i18n';
import { space } from '@/theme/tokens';

/**
 * Scanner une boîte, depuis n'importe quel rôle : sa fiche s'ouvre. Jusqu'en
 * 1.6.0 on ne scannait qu'au pré-opératoire d'une intervention, et une
 * étiquette lue ailleurs ne menait nulle part.
 *
 * Sans caméra, le code imprimé sous le QR ouvre la même fiche, en lecture :
 * associer la boîte à une intervention demande une étiquette lue.
 */
export default function ScannerScreen() {
  const { client } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function ouvrir(texte: string) {
    if (!client) return;
    setErreur(null);
    setOccupe(true);
    try {
      const secret = lireEtiquette(texte);
      const boite = secret ? await boiteParEtiquette(client, secret) : await boiteParCode(client, texte);
      if (!boite) {
        setErreur(t('scanUnknown'));
        return;
      }
      if (secret) noterLecture(boite.id, secret);
      router.push(`/boites/${boite.id}` as never);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    } finally {
      setOccupe(false);
    }
  }

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('scanTitle')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('scanIntro')}
        </Text>
      </View>
      <QrScanner
        onScan={(texte) => void ouvrir(texte)}
        busy={occupe}
        labels={{ manual: t('scanManual'), hint: t('scanManualHint'), camera: t('scanCamera') }}
      />
      {erreur ? (
        <Text variant="bodyMd" tone="error">
          {erreur}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
});
