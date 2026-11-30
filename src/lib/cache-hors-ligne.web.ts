import type { QueryClient } from '@tanstack/react-query';

/** The browser keeps clinical data in memory only: hospital PCs are shared (see the native file). */
export async function effacerCache(): Promise<void> {}

export function ouvrirCache(_queryClient: QueryClient, _userId: string): { pret: Promise<void>; fermer: () => void } {
  return { pret: Promise.resolve(), fermer: () => {} };
}
