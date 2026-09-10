/**
 * La clé d'idempotence du compteur per-opératoire.
 *
 * Le repli précédent rendait `1757443200000-a3f9c2b1`, que la colonne `uuid`
 * refusait : chaque appui échouait, le total remontait puis redescendait, et
 * rien ne l'expliquait. Ces tests portent donc sur la seule chose qui compte —
 * que la valeur soit un UUID valide, y compris quand aucun générateur
 * cryptographique n'est disponible.
 */
import { uuidV4 } from '../uuid';

// Le motif que PostgreSQL accepte pour le type uuid, version 4 et variante RFC.
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uuidV4', () => {
  it('rend un UUID v4 que la colonne uuid accepte', () => {
    expect(uuidV4()).toMatch(UUID_V4);
  });

  it('reste valide sans crypto — le cas HTTP clair du réseau hospitalier', () => {
    const sauvegarde = globalThis.crypto;
    // @ts-expect-error — on simule un contexte non sécurisé.
    delete globalThis.crypto;
    try {
      for (let i = 0; i < 50; i += 1) {
        expect(uuidV4()).toMatch(UUID_V4);
      }
    } finally {
      if (sauvegarde !== undefined) {
        Object.defineProperty(globalThis, 'crypto', { value: sauvegarde, configurable: true });
      }
    }
  });

  it("reste valide quand crypto existe sans randomUUID", () => {
    const sauvegarde = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', {
      value: { getRandomValues: (a: Uint8Array) => a.fill(7) },
      configurable: true,
    });
    try {
      expect(uuidV4()).toMatch(UUID_V4);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: sauvegarde, configurable: true });
    }
  });

  it('ne rend pas deux fois la même clé', () => {
    const vues = new Set<string>();
    for (let i = 0; i < 500; i += 1) vues.add(uuidV4());
    expect(vues.size).toBe(500);
  });
});
