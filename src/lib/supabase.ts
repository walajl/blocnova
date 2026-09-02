import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { secureStorage } from './secure-storage';

/**
 * Untyped until the schema types are generated.
 *
 * `npx supabase gen types typescript --local > src/types/database.ts` produces
 * them from the live database; this alias then becomes
 * `SupabaseClient<Database>` and every query gains column-level type checking.
 * Hand-writing that file would defeat the point, since its whole value is being
 * derived from the migrations rather than restated alongside them.
 */
export type BlocNovaClient = SupabaseClient;

/**
 * Build a client for a given hospital server.
 *
 * Exported as a factory rather than a module-level singleton because the server
 * address is configurable at runtime: creating the client at import time would
 * bake in whatever address happened to be known before storage was read.
 */
export function createBlocNovaClient(url: string, anonKey: string): BlocNovaClient {
  return createClient(url, anonKey, {
    auth: {
      // Sessions live in the hardware-backed keychain on device, chunked to stay
      // under SecureStore's 2048-byte value limit. See secure-storage.ts.
      storage: secureStorage,
      autoRefreshToken: true,
      persistSession: true,
      // Only meaningful for OAuth redirects, which a LAN deployment does not use.
      detectSessionInUrl: false,
    },
    realtime: {
      // Alerts must surface quickly, but hospital WiFi is congested; ten events
      // per second is ample for a single theatre and keeps reconnects cheap.
      params: { eventsPerSecond: 10 },
    },
    global: {
      headers: { 'x-blocnova-platform': Platform.OS },
    },
  });
}
