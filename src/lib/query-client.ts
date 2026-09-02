import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Server-state cache tuned for an operating theatre.
 *
 * Hospital WiFi drops inside insulated surgical blocks, so the defaults here
 * assume intermittent connectivity is normal rather than exceptional.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // 'offlineFirst' serves cached data immediately and attempts the network
        // anyway. The default 'online' mode would leave queries permanently
        // pending when the device believes it is offline, which in a theatre
        // means a blank patient list rather than yesterday's known-good one.
        networkMode: 'offlineFirst',
        // Clinical data changes constantly; a short stale window keeps the
        // supervision grid honest while still absorbing burst re-renders.
        staleTime: 30_000,
        // Survives a full shift plus handover, so a phone that has been in a
        // pocket overnight still opens with usable content.
        gcTime: 24 * 60 * 60 * 1000,
        retry: 2,
        refetchOnReconnect: true,
      },
      mutations: {
        // Writes made offline are held and replayed on reconnect rather than
        // failing at the point of care. Idempotency keys on the append-only
        // consumption log are what make that replay safe.
        networkMode: 'offlineFirst',
        retry: 3,
      },
    },
  });
}

/**
 * Persists the cache across app restarts.
 *
 * Without this the offline story only survives backgrounding, not a restart —
 * and a phone that runs out of battery mid-case is exactly when the cached
 * patient list matters most.
 */
export const queryPersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'blocnova.query-cache',
  throttleTime: 2_000,
});
