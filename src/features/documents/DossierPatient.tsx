import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Row, Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { Lien } from '@/features/sterilisation/components/Lien';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, space } from '@/theme/tokens';

import { ouvrirPiece, useAjouterDocument, useDocumentsPatient, type TypeDocument } from './documents';
import { PhotoDocument } from './PhotoDocument';

const TYPES: { cle: TypeDocument; label: TranslationKey }[] = [
  { cle: 'analyse', label: 'docAnalyse' },
  { cle: 'imagerie', label: 'docImagerie' },
  { cle: 'autre', label: 'docAutre' },
];

/**
 * Carnet : « une partie où l'on photographie le dossier : analyses et
 * imagerie ». Les pièces du patient choisi, et de quoi en ajouter.
 */
export function DossierPatient({ patientId }: { patientId: string }) {
  const { t } = useTranslation();
  const { client } = useAuth();
  const { data: pieces } = useDocumentsPatient(patientId);
  const ajouter = useAjouterDocument(patientId);
  const [type, setType] = useState<TypeDocument>('analyse');

  return (
    <View style={styles.bloc}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {t('docTitle').toUpperCase()}
      </Text>
      {(pieces ?? []).length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('docNone')}
        </Text>
      ) : (
        (pieces ?? []).map((p) => (
          <Row key={p.id} style={[styles.piece, styles.separee]}>
            <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
              {t(TYPES.find((x) => x.cle === p.type)?.label ?? 'docAutre')}
              {p.libelle ? ` · ${p.libelle}` : ''}
            </Text>
            <Text variant="monoData" tone="onSurfaceVariant">
              {new Date(p.created_at).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' })}
            </Text>
            <Lien label={t('docOpen')} icon="open-in-new" onPress={() => void ouvrirPiece(client!, 'documents_patient', p.id)} />
          </Row>
        ))
      )}
      <Row style={styles.types}>
        {TYPES.map((x) => (
          <Button
            key={x.cle}
            label={t(x.label)}
            variant={type === x.cle ? 'primary' : 'secondary'}
            onPress={() => setType(x.cle)}
          />
        ))}
      </Row>
      <PhotoDocument
        label={t('docAdd')}
        onPiece={(piece) => ajouter.mutateAsync({ type, libelle: '', piece })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: space.sm },
  flex: { flex: 1 },
  piece: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.xs },
  separee: { borderTopColor: color.outlineVariant, borderTopWidth: 1 },
  types: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
