import { Redirect, Stack } from 'expo-router';

import { useAuth } from '@/features/auth/AuthProvider';
import { etiquetteGardee } from '@/features/sterilisation/services/lecture';

export default function AuthLayout() {
  const { session, initialising } = useAuth();

  // Nothing is drawn until the stored session has been read, otherwise the
  // sign-in screen flashes for an already-authenticated user on every launch.
  if (initialising) return null;
  // Une étiquette ouverte avant la connexion reprend là où elle menait.
  if (session) return <Redirect href={(etiquetteGardee() ? '/b' : '/') as never} />;

  return <Stack screenOptions={{ headerShown: false }} />;
}
