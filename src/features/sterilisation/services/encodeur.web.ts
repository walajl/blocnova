import '@tensorflow/tfjs-backend-cpu';
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import { loadGraphModel } from '@tensorflow/tfjs-converter';
import { ready, setBackend, tensor4d, tidy, type Tensor } from '@tensorflow/tfjs-core';
import Constants from 'expo-constants';

/**
 * Le modèle, dans le navigateur : une photo entre, 1 024 nombres sortent.
 *
 * Ce fichier n'est chargé qu'à la première photo (import dynamique depuis
 * `PhotoIA.web.tsx`) : TensorFlow.js et les sept Mo du modèle ne pèsent pas
 * sur les écrans qui ne reconnaissent rien. Tout vient du serveur qui sert déjà
 * l'application (`public/models/`, `public/tfjs-wasm/`), jamais d'internet, et
 * la photo ne quitte pas le poste.
 *
 * Le calcul se fait en WebAssembly, pas sur la carte graphique. Le moteur WebGL
 * a été essayé d'abord et écarté sur mesure : sa première réponse après
 * chargement était fausse (cosinus 0,23 avec la référence), elle le restait
 * parfois toute la session — la « précision mesurée » changeait d'un essai à
 * l'autre sur les mêmes photos —, la page gelait 52 secondes le temps de
 * compiler ses shaders sur un Intel UHD, et ses nombres dépendent du GPU. Une
 * empreinte apprise sur un PC doit valoir sur un téléphone : WebAssembly rend
 * exactement les nombres de la référence, sur tous les postes, en 40 ms.
 */

const COTE = 224;

/** Une photo entière, ou une zone de la photo (un instrument d'une boîte étalée). */
export type Encodeur = (image: ImageBitmap, zone?: { x: number; y: number; w: number; h: number }) => number[];

export async function creerEncodeur(): Promise<Encodeur> {
  const base = Constants.expoConfig?.experiments?.baseUrl ?? '';
  setWasmPaths(`${base}/tfjs-wasm/`);
  // Sans WebAssembly (navigateur ancien, fichier .wasm non servi), le calcul
  // se fait en JavaScript : mêmes nombres, deux secondes au lieu de 40 ms.
  const wasm = await setBackend('wasm').catch(() => false);
  if (!wasm) await setBackend('cpu');
  await ready();

  const modele = await loadGraphModel(`${base}/models/mobilenet-v3-small/model.json`);

  const toile = document.createElement('canvas');
  toile.width = COTE;
  toile.height = COTE;
  // `willReadFrequently` garde la toile en mémoire centrale : relire ses
  // pixels est alors immédiat, et identique d'une fois sur l'autre.
  const trait = toile.getContext('2d', { willReadFrequently: true });
  if (!trait) throw new Error('canvas 2d indisponible');
  trait.imageSmoothingQuality = 'high';

  return (image, zone) => {
    // Ce que le modèle attend : 224 × 224, trois couleurs, de 0 à 1.
    if (zone) trait.drawImage(image, zone.x, zone.y, zone.w, zone.h, 0, 0, COTE, COTE);
    else trait.drawImage(image, 0, 0, COTE, COTE);
    const rgba = trait.getImageData(0, 0, COTE, COTE).data;
    const entree = new Float32Array(COTE * COTE * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4) {
      entree[j++] = rgba[i]! / 255;
      entree[j++] = rgba[i + 1]! / 255;
      entree[j++] = rgba[i + 2]! / 255;
    }
    const brut = tidy(() =>
      (modele.predict(tensor4d(entree, [1, COTE, COTE, 3])) as Tensor).dataSync(),
    );

    // Ramenée à la longueur 1, puis arrondie : cinq décimales suffisent au
    // cosinus et allègent ce que chaque poste télécharge.
    let norme = 0;
    for (const x of brut) norme += x * x;
    norme = Math.sqrt(norme) || 1;
    return Array.from(brut, (x) => Math.round((x / norme) * 1e5) / 1e5);
  };
}
