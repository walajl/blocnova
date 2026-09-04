/**
 * Quel back-end l'application interroge.
 *
 * Le choix se fait à la compilation, par variable d'environnement, et non à
 * l'exécution : les deux chemins ne diffèrent pas par ce qu'ils autorisent — la
 * base applique les mêmes politiques dans les deux cas — mais par où ils sont
 * joignables. La démonstration publique et l'APK distribué visent Supabase parce
 * qu'il répond en HTTPS depuis n'importe où ; le service Spring tourne sur le
 * réseau de l'hôpital.
 *
 *   EXPO_PUBLIC_API_BACKEND=spring
 *   EXPO_PUBLIC_SPRING_URL=http://192.168.1.20:9099
 *
 * Sans ces variables, Supabase reste le défaut : c'est ce qui est déployé, et un
 * défaut qui casse la démonstration serait un mauvais défaut.
 */
export type Backend = 'supabase' | 'spring';

const DEFAULT_SPRING_URL = 'http://localhost:9099';

export function getBackend(): Backend {
  return process.env.EXPO_PUBLIC_API_BACKEND === 'spring' ? 'spring' : 'supabase';
}

export function getSpringUrl(): string {
  const configured = process.env.EXPO_PUBLIC_SPRING_URL;
  const url = configured && configured.length > 0 ? configured : DEFAULT_SPRING_URL;
  // Une barre finale doublerait le séparateur dans chaque chemin construit.
  return url.endsWith('/') ? url.slice(0, -1) : url;
}

/** Libellé court pour l'écran de réglages, afin qu'on sache toujours où l'on parle. */
export function describeBackend(): string {
  return getBackend() === 'spring' ? `Spring Boot · ${getSpringUrl()}` : 'Supabase';
}
