import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import * as api from '@/lib/api';
import type { User } from '@/lib/api';

interface AuthState {
  user: User | null;
  signUp: (email: string, password: string, displayName: string) => Promise<void>;
  logIn: (email: string, password: string) => Promise<void>;
  logOut: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => api.getStoredUser());

  const signUp = useCallback(async (email: string, password: string, displayName: string) => {
    const { token, user: u } = await api.signUp(email, password, displayName);
    api.storeSession(token, u);
    setUser(u);
  }, []);

  const logIn = useCallback(async (email: string, password: string) => {
    const { token, user: u } = await api.logIn(email, password);
    api.storeSession(token, u);
    setUser(u);
  }, []);

  const logOut = useCallback(() => {
    api.clearSession();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, signUp, logIn, logOut }),
    [user, signUp, logIn, logOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
