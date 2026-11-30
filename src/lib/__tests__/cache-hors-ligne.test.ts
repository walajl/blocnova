// The installed app's encrypted copy of the last screens (cache-hors-ligne.ts).
import { QueryClient } from '@tanstack/react-query';

const mockDisque = new Map<string, Uint8Array>();
jest.mock('expo-file-system', () => ({
  Paths: { document: 'doc' },
  File: class {
    nom: string;
    constructor(_d: string, nom: string) {
      this.nom = nom;
    }
    get exists() {
      return mockDisque.has(this.nom);
    }
    create() {
      mockDisque.set(this.nom, new Uint8Array());
    }
    async write(b: Uint8Array) {
      mockDisque.set(this.nom, b.slice());
    }
    async bytes() {
      return mockDisque.get(this.nom) as Uint8Array;
    }
    delete() {
      mockDisque.delete(this.nom);
    }
  },
}));
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
const mockCoffre = new Map<string, string>();
jest.mock('../secure-storage', () => ({
  secureStorage: {
    getItem: async (k: string) => mockCoffre.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockCoffre.set(k, v),
  },
}));

import { chiffrer, dechiffrer, effacerCache, ouvrirCache } from '../cache-hors-ligne';

const k1 = new Uint8Array(32).fill(1);
const k2 = new Uint8Array(32).fill(2);

describe('cache hors ligne', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('chiffre et relit, y compris l’arabe et un long texte ; refuse une autre clé', () => {
    const texte = JSON.stringify({ nom: 'Ben Ali', ar: 'بن علي', e: '😀', long: 'x'.repeat(100_000) });
    const b = chiffrer(k1, texte);
    expect(Buffer.from(b).includes(Buffer.from('Ben Ali'))).toBe(false);
    expect(dechiffrer(k1, b)).toBe(texte);
    expect(() => dechiffrer(k2, b)).toThrow();
  });

  it('rend les écrans de la même personne, jamais ceux d’une autre, et efface à la déconnexion', async () => {
    const a = new QueryClient();
    a.setQueryData(['interventions'], [{ id: 1, patient: 'Patient A' }]);
    const c = ouvrirCache(a, 'personne-a');
    await c.pret;
    a.setQueryData(['salles'], ['Salle 01']); // a change: saved a few seconds later
    await jest.advanceTimersByTimeAsync(4000);
    c.fermer();
    const disque = [...mockDisque.values()][0];
    expect(disque.length).toBeGreaterThan(24);
    expect(Buffer.from(disque).includes(Buffer.from('Patient A'))).toBe(false);

    const memePersonne = new QueryClient();
    await ouvrirCache(memePersonne, 'personne-a').pret;
    expect(memePersonne.getQueryData(['interventions'])).toEqual([{ id: 1, patient: 'Patient A' }]);

    const autre = new QueryClient();
    await ouvrirCache(autre, 'personne-b').pret;
    expect(autre.getQueryData(['interventions'])).toBeUndefined();

    await effacerCache();
    expect(mockDisque.size).toBe(0);
  });
});
