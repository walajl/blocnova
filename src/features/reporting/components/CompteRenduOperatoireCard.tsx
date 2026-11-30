import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import { Button, Card, SkeletonList, Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTranslation } from '@/i18n';
import { color, fontFamily, radius, space } from '@/theme/tokens';

import { useCompteRenduOperatoire, useSignerCompteRenduOperatoire } from '../hooks/useCompteRendu';

/**
 * Carnet : « une partie compte rendu, à part du compte rendu du bloc, où le
 * chirurgien écrit ce qui s'est passé pendant l'opération, exactement, et le
 * signe de son nom ». Une fois signé, il se lit et ne se réécrit plus : la base
 * le refuse.
 */
export function CompteRenduOperatoireCard({
  interventionId,
  chirurgienId,
}: {
  interventionId: string;
  chirurgienId: string | null;
}) {
  const { t } = useTranslation();
  const { profile, role } = useAuth();
  const { data: cro, isPending } = useCompteRenduOperatoire(interventionId);
  const signer = useSignerCompteRenduOperatoire(interventionId);
  const [texte, setTexte] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  const auteur = role === 'chirurgien' && !!profile && profile.id === chirurgienId;

  async function signerTexte() {
    setErreur(null);
    try {
      await signer.mutateAsync(texte);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    }
  }

  return (
    <Card style={styles.carte}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {t('croTitle').toUpperCase()}
      </Text>
      {isPending ? (
        <SkeletonList rows={2} />
      ) : cro ? (
        <>
          <Text variant="bodyLg" tone="onSurface" style={styles.paragraphe}>
            {cro.texte}
          </Text>
          <Text variant="labelSm" tone="onSurfaceVariant">
            {t('croSignedBy', {
              nom: cro.chirurgien ? `${cro.chirurgien.prenom} ${cro.chirurgien.nom.toUpperCase()}` : '—',
              date: new Date(cro.signe_at).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short' }),
            })}
          </Text>
        </>
      ) : auteur ? (
        <>
          <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
            {t('croHint')}
          </Text>
          <TextInput
            accessibilityLabel={t('croTitle')}
            multiline
            value={texte}
            onChangeText={setTexte}
            placeholder={t('croPlaceholder')}
            placeholderTextColor={color.onSurfaceVariant}
            style={styles.saisie}
          />
          {erreur ? (
            <Text variant="bodyMd" tone="error">
              {erreur}
            </Text>
          ) : null}
          <Button
            label={t('croSign')}
            loading={signer.isPending}
            disabled={texte.trim().length < 20}
            onPress={() => void signerTexte()}
          />
        </>
      ) : (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('croNone')}
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  carte: { gap: space.sm },
  paragraphe: { maxWidth: 640 },
  saisie: {
    backgroundColor: color.surfaceContainerLowest,
    borderColor: color.outline,
    borderRadius: radius.base,
    borderWidth: 1,
    color: color.onSurface,
    fontFamily: fontFamily.regular,
    fontSize: 16,
    lineHeight: 24,
    maxWidth: 640,
    minHeight: 160,
    padding: space.md,
    textAlignVertical: 'top',
  },
});
