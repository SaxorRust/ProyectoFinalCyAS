import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '../services/api';
import { PublicUser } from '../types/models';

interface AuthContextValue {
  user: PublicUser | null;
  mfaVerificado: boolean;
  proveedor: string;
  loading: boolean;
  login: (user: PublicUser, token: string, mfaVerificado: boolean, proveedor: string) => void;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [mfaVerificado, setMfaVerificado] = useState(false);
  const [proveedor, setProveedor] = useState('LOCAL_FIRMADO');
  const [loading, setLoading] = useState(true);

  const refreshMe = async () => {
    const token = getStoredToken();
    const res = await apiFetch<{
      user?: PublicUser;
      session?: { mfaVerificado: boolean; proveedor: string };
    }>('/auth/me');
    if (res.ok && res.data.user) {
      setUser(res.data.user);
      setMfaVerificado(Boolean(res.data.session?.mfaVerificado));
      setProveedor(res.data.session?.proveedor || 'LOCAL_FIRMADO');
    } else if (!token) {
      setUser(null);
    } else {
      setStoredToken(null);
      setUser(null);
    }
    setLoading(false);
  };

  useEffect(() => {
    void refreshMe();
  }, []);

  const login = (u: PublicUser, token: string, mfa: boolean, prov: string) => {
    setStoredToken(token);
    setUser(u);
    setMfaVerificado(mfa);
    setProveedor(prov);
  };

  const logout = async () => {
    await apiFetch('/auth/logout', { method: 'POST' });
    setStoredToken(null);
    setUser(null);
    setMfaVerificado(false);
  };

  return (
    <AuthContext.Provider value={{ user, mfaVerificado, proveedor, loading, login, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
