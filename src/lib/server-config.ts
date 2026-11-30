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

/**
 * A hospital build carries no key: every hospital server has its own, written at
 * installation into http://<server>/blocnova.json. One web build and one APK then
 * serve every hospital, and staff type only the server's address. The key is the
 * public one (it ships inside every web bundle anyway); RLS is the protection.
 * The cloud demo is built with its key and never reads the file.
 */
export interface Serveur {
  url: string;
  cle: string;
}
const CONFIG_KEY = 'blocnova.server-config';
let cleCourante = ANON_KEY;
/** The key of the server in use, for the few raw fetches outside the client. */
export const cleServeur = () => cleCourante;

/**
 * http://192.168.1.50:8000/x → http://192.168.1.50 : where the hospital server's nginx
 * serves the web app and blocnova.json. A regex, not URL.hostname, which React Native
 * has not always implemented.
 */
export function origineWeb(adresse: string): string {
  // Skips « user:pass@ » and keeps an IPv6 literal whole (http://[fd00::10]:8000).
  const m = /^(https?:)\/\/(?:[^@/?#\s]*@)?(\[[^\]\s]+\]|[^/:?#\s]+)/i.exec(adresse.trim());
  return m ? `${m[1].toLowerCase()}//${m[2]}` : '';
}

async function lireConfig(adresse: string): Promise<Serveur> {
  const origine = origineWeb(adresse);
  if (!origine) throw new Error(`Adresse de serveur invalide : ${adresse}`);
  // Android's HTTP client has no connect timeout: an unreachable server would hold
  // the splash screen for minutes before the remembered key is used.
  const abandon = new AbortController();
  const minuterie = setTimeout(() => abandon.abort(), 5000);
  const r = await fetch(`${origine}/blocnova.json`, { cache: 'no-store', signal: abandon.signal }).finally(() =>
    clearTimeout(minuterie),
  );
  if (!r.ok) throw new Error(`blocnova.json ${r.status}`);
  const j = (await r.json()) as { url?: unknown; anonKey?: unknown };
  if (typeof j.url !== 'string' || !isValidServerUrl(j.url) || typeof j.anonKey !== 'string' || !j.anonKey) {
    throw new Error('blocnova.json illisible');
  }
  return { url: j.url, cle: j.anonKey };
}

async function retenir(s: Serveur): Promise<Serveur> {
  cleCourante = s.cle;
  await AsyncStorage.setItem(STORAGE_KEY, s.url).catch(() => {});
  await AsyncStorage.setItem(CONFIG_KEY, JSON.stringify(s)).catch(() => {});
  return s;
}

export async function getServer(): Promise<Serveur> {
  const url = await getServerUrl();
  if (ANON_KEY) return { url, cle: ANON_KEY };
  const origine = url || (typeof window !== 'undefined' ? window.location?.origin ?? '' : '');
  if (!origine) return { url: '', cle: '' };
  try {
    return await retenir(await lireConfig(origine));
  } catch {
    // Server unreachable right now: the last address and key it gave still work.
    try {
      const s = JSON.parse((await AsyncStorage.getItem(CONFIG_KEY)) ?? '') as Serveur;
      if (isValidServerUrl(s.url) && s.cle) {
        cleCourante = s.cle;
        return s;
      }
    } catch {
      // nothing remembered
    }
    return { url, cle: '' };
  }
}

/** Points the app at another server; a hospital build asks that server for its key. */
export async function changeServer(adresse: string): Promise<Serveur> {
  if (ANON_KEY) {
    await setServerUrl(adresse);
    return { url: adresse, cle: ANON_KEY };
  }
  return retenir(await lireConfig(adresse));
}
