import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useTranslation } from '@/i18n';
import { color, radius, space } from '@/theme/tokens';

import type { Encodeur } from '../services/encodeur.web';
import { Lien } from './Lien';
// `./PhotoIA` désigne ici le fichier natif. L'import ne porte que le type : il
// disparaît à la compilation, et les deux fichiers gardent une seule signature.
import type { PhotoIAProps } from './PhotoIA';

let encodeur: Promise<Encodeur> | null = null;

/** Le modèle se charge à la première photo, une fois pour toute la session. */
function charger(): Promise<Encodeur> {
  if (encodeur) return encodeur;

  const chargement = import('../services/encodeur.web').then((m) => m.creerEncodeur());
  encodeur = chargement;
  // Un chargement raté (réseau coupé au mauvais moment) doit pouvoir être retenté.
  chargement.catch(() => {
    encodeur = null;
  });
  return chargement;
}

/**
 * Prend une photo et en rend l'empreinte.
 *
 * Un champ de fichier plutôt qu'un flux caméra : sur un téléphone il ouvre
 * l'appareil photo, sur un PC il ouvre les fichiers — le même code sert les
 * deux, sans demander de permission à l'avance.
 *
 * ponytail: pas de capture depuis la webcam d'un PC, seulement ses fichiers.
 * Si les postes fixes en ont besoin, un flux `getUserMedia` dessiné sur la
 * toile de l'encodeur suffit.
 */
export function PhotoIA({
  label,
  multiple = false,
  apercu = false,
  variante = 'secondary',
  onEmpreinte,
}: PhotoIAProps) {
  const { t } = useTranslation();
  const champ = useRef<HTMLInputElement>(null);
  const [travail, setTravail] = useState(false);
  const [erreur, setErreur] = useState(false);
  const [uri, setUri] = useState<string | null>(null);

  // L'aperçu tient une URL d'objet : elle est rendue dès qu'il change ou disparaît.
  useEffect(() => {
    if (!uri) return undefined;
    return () => URL.revokeObjectURL(uri);
  }, [uri]);

  async function analyser(e: ChangeEvent<HTMLInputElement>) {
    const fichiers = Array.from(e.target.files ?? []);
    e.target.value = ''; // la même photo peut être reprise deux fois de suite
    if (fichiers.length === 0) return;

    setTravail(true);
    setErreur(false);
    try {
      for (const fichier of fichiers) {
        let vecteur: number[];
        const debut = performance.now();
        try {
          const encoder = await charger();
          const image = await createImageBitmap(fichier);
          vecteur = encoder(image);
          image.close();
        } catch {
          setErreur(true);
          return;
        }
        if (apercu) setUri(URL.createObjectURL(fichier));
        // Hors du `try` : un refus du serveur n'est pas une photo illisible, et
        // c'est à l'écran appelant de le dire.
        await onEmpreinte(vecteur, Math.round(performance.now() - debut));
      }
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
        multiple={multiple}
        onChange={(e) => void analyser(e)}
        style={{ display: 'none' }}
        tabIndex={-1}
        aria-hidden="true"
      />
      {variante === 'discret' ? (
        <Lien label={label} icon="add-a-photo" loading={travail} onPress={() => champ.current?.click()} />
      ) : (
        <Button label={label} variant={variante} loading={travail} onPress={() => champ.current?.click()} />
      )}
      {apercu && uri ? (
        <img
          src={uri}
          alt={t('iaPhotoAlt')}
          // `contain`, pas `cover` : le modèle regarde la photo entière, l'aperçu
          // ne doit pas en montrer seulement le centre.
          style={{
            backgroundColor: color.surfaceContainer,
            border: `1px solid ${color.outlineVariant}`,
            borderRadius: radius.base,
            height: 160,
            objectFit: 'contain',
            width: 160,
          }}
        />
      ) : null}
      {erreur ? (
        <Text variant="bodyMd" tone="error">
          {t('iaPhotoError')}
        </Text>
      ) : null}
    </View>
  );
}
