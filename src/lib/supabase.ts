import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import type { Database } from '@/types/database';

import { secureStorage } from './secure-storage';

/**
 * Typed against the schema: every table, column and function call is checked.
 *
 * `src/types/database.ts` is generated from the live database
 * (`npx supabase gen types typescript --project-id <ref> --schema public`),
 * never written by hand: its whole value is being derived from the migrations
 * rather than restated alongside them. Regenerate it after each migration.
 */
export type BlocNovaClient = SupabaseClient<Database>;

/**
 * Build a client for a given hospital server.
 *
 * Exported as a factory rather than a module-level singleton because the server
 * address is configurable at runtime: creating the client at import time would
 * bake in whatever address happened to be known before storage was read.
 */
export function createBlocNovaClient(url: string, anonKey: string): BlocNovaClient {
  return createClient<Database>(url, anonKey, {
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
