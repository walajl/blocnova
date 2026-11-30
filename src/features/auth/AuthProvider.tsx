import { isAuthApiError, type Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import * as Network from 'expo-network';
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

import { api, setApiToken, usingSpring } from '@/lib/api';
import { lireEcheanceJwt } from '@/lib/jwt';
import { effacerCache, ouvrirCache } from '@/lib/cache-hors-ligne';
import { secureStorage } from '@/lib/secure-storage';
import { changeServer, getServer } from '@/lib/server-config';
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

/** Session Spring: SecureStore on device, memory-only for the browser tab. */
const SPRING_SESSION_KEY = 'blocnova.spring.session';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [client, setClient] = useState<BlocNovaClient | null>(null);
  const [serverUrl, setServerUrlState] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [initialising, setInitialising] = useState(true);

  // Guards against a late async result overwriting newer state after the
  // server address changes or the component unmounts.
  const generation = useRef(0);

  const clearSensitiveCache = useCallback(() => {
    queryClient.clear();
    // After the clear: the encrypted copy on the phone goes too (cache-hors-ligne).
    void effacerCache();
  }, [queryClient]);

  // The installed app keeps this person's last screens, encrypted, for a Wi-Fi drop.
  const cache = useRef<ReturnType<typeof ouvrirCache> | null>(null);
  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId) return;
    const c = ouvrirCache(queryClient, userId);
    cache.current = c;
    return () => {
      c.fermer();
      if (cache.current === c) cache.current = null;
    };
  }, [userId, queryClient]);

  // Restaure une session Spring au démarrage.
  //
  // Le chemin Supabase persiste sa session tout seul ; le chemin Spring doit le
  // faire explicitement. Sans cela le jeton ne vit que dans l'état React, et le
  // moindre rechargement de page — ou un simple changement d'écran qui remonte
  // l'arbre — renvoie le personnel sur l'écran de connexion en pleine
  // intervention.
  useEffect(() => {
    if (!usingSpring()) return;
    let cancelled = false;
    void (async () => {
      try {
        const raw = await secureStorage.getItem(SPRING_SESSION_KEY);
        if (cancelled || !raw) {
          if (!cancelled) setInitialising(false);
          return;
        }
        const stored = JSON.parse(raw) as { token: string; profile: Profile };
        
        // Un jeton déjà expiré ne vaut pas la peine d'être restauré : il
        // produisait des 401 dispersés sur tous les écrans plutôt qu'une
        // déconnexion franche.
        //
        // Deux précautions, parce que la première version faisait pire que le
        // mal. Elle appelait `atob`, qui n'existe pas dans Hermes — aucune
        // occurrence dans React Native, et c'était le seul appel du dépôt — donc
        // sur l'APK la lecture levait une ReferenceError, le `catch` l'assimilait
        // à un jeton expiré et effaçait la session : l'utilisateur était
        // déconnecté à chaque ouverture. Le décodage est donc fait ici, sans
        // dépendre d'un global.
        //
        // Et surtout : ne pas savoir lire un jeton n'est pas la preuve qu'il est
        // expiré. On n'efface que si l'échéance est lue ET dépassée ; sinon on
        // garde la session et on laisse le serveur trancher, ce qu'il fait déjà.
        const echeance = lireEcheanceJwt(stored.token);
        if (echeance !== null && echeance < Date.now() + 5 * 60 * 1000) {
          await secureStorage.removeItem(SPRING_SESSION_KEY);
          if (!cancelled) setInitialising(false);
          return;
        }

        setApiToken(stored.token);
        setProfile(stored.profile);
        setSession({ access_token: stored.token } as unknown as Session);
      } catch {
        // Un jeton illisible vaut pas de jeton : on retombe sur la connexion.
      } finally {
        if (!cancelled) setInitialising(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // The client cannot be built at module load: the server address lives in
  // storage, so building it eagerly would bake in whatever default was
  // compiled rather than where this hospital's server actually is.
  useEffect(() => {
    let cancelled = false;
    let relance: ReturnType<typeof setTimeout> | undefined;
    const essayer = async () => {
      // The phone's address on the Wi-Fi lets a first launch find the server alone.
      const { url, cle } = await getServer(() => Network.getIpAddressAsync());
      if (cancelled) return;
      setServerUrlState(url);
      setClient(url && cle ? createBlocNovaClient(url, cle) : null);
      if (!url || !cle) setInitialising(false);
      // Hospital build, server not reached yet and no key remembered: ask again
      // rather than leave a sign-in form with no client behind it.
      if (url && !cle) relance = setTimeout(() => void essayer(), 10_000);
    };
    void essayer();
    return () => {
      cancelled = true;
      clearTimeout(relance);
    };
  }, []);

  // Track the session for the current client.
  useEffect(() => {
    // Sur le chemin Spring, la session vient du service et non de GoTrue.
    // Laisser tourner cet effet ferait remonter getSession() avec null et
    // effacerait la session tout juste restaurée, une fraction de seconde après
    // la connexion — l'utilisateur se retrouve déconnecté sans rien avoir fait.
    if (usingSpring()) return;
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
        clearSensitiveCache();
        setInitialising(false);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, [client, clearSensitiveCache]);

  // Load the staff profile behind the session.
  useEffect(() => {
    // Le profil arrive avec la réponse de connexion côté Spring ; le relire ici
    // interrogerait Supabase avec un identifiant de session qui n'existe pas.
    if (usingSpring()) return;
    if (!client || !session) return;
    const current = generation.current;
    let cancelled = false;

    void (async () => {
      const { data, error } = await client
        .from('profiles')
        .select('id, matricule, nom, prenom, role, service_id, actif')
        .eq('id', session.user.id)
        .maybeSingle();

      if (cancelled || generation.current !== current) return;

      // Une session valide sans profil lisible signifie un compte désactivé :
      // auth_role() ne résout plus le rôle, donc les politiques refusent tout,
      // y compris la lecture du profil lui-même. GoTrue ignore `actif` et
      // délivre pourtant un jeton.
      //
      // Sans ce traitement l'écran d'accueil rend `null` indéfiniment — un
      // agent écarté du service se retrouve devant une application vide, sans
      // rien pour lui dire pourquoi. On le renvoie à la connexion.
      if (!error && !data) {
        await client.auth.signOut();
        clearSensitiveCache();
        setSession(null);
        setProfile(null);
        setInitialising(false);
        return;
      }

      if (!error) {
        setProfile(data as Profile);
        // Kept with the screens, so an app opened without Wi-Fi still knows who and which menu.
        queryClient.setQueryData(['profil', session.user.id], data);
      } else {
        await cache.current?.pret;
        const connu = queryClient.getQueryData<Profile>(['profil', session.user.id]);
        if (connu && !cancelled && generation.current === current) setProfile(connu);
      }
      setInitialising(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [client, session, clearSensitiveCache, queryClient]);

  const signIn = useCallback(
    async (matricule: string, password: string) => {
      // Chemin Spring : le service émet son propre jeton, avec les mêmes
      // revendications que GoTrue plaçait dans les siens (sub, user_role), de
      // sorte que les politiques RLS s'appliquent identiquement des deux côtés.
      if (usingSpring()) {
        try {
          const result = await api.post<{ access_token: string; profile: Profile }>(
            '/api/auth/login', { matricule: matricule.trim(), code: password },
          );
          setApiToken(result.access_token);
          setProfile(result.profile);
          setSession({ access_token: result.access_token } as unknown as Session);
          await secureStorage.setItem(
            SPRING_SESSION_KEY,
            JSON.stringify({ token: result.access_token, profile: result.profile }),
          );
          setInitialising(false);
          return;
        } catch (e: any) {
          if (e?.name === 'ApiError' && e?.status === 401) {
            throw new Error('AUTH_INVALID_CREDENTIALS');
          }
          // Si le serveur est tombé, injoignable, ou que la réponse est un 502,
          // on lève une erreur réseau plutôt que d'accuser les identifiants. (BUG-03)
          throw new Error('AUTH_NETWORK_ERROR');
        }
      }

      if (!client) {
        throw new Error("Adresse du serveur non configurée.");
      }
      const { error } = await client.auth.signInWithPassword({
        email: matriculeToEmail(matricule),
        password,
      });
      // Deliberately not distinguishing "unknown matricule" from "wrong code":
      // the difference would let anyone confirm which staff numbers exist.
      //
      // But a refusal of the credentials and a server that cannot be reached
      // are told apart. Both used to read "identifiant ou code incorrect", so a
      // nurse on weak wifi retyped a correct password against a server the
      // phone could not reach. Only the auth API's own refusal is a credentials
      // error; a failed fetch, a timeout or a 5xx is the network's.
      if (error) {
        const refus = isAuthApiError(error) && [400, 401, 422].includes(error.status ?? 0);
        throw new Error(refus ? 'AUTH_INVALID_CREDENTIALS' : 'AUTH_NETWORK_ERROR');
      }
    },
    [client],
  );

  const signOut = useCallback(async () => {
    if (usingSpring()) {
      setApiToken(null);
      setSession(null);
      setProfile(null);
      clearSensitiveCache();
      await secureStorage.removeItem(SPRING_SESSION_KEY);
      return;
    }
    if (!client) return;
    await client.auth.signOut();
    setSession(null);
    setProfile(null);
    clearSensitiveCache();
  }, [client, clearSensitiveCache]);

  const changeServerUrl = useCallback(async (url: string) => {
    // Asked first: an address that does not answer leaves the current server in place.
    const s = await changeServer(url);
    await client?.auth.signOut({ scope: 'local' }).catch(() => {});
    // Invalidate in-flight work from the previous server before swapping, so a
    // slow response from the old address cannot land as if it were the new one.
    generation.current += 1;
    setSession(null);
    setProfile(null);
    clearSensitiveCache();
    setInitialising(true);
    setServerUrlState(s.url);
    setClient(createBlocNovaClient(s.url, s.cle));
  }, [client, clearSensitiveCache]);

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
