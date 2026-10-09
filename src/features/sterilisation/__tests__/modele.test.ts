/// <reference types="node" />
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Les fichiers que le navigateur télécharge pour reconnaître un instrument.
 *
 * Ils sont copiés dans `public/`, hors de portée du bundler : rien d'autre ne
 * signale un modèle abîmé (fin de ligne réécrite, téléchargement tronqué) ni un
 * moteur WebAssembly resté sur l'ancienne version après une montée de
 * `@tensorflow/tfjs-backend-wasm`. Dans les deux cas l'application se
 * construit, se déploie, et la reconnaissance échoue chez l'utilisateur.
 */
const racine = join(__dirname, '../../../..');
const sha256 = (chemin: string) => createHash('sha256').update(readFileSync(chemin)).digest('hex');

describe('modèle embarqué', () => {
  it.each([
    ['model.json', '1e8f09b5623522df'],
    ['group1-shard1of2.bin', 'e6bc95145068610e'],
    ['group1-shard2of2.bin', '7c0fb968f8362bf1'],
  ])('%s est celui qui a été mesuré', (fichier, debut) => {
    expect(sha256(join(racine, 'public/models/mobilenet-v3-small', fichier)).slice(0, 16)).toBe(debut);
  });
});

describe('moteur WebAssembly servi par l’application', () => {
  it.each(['tfjs-backend-wasm.wasm', 'tfjs-backend-wasm-simd.wasm', 'tfjs-backend-wasm-threaded-simd.wasm'])(
    '%s est celui du paquet installé',
    (fichier) => {
      expect(sha256(join(racine, 'public/tfjs-wasm', fichier))).toBe(
        sha256(join(racine, 'node_modules/@tensorflow/tfjs-backend-wasm/dist', fichier)),
      );
    },
  );
});

// Le lecteur de QR des navigateurs sans BarcodeDetector (iPhone, PC Windows)
// est en WebAssembly ; par défaut il le téléchargerait d'un CDN, que le
// réseau de l'hôpital ne joint pas.
describe('lecteur de QR servi par l’application', () => {
  it('zxing_reader.wasm est celui du paquet installé', () => {
    expect(sha256(join(racine, 'public/zxing/zxing_reader.wasm'))).toBe(
      sha256(join(racine, 'node_modules/zxing-wasm/dist/reader/zxing_reader.wasm')),
    );
  });
});
