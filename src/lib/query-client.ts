import { QueryClient } from '@tanstack/react-query';

/**
 * Server-state cache tuned for an operating theatre.
 *
 * Hospital WiFi drops inside insulated surgical blocks, so the defaults here
 * assume intermittent connectivity is normal rather than exceptional.
 * Clinical data stays in memory only. Persisting this cache to AsyncStorage or
 * web localStorage would leave patient identities and allergies on a lost or
 * shared device after the staff member signs out.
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
        // Keep a short in-memory window for a brief WiFi interruption, but do
        // not retain clinical records for an entire shift after a screen closes.
        gcTime: 5 * 60 * 1000,
        // Une lecture peut être rejouée sans conséquence, y compris quand la
        // passerelle a répondu 502/503/504 : relire ne change rien à l'état.
        // C'est l'inverse d'une écriture, voir le commentaire des mutations.
        retry: (failureCount, error) => {
          const status =
            error && typeof error === 'object' && 'status' in error
              ? (error as { status?: number }).status
              : undefined;
          const passerelle = status === 502 || status === 503 || status === 504;
          return failureCount < (passerelle ? 3 : 2);
        },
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
          // Une réponse 502/503/504 a été délibérément écartée d'ici. Elle vient
          // d'une passerelle, pas de la base : elle ne prouve pas que la requête
          // n'est jamais arrivée. Un 504 signifie même le plus souvent l'inverse
          // — la requête a été transmise et exécutée, seule la réponse s'est
          // perdue. Rejouer une clôture dans ce cas, c'est exactement l'incident
          // décrit plus haut : une intervention close plus tard, sur des données
          // qui avaient changé entre-temps. Les lectures, elles, réessaient bien
          // sur ces codes.
          return neverArrived && failureCount < 3;
        },
      },
    },
  });
}
