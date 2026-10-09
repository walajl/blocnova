import type { Zone } from '../services/decoupage';

export interface BoiteAnalysee {
  /** La photo, pour la montrer avec ses zones numérotées. */
  uri: string;
  largeur: number;
  hauteur: number;
  /** Chaque instrument trouvé : sa zone (en pixels de la photo) et son empreinte. */
  instruments: { zone: Zone; vecteur: number[] }[];
  /** Le temps total, découpage et empreintes compris. */
  ms: number;
}

export interface PhotoBoiteProps {
  label: string;
  variante?: 'primary' | 'secondary';
  onBoite: (boite: BoiteAnalysee) => void;
}

/**
 * Application installée : rien ici. La reconnaissance par photo vit dans
 * l'application web (voir `PhotoIA.tsx`), et la carte qui l'affiche le dit déjà.
 */
export function PhotoBoite(_props: PhotoBoiteProps) {
  return null;
}
