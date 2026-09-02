import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Storage adapter for the Supabase auth session.
 *
 * On a device the session must live in the hardware-backed keychain (iOS
 * Keychain / Android Keystore), which `expo-secure-store` provides. But
 * SecureStore rejects values larger than 2048 bytes, and a Supabase session —
 * an access token, a refresh token, and the encoded user object — routinely
 * exceeds that.
 *
 * The failure is quiet and confusing: the write is rejected, nothing throws
 * where the developer is looking, and the user appears to be signed out on next
 * launch for no visible reason. Splitting the value across numbered keys is what
 * prevents that, and it is why this file exists rather than passing SecureStore
 * to the Supabase client directly.
 */

/**
 * Characters per chunk.
 *
 * Deliberately conservative: a UTF-8 character occupies at most four bytes, so
 * 500 characters can never exceed 2000 bytes and the platform limit cannot be
 * hit regardless of content. Measuring encoded length per chunk would allow
 * larger pieces, but this bound is provable by inspection and the extra reads
 * cost microseconds.
 */
const CHUNK_SIZE = 500;

/** Key holding how many chunks the value occupies. */
const countKey = (key: string) => `${key}.n`;
const chunkKey = (key: string, index: number) => `${key}.${index}`;

const isWeb = Platform.OS === 'web';

function splitIntoChunks(value: string): string[] {
  const chunks: string[] = [];
  for (let offset = 0; offset < value.length; offset += CHUNK_SIZE) {
    chunks.push(value.slice(offset, offset + CHUNK_SIZE));
  }
  // An empty string is still a value worth round-tripping faithfully.
  return chunks.length > 0 ? chunks : [''];
}

async function readChunkCount(key: string): Promise<number> {
  const raw = await SecureStore.getItemAsync(countKey(key));
  if (raw === null) return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

async function clearChunks(key: string, from: number, to: number): Promise<void> {
  const deletions: Promise<void>[] = [];
  for (let index = from; index < to; index += 1) {
    deletions.push(SecureStore.deleteItemAsync(chunkKey(key, index)));
  }
  await Promise.all(deletions);
}

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    if (isWeb) {
      try {
        return globalThis.localStorage?.getItem(key) ?? null;
      } catch {
        // Private browsing and blocked site data both throw on access.
        return null;
      }
    }

    const count = await readChunkCount(key);
    if (count === 0) return null;

    const parts = await Promise.all(
      Array.from({ length: count }, (_, index) => SecureStore.getItemAsync(chunkKey(key, index))),
    );

    // A missing chunk means the value was written partially — a crash or a
    // process kill mid-write. Half a session is worse than none: it would be
    // handed to the auth client as a valid string and fail obscurely later.
    if (parts.some((part) => part === null)) {
      await this.removeItem(key);
      return null;
    }

    return parts.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    if (isWeb) {
      try {
        globalThis.localStorage?.setItem(key, value);
      } catch {
        // Storage full or blocked; the session simply will not persist.
      }
      return;
    }

    const previousCount = await readChunkCount(key);
    const chunks = splitIntoChunks(value);

    await Promise.all(
      chunks.map((chunk, index) => SecureStore.setItemAsync(chunkKey(key, index), chunk)),
    );
    await SecureStore.setItemAsync(countKey(key), String(chunks.length));

    // A shorter value leaves orphaned chunks behind. They are never read, but
    // they hold fragments of a previous token in the keychain.
    if (previousCount > chunks.length) {
      await clearChunks(key, chunks.length, previousCount);
    }
  },

  async removeItem(key: string): Promise<void> {
    if (isWeb) {
      try {
        globalThis.localStorage?.removeItem(key);
      } catch {
        // Nothing to do; the value was unreachable anyway.
      }
      return;
    }

    const count = await readChunkCount(key);
    await clearChunks(key, 0, count);
    await SecureStore.deleteItemAsync(countKey(key));
  },
};
