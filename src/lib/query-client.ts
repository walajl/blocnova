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
        //
        // Note this is separate from retry below: when the device is offline the
        // mutation is *paused*, not failed, so restricting retries does not
        // affect the offline queue.
        networkMode: 'offlineFirst',

        // Retry only when the request never reached the server.
        //
        // This was `retry: 3`, which treated a refusal as a glitch. Closure
        // refused for a count mismatch is a decision the database made after
        // reading the data, and repeating the question does not change the
        // answer. Two things went wrong because of it.
        //
        // The refusal became invisible: four attempts with exponential backoff
        // meant the panseur pressed "Clôturer l'intervention", saw nothing at
        // all for roughly fifteen seconds, and had every reason to press again.
        //
        // Worse, a retry could succeed against data that had changed since the
        // press. Observed: closure was refused on a mismatch, the count was then
        // corrected, and a queued retry closed the case on its own — a closure
        // nobody authorised at the moment it happened, on a screen still showing
        // the old numbers.
        //
        // If the server answered, that answer is final. Only a request that
        // never arrived is worth repeating.
        retry: (failureCount, error) => {
          const message = error instanceof Error ? error.message : String(error ?? '');
          const neverArrived =
            /network request failed|failed to fetch|load failed|networkerror|timeout|aborted/i.test(
              message,
            );
          const isProxyError = 
            error && typeof error === 'object' && 'status' in error && 
            [502, 503, 504].includes((error as any).status);
          
          return (neverArrived || !!isProxyError) && failureCount < 3;
        },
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
