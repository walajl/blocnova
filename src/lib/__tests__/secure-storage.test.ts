/**
 * The mock below enforces SecureStore's real 2048-byte ceiling.
 *
 * That is the entire point of these tests: if the chunking in secure-storage.ts
 * were removed, this mock would reject the write exactly as a device does, and
 * the round-trip test would fail. A permissive mock would let the bug through
 * and the suite would pass while every user was silently signed out on relaunch.
 */
const mockValueLimit = 2048;

const mockStore = new Map<string, string>();

/** UTF-8 byte length, matching how the platform measures the value. */
const mockByteLength = (value: string) => new TextEncoder().encode(value).length;

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    if (mockByteLength(value) > mockValueLimit) {
      throw new Error(
        `Invalid value provided to SecureStore. Values larger than ${mockValueLimit} bytes are not supported.`,
      );
    }
    mockStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockStore.delete(key);
  }),
}));

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

import { secureStorage } from '../secure-storage';

/** Roughly the shape of a real Supabase session: comfortably over the limit. */
function makeSession(bytes: number): string {
  return JSON.stringify({
    access_token: 'a'.repeat(bytes / 2),
    refresh_token: 'r'.repeat(bytes / 4),
    user: { id: '00000000-0000-0000-0000-000000000001', email: 'bn-10001@blocnova.local' },
  });
}

beforeEach(() => {
  mockStore.clear();
  jest.clearAllMocks();
});

describe('secureStorage', () => {
  it('round-trips a session larger than the SecureStore value limit', async () => {
    const session = makeSession(6000);
    expect(mockByteLength(session)).toBeGreaterThan(mockValueLimit);

    await secureStorage.setItem('sb-auth-token', session);

    await expect(secureStorage.getItem('sb-auth-token')).resolves.toBe(session);
  });

  it('never writes an individual chunk over the platform limit', async () => {
    await secureStorage.setItem('sb-auth-token', makeSession(9000));

    for (const value of mockStore.values()) {
      expect(mockByteLength(value)).toBeLessThanOrEqual(mockValueLimit);
    }
  });

  it('returns null for a key that was never written', async () => {
    await expect(secureStorage.getItem('absent')).resolves.toBeNull();
  });

  it('round-trips a short value', async () => {
    await secureStorage.setItem('short', 'hello');
    await expect(secureStorage.getItem('short')).resolves.toBe('hello');
  });

  it('removes every chunk, leaving nothing behind', async () => {
    await secureStorage.setItem('sb-auth-token', makeSession(6000));
    await secureStorage.removeItem('sb-auth-token');

    expect(mockStore.size).toBe(0);
    await expect(secureStorage.getItem('sb-auth-token')).resolves.toBeNull();
  });

  it('discards orphaned chunks when a shorter value replaces a longer one', async () => {
    await secureStorage.setItem('sb-auth-token', makeSession(9000));
    const longCount = mockStore.size;

    await secureStorage.setItem('sb-auth-token', makeSession(1000));

    // Stale chunks are never read back, but they would leave fragments of a
    // previous token sitting in the keychain.
    expect(mockStore.size).toBeLessThan(longCount);
  });

  it('returns null rather than a truncated session when a chunk is missing', async () => {
    await secureStorage.setItem('sb-auth-token', makeSession(6000));

    // Simulates a crash or process kill part-way through a write.
    mockStore.delete('sb-auth-token.1');

    // Half a session is worse than none: it would be handed to the auth client
    // as a valid string and fail obscurely much later.
    await expect(secureStorage.getItem('sb-auth-token')).resolves.toBeNull();
  });
});
