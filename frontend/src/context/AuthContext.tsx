import React, { createContext, useContext, useState } from 'react';
import { User } from '../api/client';

interface AuthState {
  token: string | null;
  user: User | null;
}

interface AuthContextValue extends AuthState {
  setSession: (token: string, user: User) => void;
  logout: () => void;
}

const STORAGE_KEY = 'int03_split_bills_auth';

function readInitialAuth(): AuthState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { token: null, user: null };
    const parsed = JSON.parse(raw) as AuthState;
    if (parsed.token && parsed.user?.id) {
      return parsed;
    }
  } catch {
    // ignore corrupt storage
  }
  return { token: null, user: null };
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuth] = useState<AuthState>(readInitialAuth);

  const setSession = (token: string, user: User) => {
    const next = { token, user };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setAuth(next);
  };

  const logout = () => {
    localStorage.removeItem(STORAGE_KEY);
    setAuth({ token: null, user: null });
  };

  return (
    <AuthContext.Provider value={{ ...auth, setSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
