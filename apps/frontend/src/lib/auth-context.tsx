'use client';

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
import { api, refreshAccessToken, sessionApi } from './api.ts';
import { hydrateClientCache, revalidateClientCache } from './client-cache.ts';
import {
  clearStoredAuth,
  getStoredAuth,
  loadStoredAuthSession,
  saveStoredAuth,
  type StoredAuth,
  type User,
} from './auth-session.ts';

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (username: string, password: string) => Promise<void>;
  register: (name: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const AUTH_CHANGED_EVENT = 'auth-changed';
const PROFILE_REFRESH_THROTTLE_MS = 1_500;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<StoredAuth>(() => {
    if (typeof window === 'undefined' || process.env.NEXT_PUBLIC_DESKTOP !== 'true') {
      return { user: null, token: null };
    }
    const stored = getStoredAuth();
    if (stored.token && stored.user) {
      hydrateClientCache(stored.user.id);
      return stored;
    }
    return { user: null, token: null };
  });
  const [loading, setLoading] = useState(() => {
    if (typeof window === 'undefined' || process.env.NEXT_PUBLIC_DESKTOP !== 'true') {
      return true;
    }
    return !(auth.token && auth.user);
  });
  const generationRef = useRef(0);
  const loggedOutRef = useRef(false);
  const lastProfileRefreshRef = useRef(0);
  const currentUserRef = useRef(auth.user);

  useEffect(() => {
    currentUserRef.current = auth.user;
  }, [auth.user]);

  useEffect(() => {
    let active = true;
    const refreshGenerations = new WeakMap<object, number>();
    const requestInterceptor = sessionApi.interceptors.request.use((config) => {
      if (config.url === '/refresh') {
        if (loggedOutRef.current) throw new Error('Session ended');
        refreshGenerations.set(config, generationRef.current);
      }
      return config;
    });
    // Reject stale refresh responses before api.ts can persist their tokens.
    const responseInterceptor = sessionApi.interceptors.response.use((response) => {
      const generation = refreshGenerations.get(response.config);
      if (generation !== undefined && generation !== generationRef.current) {
        throw new Error('Session changed');
      }
      return response;
    });

    async function refreshProfile(isCurrent: () => boolean) {
      const previousUser = currentUserRef.current ?? getStoredAuth().user;
      const previousAccess = JSON.stringify({
        role: previousUser?.role,
        permissions: previousUser?.permissions,
      });
      const nextAuth = await loadStoredAuthSession(async () => {
        const { data } = await api.get('/auth/profile', { silentBackground: true });
        return data.data as User;
      }, isCurrent);
      if (!isCurrent()) return;
      if (nextAuth.user?.id) hydrateClientCache(nextAuth.user.id);
      if (nextAuth.token && nextAuth.user) saveStoredAuth(nextAuth);
      setAuth(nextAuth);
      if (previousUser && nextAuth.user && previousAccess !== JSON.stringify({
        role: nextAuth.user.role,
        permissions: nextAuth.user.permissions,
      })) {
        revalidateClientCache();
      }
    }

    async function syncAuth(event?: Event) {
      const generation = ++generationRef.current;
      const isCurrent = () => active && generation === generationRef.current;
      const stored = getStoredAuth();
      if (event?.type === 'storage' && !stored.token) {
        loggedOutRef.current = true;
        clearStoredAuth();
        setAuth({ user: null, token: null });
        setLoading(false);
        return;
      }
      if (!stored.token && loggedOutRef.current) return;
      if (!stored.token) {
        setLoading(true);
        try {
          const refreshed = await refreshAccessToken();
          if (isCurrent()) {
            if (refreshed.user?.id) hydrateClientCache(refreshed.user.id);
            setAuth(refreshed);
          }
        } catch {
          if (isCurrent()) setAuth({ user: null, token: null });
        } finally {
          if (isCurrent()) setLoading(false);
        }
        return;
      }

      if (event?.type === AUTH_CHANGED_EVENT && (currentUserRef.current || stored.user)) {
        // Keep the authenticated shell mounted while permissions refresh in place.
        lastProfileRefreshRef.current = Date.now();
        await refreshProfile(isCurrent);
        if (isCurrent()) setLoading(false);
        return;
      }

      // Hydrate immediately from persisted session so the shell and active page
      // can render and fetch data in parallel while we validate the profile in the background.
      if (stored.user) {
        hydrateClientCache(stored.user.id);
        setAuth(stored);
        setLoading(false);
      } else {
        setLoading(true);
      }

      await refreshProfile(isCurrent);
      if (!isCurrent()) return;
      lastProfileRefreshRef.current = Date.now();
      setLoading(false);
    }

    async function refreshProfileOnFocus() {
      if (loggedOutRef.current) return;
      const stored = getStoredAuth();
      if (!stored.token) return;
      const now = Date.now();
      if (now - lastProfileRefreshRef.current < PROFILE_REFRESH_THROTTLE_MS) return;
      lastProfileRefreshRef.current = now;
      const generation = generationRef.current;
      const isCurrent = () => active && generation === generationRef.current && !loggedOutRef.current;
      await refreshProfile(isCurrent);
    }

    function syncStoredAuth(event: StorageEvent) {
      if (event.key === 'auth' || event.key === null) void syncAuth(event);
    }

    function handleWindowFocus() {
      void refreshProfileOnFocus();
    }

    void syncAuth();
    window.addEventListener('storage', syncStoredAuth);
    window.addEventListener(AUTH_CHANGED_EVENT, syncAuth);
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      active = false;
      sessionApi.interceptors.request.eject(requestInterceptor);
      sessionApi.interceptors.response.eject(responseInterceptor);
      window.removeEventListener('storage', syncStoredAuth);
      window.removeEventListener(AUTH_CHANGED_EVENT, syncAuth);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, []);

  const persistAuth = useCallback((nextAuth: StoredAuth) => {
    generationRef.current += 1;
    loggedOutRef.current = false;
    saveStoredAuth(nextAuth);
    if (nextAuth.user?.id) hydrateClientCache(nextAuth.user.id);
    setAuth(nextAuth);
    setLoading(false);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const generation = ++generationRef.current;
    const { data } = await sessionApi.post(
      '/login',
      { username, password },
      { timeout: process.env.NEXT_PUBLIC_DESKTOP === 'true' ? 90_000 : 20_000 },
    );
    if (generation !== generationRef.current) return;
    const { user, accessToken } = data.data;
    persistAuth({ user, token: accessToken });
  }, [persistAuth]);

  const register = useCallback(async (name: string, username: string, password: string) => {
    const generation = ++generationRef.current;
    const { data } = await api.post('/auth/register', { name, username, password });
    if (generation !== generationRef.current) return;
    const { user, accessToken } = data.data;
    persistAuth({ user, token: accessToken });
  }, [persistAuth]);

  const logout = useCallback(async () => {
    const generation = ++generationRef.current;
    loggedOutRef.current = true;
    clearStoredAuth();
    setAuth({ user: null, token: null });
    setLoading(false);
    try {
      await sessionApi.post('/logout');
    } catch {
      // Clearing the local session must still work during an outage.
    } finally {
      if (generation === generationRef.current) {
        clearStoredAuth();
        setAuth({ user: null, token: null });
        setLoading(false);
      }
    }
  }, []);

  const value = useMemo(
    () => ({ user: auth.user, token: auth.token, login, register, logout, loading }),
    [auth.token, auth.user, loading, login, register, logout],
  );

  return (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
