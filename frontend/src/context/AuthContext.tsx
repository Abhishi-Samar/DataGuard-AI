import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { apiClient } from '../api/client';
import type { AuthUser } from '../api/types';

export type AuthModalMode = 'login' | 'signup' | 'token';

interface AuthContextValue {
  /** Session or personal bearer token stored strictly in memory (never localStorage or cookies). */
  token: string | null;
  user: AuthUser | null;
  /** Monotonic in-memory counter incremented on every sign-in, switch, or sign-out to isolate caches. */
  sessionEpoch: number;
  isAuthenticated: boolean;
  setToken: (token: string | null, user?: AuthUser | null) => void;
  setSession: (token: string, user: AuthUser) => void;
  clearToken: () => void;
  tokenGateOpen: boolean;
  authMode: AuthModalMode;
  openTokenGate: (mode?: AuthModalMode) => void;
  closeTokenGate: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(null);
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [tokenGateOpen, setTokenGateOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthModalMode>('login');

  const setToken = useCallback((next: string | null, nextUser: AuthUser | null = null) => {
    const cleaned = next?.trim() || null;
    setTokenState(cleaned);
    setUserState(cleaned ? nextUser : null);
    setSessionEpoch((e) => e + 1);
    if (cleaned) {
      setTokenGateOpen(false);
    }
  }, []);

  const setSession = useCallback((nextToken: string, nextUser: AuthUser) => {
    setTokenState(nextToken.trim());
    setUserState(nextUser);
    setSessionEpoch((e) => e + 1);
    setTokenGateOpen(false);
  }, []);

  const clearToken = useCallback(() => {
    const current = token;
    setTokenState(null);
    setUserState(null);
    setSessionEpoch((e) => e + 1);
    if (current) {
      // Best-effort server-side session revocation (no-op for static API tokens).
      void apiClient.logout(current).catch(() => {});
    }
  }, [token]);

  const openTokenGate = useCallback((mode: AuthModalMode = 'login') => {
    setAuthMode(mode);
    setTokenGateOpen(true);
  }, []);

  const closeTokenGate = useCallback(() => setTokenGateOpen(false), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      user,
      sessionEpoch,
      isAuthenticated: Boolean(token),
      setToken,
      setSession,
      clearToken,
      tokenGateOpen,
      authMode,
      openTokenGate,
      closeTokenGate,
    }),
    [token, user, sessionEpoch, setToken, setSession, clearToken, tokenGateOpen, authMode, openTokenGate, closeTokenGate]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
