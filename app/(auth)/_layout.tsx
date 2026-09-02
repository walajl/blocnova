import { Redirect, Stack } from 'expo-router';

import { useAuth } from '@/features/auth/AuthProvider';

export default function AuthLayout() {
  const { session, initialising } = useAuth();

  // Nothing is drawn until the stored session has been read, otherwise the
  // sign-in screen flashes for an already-authenticated user on every launch.
  if (initialising) return null;
  if (session) return <Redirect href="/" />;

  return <Stack screenOptions={{ headerShown: false }} />;
}
