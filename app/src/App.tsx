import React, { useMemo, useState } from 'react';
import {
  Activity,
  Cpu,
  FileSearch,
  LayoutDashboard,
  LogOut,
  Network,
  RotateCcw,
  Send,
  Server,
  Shield,
  ShieldCheck,
  UserCircle2,
  Users,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { apiFetch } from './services/api';
import { Role } from './types/models';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ProfilePage } from './pages/ProfilePage';
import { UsersPage } from './pages/UsersPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { PoliciesPage } from './pages/PoliciesPage';
import { RequestsPage } from './pages/RequestsPage';
import { AuditPage } from './pages/AuditPage';
import { NetworkPage } from './pages/NetworkPage';
import { IotPage } from './pages/IotPage';

export type ViewKey =
  | 'dashboard'
  | 'profile'
  | 'users'
  | 'resources'
  | 'policies'
  | 'requests'
  | 'audit'
  | 'network'
  | 'iot';

interface NavItem {
  key: ViewKey;
  label: string;
  professorLabel?: string;
  icon: React.ElementType;
  allowedRoles: Role[];
}

const ALL_ROLES: Role[] = ['ADMINISTRADOR', 'PROFESOR', 'TECNICO', 'ESTUDIANTE', 'AUDITOR'];

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Panel principal', icon: LayoutDashboard, allowedRoles: ALL_ROLES },
  { key: 'profile', label: 'Mi perfil', icon: UserCircle2, allowedRoles: ALL_ROLES },
  {
    key: 'users',
    label: 'Usuarios',
    professorLabel: 'Mis grupos',
    icon: Users,
    allowedRoles: ['ADMINISTRADOR', 'AUDITOR', 'PROFESOR'],
  },
  { key: 'resources', label: 'Recursos', icon: Server, allowedRoles: ALL_ROLES },
  {
    key: 'iot',
    label: 'Dispositivos IoT',
    icon: Cpu,
    allowedRoles: ['ADMINISTRADOR', 'AUDITOR', 'PROFESOR', 'TECNICO'],
  },
  {
    key: 'network',
    label: 'Red y ACL',
    icon: Network,
    allowedRoles: ['ADMINISTRADOR', 'AUDITOR', 'TECNICO'],
  },
  {
    key: 'policies',
    label: 'Políticas',
    icon: Shield,
    allowedRoles: ['ADMINISTRADOR', 'AUDITOR'],
  },
  {
    key: 'requests',
    label: 'Solicitudes',
    icon: Send,
    allowedRoles: ['ADMINISTRADOR', 'AUDITOR'],
  },
  {
    key: 'audit',
    label: 'Auditoría',
    icon: FileSearch,
    allowedRoles: ['ADMINISTRADOR', 'AUDITOR'],
  },
];

const Shell: React.FC = () => {
  const { user, mfaVerificado, proveedor, loading, logout } = useAuth();
  const [activeView, setActiveView] = useState<ViewKey>('dashboard');
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  const visibleNavItems = useMemo(() => {
    if (!user) return [];
    return NAV_ITEMS.filter((item) => item.allowedRoles.includes(user.rol));
  }, [user]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
        <Activity className="mr-2 h-5 w-5 animate-spin text-indigo-400" />
        Verificando sesión...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const effectiveView: ViewKey = visibleNavItems.some((item) => item.key === activeView)
    ? activeView
    : 'dashboard';

  const handleReset = async () => {
    const res = await apiFetch<{ message?: string }>('/reset', { method: 'POST' });
    if (res.ok) {
      setResetNotice(res.data.message || 'Datos restaurados.');
      setTimeout(() => setResetNotice(null), 3500);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 lg:flex">
      {/* Sidebar */}
      <aside className="border-b border-slate-800 bg-slate-900/90 p-4 lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-b-0 lg:border-r">
        <div>
          <div className="flex items-center gap-2.5 px-2 py-1">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600/20 text-indigo-400 ring-1 ring-indigo-500/40">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold leading-tight">CyAS Platform</div>
              <div className="text-[10px] text-slate-400">BUAP FCC · Control de Acceso</div>
            </div>
          </div>

          <nav className="mt-5 flex gap-1 overflow-x-auto lg:flex-col">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = effectiveView === item.key;
              const label =
                user.rol === 'PROFESOR' && item.professorLabel
                  ? item.professorLabel
                  : item.label;
              return (
                <button
                  key={item.key}
                  onClick={() => setActiveView(item.key)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="mt-4 hidden border-t border-slate-800 pt-4 lg:block">
          <button
            type="button"
            onClick={() => setActiveView('profile')}
            className="w-full rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-left text-xs transition hover:border-indigo-500/50"
            title="Ver información completa de mi perfil"
          >
            <div className="font-semibold text-slate-100">{user.nombre}</div>
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-indigo-300">{user.rol}</span>
              <span className="font-mono text-[10px] text-slate-500">{user.id}</span>
            </div>
            <div className="mt-1 text-[10px] text-slate-400">
              Depto: {user.departamento} · VLAN {user.vlanAsignada}
            </div>
            {user.gruposAcademicos.length > 0 && (
              <div className="mt-1 font-mono text-[10px] text-sky-300">
                Grupos: {user.gruposAcademicos.join(', ')}
              </div>
            )}
            <div className="mt-1 text-[10px] text-emerald-400">
              {mfaVerificado ? 'TOTP verificado' : 'Sesión estándar'} · {proveedor}
            </div>
          </button>

          <div className="mt-3 flex flex-col gap-2">
            {user.rol === 'ADMINISTRADOR' && (
              <button
                onClick={() => void handleReset()}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restaurar datos demo
              </button>
            )}
            <button
              onClick={() => {
                setActiveView('dashboard');
                void logout();
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/40 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/40"
            >
              <LogOut className="h-3.5 w-3.5" /> Cerrar sesión
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 lg:p-8">
        <div className="mx-auto max-w-6xl">
          {/* Header móvil */}
          <div className="mb-4 flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs lg:hidden">
            <button
              type="button"
              onClick={() => setActiveView('profile')}
              className="text-left"
            >
              <span className="font-semibold">{user.nombre}</span>{' '}
              <span className="font-mono text-indigo-300">({user.rol})</span>
              <span className="ml-1.5 font-mono text-[10px] text-slate-400">{user.id}</span>
            </button>
            <button
              onClick={() => {
                setActiveView('dashboard');
                void logout();
              }}
              className="flex items-center gap-1 text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" /> Salir
            </button>
          </div>

          {resetNotice && (
            <div className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-2 text-xs text-emerald-200">
              {resetNotice}
            </div>
          )}

          {effectiveView === 'dashboard' && (
            <DashboardPage onNavigate={(v) => setActiveView(v)} />
          )}
          {effectiveView === 'profile' && <ProfilePage />}
          {effectiveView === 'users' && <UsersPage />}
          {effectiveView === 'resources' && <ResourcesPage />}
          {effectiveView === 'policies' && <PoliciesPage />}
          {effectiveView === 'requests' && <RequestsPage />}
          {effectiveView === 'audit' && <AuditPage />}
          {effectiveView === 'network' && <NetworkPage />}
          {effectiveView === 'iot' && <IotPage />}
        </div>
      </main>
    </div>
  );
};

export function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}

export default App;
