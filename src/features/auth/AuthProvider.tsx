import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { ANON_KEY, getServerUrl, setServerUrl as persistServerUrl } from '@/lib/server-config';
import { createBlocNovaClient, type BlocNovaClient } from '@/lib/supabase';
import { matriculeToEmail, type AppRole, type Profile } from '@/types/domain';

export interface AuthValue {
  /** Null only while the stored server address is still being read. */
  client: BlocNovaClient | null;
  session: Session | null;
  profile: Profile | null;
  /** Convenience accessor; the authoritative check always happens in Postgres. */
  role: AppRole | null;
  /** True until the session and profile have both been resolved once. */
  initialising: boolean;
  serverUrl: string;
  signIn: (matricule: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  changeServerUrl: (url: string) => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [client, setClient] = useState<BlocNovaClient | null>(null);
  const [serverUrl, setServerUrlState] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [initialising, setInitialising] = useState(true);

  // Guards against a late async result overwriting newer state after the
  // server address changes or the component unmounts.
  const generation = useRef(0);

  // The client cannot be built at module load: the server address lives in
  // storage, so building it eagerly would bake in whatever default was
  // compiled rather than where this hospital's server actually is.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const url = await getServerUrl();
      if (cancelled) return;
      setServerUrlState(url);
      setClient(url ? createBlocNovaClient(url, ANON_KEY) : null);
      if (!url) setInitialising(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Track the session for the current client.
  useEffect(() => {
    if (!client) return;
    const current = ++generation.current;

    void client.auth.getSession().then(({ data }) => {
      if (generation.current !== current) return;
      setSession(data.session);
      if (!data.session) setInitialising(false);
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, next) => {
      if (generation.current !== current) return;
      setSession(next);
      if (!next) {
        setProfile(null);
        setInitialising(false);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, [client]);

  // Load the staff profile behind the session.
  useEffect(() => {
    if (!client || !session) return;
    const current = generation.current;
    let cancelled = false;

    void (async () => {
      const { data, error } = await client
        .from('profiles')
        .select('id, matricule, nom, prenom, role, service_id, actif')
        .eq('id', session.user.id)
        .single();

      if (cancelled || generation.current !== current) return;
      setProfile(error ? null : (data as Profile));
      setInitialising(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [client, session]);

  const signIn = useCallback(
    async (matricule: string, password: string) => {
      if (!client) {
        throw new Error("Adresse du serveur non configurée.");
      }
      const { error } = await client.auth.signInWithPassword({
        email: matriculeToEmail(matricule),
        password,
      });
      // Deliberately not distinguishing "unknown matricule" from "wrong code":
      // the difference would let anyone confirm which staff numbers exist.
      if (error) {
        throw new Error('AUTH_INVALID_CREDENTIALS');
      }
    },
    [client],
  );

  const signOut = useCallback(async () => {
    if (!client) return;
    await client.auth.signOut();
    setSession(null);
    setProfile(null);
  }, [client]);

  const changeServerUrl = useCallback(async (url: string) => {
    await persistServerUrl(url);
    // Invalidate in-flight work from the previous server before swapping, so a
    // slow response from the old address cannot land as if it were the new one.
    generation.current += 1;
    setSession(null);
    setProfile(null);
    setInitialising(true);
    setServerUrlState(url);
    setClient(createBlocNovaClient(url, ANON_KEY));
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      client,
      session,
      profile,
      role: profile?.role ?? null,
      initialising,
      serverUrl,
      signIn,
      signOut,
      changeServerUrl,
    }),
    [client, session, profile, initialising, serverUrl, signIn, signOut, changeServerUrl],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return value;
}

/** The signed-in staff member, or null. */
export function useProfile(): Profile | null {
  return useAuth().profile;
}

/**
 * The caller's role, for choosing what to render.
 *
 * Never treat this as a security boundary. Row level security decides what data
 * exists for this user; this only decides what is worth drawing.
 */
export function useRole(): AppRole | null {
  return useAuth().role;
}
