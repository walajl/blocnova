import { useRef, useState, type ChangeEvent } from 'react';
import { View } from 'react-native';

import { Text } from '@/components/ui';
import { Lien } from '@/features/sterilisation/components/Lien';
import { useTranslation } from '@/i18n';
import { space } from '@/theme/tokens';

import type { PhotoDocumentProps } from './PhotoDocument';

/** Assez pour lire une analyse ou un tracé ; une photo de 12 Mpx en sort sous 500 Ko. */
const COTE_MAX = 1600;
/** La limite de la base, en octets. */
const OCTETS_MAX = 2_000_000;

function enBase64(blob: Blob): Promise<string> {
  return new Promise((ok, ko) => {
    const lecteur = new FileReader();
    lecteur.onload = () => ok(String(lecteur.result).split(',')[1] ?? '');
    lecteur.onerror = () => ko(lecteur.error);
    lecteur.readAsDataURL(blob);
  });
}

/** Réduit une photo à 1 600 px et la ré-encode en JPEG, sur l'appareil. */
async function compresser(fichier: File): Promise<Blob> {
  const image = await createImageBitmap(fichier);
  const echelle = Math.min(1, COTE_MAX / Math.max(image.width, image.height));
  const toile = document.createElement('canvas');
  toile.width = Math.round(image.width * echelle);
  toile.height = Math.round(image.height * echelle);
  toile.getContext('2d')!.drawImage(image, 0, 0, toile.width, toile.height);
  image.close();
  return new Promise((ok, ko) =>
    toile.toBlob((b) => (b ? ok(b) : ko(new Error('compression'))), 'image/jpeg', 0.82),
  );
}

/**
 * Photographier une pièce (analyse, imagerie, tracé d'autoclave) ou joindre un
 * PDF. Sur un téléphone, le champ ouvre l'appareil photo ; sur un PC, les
 * fichiers. La photo est compressée avant de partir : le réseau de l'hôpital
 * est lent et la base garde tout.
 */
export function PhotoDocument({ label, onPiece }: PhotoDocumentProps) {
  const { t } = useTranslation();
  const champ = useRef<HTMLInputElement>(null);
  const [travail, setTravail] = useState(false);
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);

  async function choisir(e: ChangeEvent<HTMLInputElement>) {
    const fichiers = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fichiers.length === 0) return;
    setTravail(true);
    setRetour(null);
    try {
      for (const fichier of fichiers) {
        const pdf = fichier.type === 'application/pdf';
        const blob = pdf ? fichier : await compresser(fichier);
        if (blob.size > OCTETS_MAX) throw new Error(t('docTooBig'));
        await onPiece({ mime: pdf ? 'application/pdf' : 'image/jpeg', contenu: await enBase64(blob) });
      }
      setRetour({ ok: true, texte: t('docAdded', { n: fichiers.length }) });
    } catch (err) {
      setRetour({ ok: false, texte: err instanceof Error ? err.message : t('stateError') });
    } finally {
      setTravail(false);
    }
  }

  return (
    <View style={{ alignItems: 'flex-start', gap: space.xs }}>
      <input
        ref={champ}
        type="file"
        accept="image/*,application/pdf"
        capture="environment"
        multiple
        onChange={(e) => void choisir(e)}
        style={{ display: 'none' }}
        tabIndex={-1}
        aria-hidden="true"
      />
      <Lien label={label} icon="add-a-photo" loading={travail} onPress={() => champ.current?.click()} />
      {retour ? (
        <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'} accessibilityLiveRegion="polite">
          {retour.texte}
        </Text>
      ) : null}
    </View>
  );
}
