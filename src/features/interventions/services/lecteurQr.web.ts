import { prepareZXingModule } from 'barcode-detector/ponyfill';
import Constants from 'expo-constants';

/**
 * Le navigateur lit les QR avec son BarcodeDetector quand il en a un (Chrome
 * sur Android) ; sinon (iPhone, PC Windows) expo-camera passe par zxing, en
 * WebAssembly. Ce fichier-là est servi par l'application (`public/zxing/`),
 * jamais par un CDN : le réseau de l'hôpital n'a pas d'accès à internet.
 */
export function preparerLecteurQr(): void {
  const base = Constants.expoConfig?.experiments?.baseUrl ?? '';
  prepareZXingModule({
    overrides: {
      locateFile: (chemin: string, prefixe: string) =>
        chemin.endsWith('.wasm') ? `${base}/zxing/${chemin}` : prefixe + chemin,
    },
  });
}
