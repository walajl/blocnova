import { Text } from '@/components/ui';
import { useTranslation } from '@/i18n';

export interface PieceJointe {
  mime: 'image/jpeg' | 'application/pdf';
  /** Le contenu en base64, sans préfixe `data:`. */
  contenu: string;
}

export interface PhotoDocumentProps {
  label: string;
  onPiece: (piece: PieceJointe) => Promise<void>;
}

/**
 * Application installée : la prise de vue des documents se fait depuis
 * l'application web, que le navigateur du même téléphone ouvre.
 */
export function PhotoDocument(_props: PhotoDocumentProps) {
  const { t } = useTranslation();
  return (
    <Text variant="bodyMd" tone="onSurfaceVariant">
      {t('docWebOnly')}
    </Text>
  );
}
