/**
 * Client HTTP de l'API Spring Boot.
 *
 * BlocNova sait parler à deux back-ends, et ce n'est pas une hésitation :
 *
 * - **Supabase** — PostgREST génère l'API depuis le schéma. C'est ce que sert
 *   la démonstration publique et l'APK déjà distribué, parce que c'est joignable
 *   en HTTPS depuis n'importe où.
 * - **Spring Boot** — la couche service écrite à la main, celle qu'on peut
 *   ouvrir et expliquer. Elle tourne sur la machine de l'hôpital.
 *
 * Les deux attaquent la même base PostgreSQL, avec les mêmes politiques RLS et
 * les mêmes fonctions de sécurité. Basculer de l'un à l'autre ne change ni une
 * règle métier ni une garantie : c'est précisément ce que le mémoire démontre en
 * les faisant coexister.
 */
import { getBackend, getSpringUrl } from './backend';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let token: string | null = null;

/** Mémorise le jeton pour les appels suivants. */
export function setApiToken(next: string | null): void {
  token = next;
}

export function getApiToken(): string | null {
  return token;
}

async function request<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const base = getSpringUrl();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let payload: any = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    // Si la réponse n'est pas du JSON (page 502 Nginx, erreur proxy), on 
    // lève une ApiError plutôt qu'une SyntaxError non gérée (BUG-02).
    if (!response.ok) {
      throw new ApiError(
        text.slice(0, 200) || `Erreur réseau ou serveur ${response.status}`,
        response.status,
      );
    }
  }
  if (!response.ok) {
    // Le service traduit les refus de PostgreSQL en messages lisibles — l'écart
    // de comptage nomme le consommable et les deux nombres. Ce texte est ce que
    // le panseur doit lire ; le remplacer par « une erreur est survenue »
    // effacerait l'information la plus utile de tout le circuit.
    throw new ApiError(payload?.message ?? `Erreur ${response.status}`, response.status);
  }

  return payload as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
};

/** True quand l'application doit passer par le service Spring. */
export function usingSpring(): boolean {
  return getBackend() === 'spring';
}
