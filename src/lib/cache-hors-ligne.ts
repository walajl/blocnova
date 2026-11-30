import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import type { QueryClient } from '@tanstack/react-query';
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
  type PersistedClient,
  type Persister,
} from '@tanstack/react-query-persist-client';
import { getRandomBytes } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';

import { secureStorage } from './secure-storage';

/**
 * Installed app: what the screens last showed stays on the phone, encrypted, so a
 * Wi-Fi drop in the theatre leaves yesterday's known-good list on screen rather than a
 * blank one (the web keeps memory only: hospital PCs are shared, `.web.ts`).
 *
 * - Encrypted with XChaCha20-Poly1305; the key lives in SecureStore (Android Keystore)
 *   and never in the file. A copied file is unreadable without that phone.
 * - One file per signed-in person (`buster` = user id), deleted at sign-out, and thrown
 *   away when older than a shift (`DUREE`). Another person never sees it.
 * - Reads only. Writes made offline stay paused in memory and are replayed while the app
 *   is open (query-client.ts); they are never stored: a count or a closure replayed after
 *   a restart, on data that changed meanwhile, is what the mutation retry rule forbids.
 */
export const DUREE = 12 * 60 * 60 * 1000;
const NOM = 'blocnova-cache.bin';
const CLE = 'blocnova.cache-key';
const PAUSE = 3000;

const fichier = () => new File(Paths.document, NOM);

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const deHex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => Number.parseInt(x, 16));

async function cle(): Promise<Uint8Array> {
  const h = await secureStorage.getItem(CLE);
  if (h && /^[0-9a-f]{64}$/.test(h)) return deHex(h);
  const k = getRandomBytes(32);
  await secureStorage.setItem(CLE, hex(k));
  return k;
}

// UTF-16 code units, two bytes each: no TextEncoder/TextDecoder needed under Hermes.
export function versOctets(s: string): Uint8Array {
  const u = new Uint16Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new Uint8Array(u.buffer);
}
export function depuisOctets(b: Uint8Array): string {
  const u = new Uint16Array(b.slice().buffer);
  let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return s;
}

export function chiffrer(k: Uint8Array, texte: string): Uint8Array {
  const nonce = getRandomBytes(24);
  const c = xchacha20poly1305(k, nonce).encrypt(versOctets(texte));
  const out = new Uint8Array(24 + c.length);
  out.set(nonce);
  out.set(c, 24);
  return out;
}
export function dechiffrer(k: Uint8Array, b: Uint8Array): string {
  return depuisOctets(xchacha20poly1305(k, b.subarray(0, 24)).decrypt(b.subarray(24)));
}

let minuterie: ReturnType<typeof setTimeout> | null = null;
let enAttente: PersistedClient | null = null;
// Bumped by every erase: a save already under way when someone signs out is dropped.
let generation = 0;

async function ecrire(c: PersistedClient, g: number) {
  const octets = chiffrer(await cle(), JSON.stringify(c));
  if (g !== generation) return;
  const f = fichier();
  if (!f.exists) f.create();
  await f.write(octets);
}

const persister: Persister = {
  // Every cache change asks for a save: one write every few seconds at most.
  persistClient(c) {
    enAttente = c;
    minuterie ??= setTimeout(() => {
      minuterie = null;
      const c2 = enAttente;
      enAttente = null;
      if (c2) void ecrire(c2, generation).catch(() => {});
    }, PAUSE);
  },
  async restoreClient() {
    const f = fichier();
    if (!f.exists) return undefined;
    // A file that does not decrypt (another key, damaged) is treated as absent.
    return JSON.parse(dechiffrer(await cle(), await f.bytes())) as PersistedClient;
  },
  removeClient: () => effacerCache(),
};

export async function effacerCache(): Promise<void> {
  generation += 1;
  if (minuterie) clearTimeout(minuterie);
  minuterie = null;
  enAttente = null;
  try {
    const f = fichier();
    if (f.exists) f.delete();
  } catch {
    // nothing to delete
  }
}

/** Restores this person's last screens, then keeps the copy up to date until `fermer`. */
export function ouvrirCache(queryClient: QueryClient, userId: string): { pret: Promise<void>; fermer: () => void } {
  let fin: (() => void) | null = null;
  let ferme = false;
  const options = {
    queryClient,
    persister,
    buster: userId,
    // Paused writes are not stored (see above).
    dehydrateOptions: { shouldDehydrateMutation: () => false },
  };
  const pret = persistQueryClientRestore({ ...options, maxAge: DUREE })
    .catch(() => effacerCache())
    .then(() => {
      if (!ferme) fin = persistQueryClientSubscribe(options);
    });
  return {
    pret,
    fermer: () => {
      ferme = true;
      fin?.();
    },
  };
}
