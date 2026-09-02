import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Where the hospital server lives.
 *
 * The APK is not hardcoded to an IP address. A hospital machine gets replaced,
 * re-addressed, or moved between subnets, and rebuilding and redistributing the
 * app to every handset for that is not a realistic maintenance story. The build
 * supplies a default; staff can override it in settings.
 */

const STORAGE_KEY = 'blocnova.server-url';

const DEFAULT_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** Rejects addresses that would fail later in a confusing way. */
export function isValidServerUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function getServerUrl(): Promise<string> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (stored && isValidServerUrl(stored)) return stored;
  } catch {
    // Unreadable storage should fall back to the build default rather than
    // leaving staff with no way to reach the server at all.
  }
  return DEFAULT_URL;
}

export async function setServerUrl(value: string): Promise<void> {
  if (!isValidServerUrl(value)) {
    throw new Error(`Adresse de serveur invalide : ${value}`);
  }
  await AsyncStorage.setItem(STORAGE_KEY, value);
}

export async function clearServerUrl(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
