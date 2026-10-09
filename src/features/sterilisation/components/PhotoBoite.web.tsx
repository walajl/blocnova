import { useRef, useState, type ChangeEvent } from 'react';
import { View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useTranslation } from '@/i18n';
import { space } from '@/theme/tokens';

import { chargerEncodeur } from '../services/chargeur.web';
import { decouper } from '../services/decoupage';
// Le fichier natif porte la signature ; l'import de type disparaît à la compilation.
import type { PhotoBoiteProps } from './PhotoBoite';

/** Le découpage travaille sur une copie réduite : 512 px suffisent à voir un instrument. */
const COTE_DECOUPAGE = 512;

/**
 * Photographie la boîte étalée sur le champ et rend l'empreinte de chaque
 * instrument trouvé. Le découpage se fait sur une copie réduite de la photo ;
 * chaque instrument est ensuite lu en pleine résolution, comme une photo seule.
 */
export function PhotoBoite({ label, variante = 'secondary', onBoite }: PhotoBoiteProps) {
  const { t } = useTranslation();
  const champ = useRef<HTMLInputElement>(null);
  const [travail, setTravail] = useState(false);
  const [erreur, setErreur] = useState(false);

  async function analyser(e: ChangeEvent<HTMLInputElement>) {
    const fichier = e.target.files?.[0];
    e.target.value = '';
    if (!fichier) return;

    setTravail(true);
    setErreur(false);
    try {
      const debut = performance.now();
      const encoder = await chargerEncodeur();
      const image = await createImageBitmap(fichier);

      const echelle = Math.min(1, COTE_DECOUPAGE / Math.max(image.width, image.height));
      const l = Math.max(1, Math.round(image.width * echelle));
      const h = Math.max(1, Math.round(image.height * echelle));
      const toile = document.createElement('canvas');
      toile.width = l;
      toile.height = h;
      const trait = toile.getContext('2d', { willReadFrequently: true });
      if (!trait) throw new Error('canvas 2d indisponible');
      trait.drawImage(image, 0, 0, l, h);
      const zones = decouper(trait.getImageData(0, 0, l, h).data, l, h);

      const instruments = zones.map((z) => {
        const zone = {
          x: Math.round(z.x / echelle),
          y: Math.round(z.y / echelle),
          w: Math.round(z.w / echelle),
          h: Math.round(z.h / echelle),
        };
        return { zone, vecteur: encoder(image, zone) };
      });
      const largeur = image.width;
      const hauteur = image.height;
      image.close();
      onBoite({
        uri: URL.createObjectURL(fichier),
        largeur,
        hauteur,
        instruments,
        ms: Math.round(performance.now() - debut),
      });
    } catch {
      setErreur(true);
    } finally {
      setTravail(false);
    }
  }

  return (
    <View style={{ alignItems: 'flex-start', gap: space.sm }}>
      <input
        ref={champ}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void analyser(e)}
        style={{ display: 'none' }}
        tabIndex={-1}
        aria-hidden="true"
      />
      <Button label={label} variant={variante} loading={travail} onPress={() => champ.current?.click()} />
      {erreur ? (
        <Text variant="bodyMd" tone="error">
          {t('iaPhotoError')}
        </Text>
      ) : null}
    </View>
  );
}
