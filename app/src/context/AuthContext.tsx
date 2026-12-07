import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '../services/api';
import { PublicUser, RolePermissionItem, SessionInfo } from '../types/models';

interface AuthContextValue {
  user: PublicUser | null;
  session: SessionInfo | null;
  permissions: RolePermissionItem[];
  mfaVerificado: boolean;
  proveedor: string;
  loading: boolean;
  login: (
    user: PublicUser,
    token: string,
    mfaVerificado: boolean,
    proveedor: string,
    permissions?: RolePermissionItem[]
  ) => void;
  updateUser: (user: PublicUser) => void;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [permissions, setPermissions] = useState<RolePermissionItem[]>([]);
  const [mfaVerificado, setMfaVerificado] = useState(false);
  const [proveedor, setProveedor] = useState('LOCAL_FIRMADO');
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    const token = getStoredToken();
    const res = await apiFetch<{
      authenticated?: boolean;
      user?: PublicUser | null;
      session?: SessionInfo | null;
      permissions?: RolePermissionItem[];
    }>('/auth/session');

    if (res.ok && res.data.authenticated && res.data.user) {
      setUser(res.data.user);
      setSession(res.data.session ?? null);
      setPermissions(res.data.permissions ?? []);
      setMfaVerificado(Boolean(res.data.session?.mfaVerificado));
      setProveedor(res.data.session?.proveedor || 'LOCAL_FIRMADO');
    } else {
      if (token) {
        setStoredToken(null);
      }
      setUser(null);
      setSession(null);
      setPermissions([]);
      setMfaVerificado(false);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const login = (
    u: PublicUser,
    token: string,
    mfa: boolean,
    prov: string,
    perms?: RolePermissionItem[]
  ) => {
    setStoredToken(token);
    setUser(u);
    setMfaVerificado(mfa);
    setProveedor(prov);
    if (perms) {
      setPermissions(perms);
    }
    void refreshMe();
  };

  const updateUser = (u: PublicUser) => {
    setUser(u);
  };

  const logout = async () => {
    if (getStoredToken()) {
      await apiFetch('/auth/logout', { method: 'POST' });
    }
    setStoredToken(null);
    setUser(null);
    setSession(null);
    setPermissions([]);
    setMfaVerificado(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        permissions,
        mfaVerificado,
        proveedor,
        loading,
        login,
        updateUser,
        logout,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
