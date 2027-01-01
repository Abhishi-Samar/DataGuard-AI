import { resetDownloads } from '../api/client';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

interface AuthContextValue {
  /** Opaque personal bearer token stored in memory only (never persisted to storage or build config). */
  token: string | null;
  /** Monotonic in-memory counter incremented on every sign-in, switch, or sign-out to isolate caches. */
  sessionEpoch: number;
  isAuthenticated: boolean;
  setToken: (token: string | null) => void;
  clearToken: () => void;
  tokenGateOpen: boolean;
  openTokenGate: () => void;
  closeTokenGate: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [tokenGateOpen, setTokenGateOpen] = useState(false);

  const setToken = useCallback((next: string | null) => {
    const cleaned = next?.trim() || null;
    resetDownloads();
    setTokenState(cleaned);
    setSessionEpoch((e) => e + 1);
    if (cleaned) {
      setTokenGateOpen(false);
    }
  }, []);

  const clearToken = useCallback(() => {
    resetDownloads();
    setTokenState(null);
    setSessionEpoch((e) => e + 1);
  }, []);

  const openTokenGate = useCallback(() => setTokenGateOpen(true), []);
  const closeTokenGate = useCallback(() => setTokenGateOpen(false), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      sessionEpoch,
      isAuthenticated: Boolean(token),
      setToken,
      clearToken,
      tokenGateOpen,
      openTokenGate,
      closeTokenGate,
    }),
    [token, sessionEpoch, setToken, clearToken, tokenGateOpen, openTokenGate, closeTokenGate]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
