import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Download,
  Fingerprint,
  Network,
  Play,
  Server,
  ShieldCheck,
  UserCircle2,
  Users,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, downloadCsv, downloadJson } from '../services/api';
import { AuditEvent, SecurityTestCaseResult } from '../types/models';
import type { ViewKey } from '../App';

interface GlobalDashboardSummary {
  totalUsers: number;
  activeUsers: number;
  totalResources: number;
  totalIotDevices: number;
  activeIotDevices: number;
  totalVlans: number;
  totalAclRules: number;
  totalAuditEvents: number;
  allowedEvents: number;
  deniedEvents: number;
}

interface PersonalDashboardSummary {
  visibleResources: number;
  modifiableResources: number;
  visibleIotDevices: number;
  assignedGroups: number;
  assignedEquipment: number;
  totalAuditEvents: number;
  allowedEvents: number;
  deniedEvents: number;
}

interface DashboardPageProps {
  onNavigate?: (view: ViewKey) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const isPrivileged = user?.rol === 'ADMINISTRADOR' || user?.rol === 'AUDITOR';

  const [globalSummary, setGlobalSummary] = useState<GlobalDashboardSummary | null>(null);
  const [personalSummary, setPersonalSummary] = useState<PersonalDashboardSummary | null>(null);
  const [recentEvents, setRecentEvents] = useState<AuditEvent[]>([]);
  const [tests, setTests] = useState<SecurityTestCaseResult[]>([]);
  const [loadingTests, setLoadingTests] = useState(false);

  const loadDashboard = async () => {
    const res = await apiFetch<{
      scope?: 'GLOBAL' | 'PERSONAL';
      summary?: GlobalDashboardSummary | PersonalDashboardSummary;
      recentEvents?: AuditEvent[];
    }>('/dashboard');
    if (res.ok && res.data.summary) {
      if (res.data.scope === 'GLOBAL') {
        setGlobalSummary(res.data.summary as GlobalDashboardSummary);
        setPersonalSummary(null);
      } else {
        setPersonalSummary(res.data.summary as PersonalDashboardSummary);
        setGlobalSummary(null);
      }
      setRecentEvents(res.data.recentEvents || []);
    }
  };

  const runTests = async () => {
    if (!isPrivileged) return;
    setLoadingTests(true);
    const res = await apiFetch<{ results?: SecurityTestCaseResult[] }>('/tests');
    if (res.ok && res.data.results) {
      setTests(res.data.results);
    }
    setLoadingTests(false);
  };

  useEffect(() => {
    void loadDashboard();
    if (isPrivileged) {
      void runTests();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Ejecutar al montar o cambiar privilegio de sesión
  }, [isPrivileged]);

  const cards = isPrivileged && globalSummary
    ? [
        { label: 'Identidades activas', value: `${globalSummary.activeUsers} / ${globalSummary.totalUsers}`, icon: Users, color: 'text-indigo-400' },
        { label: 'Recursos protegidos', value: globalSummary.totalResources, icon: Server, color: 'text-sky-400' },
        { label: 'Dispositivos IoT activos', value: `${globalSummary.activeIotDevices} / ${globalSummary.totalIotDevices}`, icon: Cpu, color: 'text-amber-400' },
        { label: 'Segmentos VLAN / ACL', value: `${globalSummary.totalVlans} VLANs · ${globalSummary.totalAclRules} ACLs`, icon: Network, color: 'text-violet-400' },
        { label: 'Eventos permitidos', value: globalSummary.allowedEvents, icon: CheckCircle2, color: 'text-emerald-400' },
        { label: 'Eventos denegados', value: globalSummary.deniedEvents, icon: Activity, color: 'text-rose-400' },
      ]
    : personalSummary
    ? [
        { label: 'Recursos autorizados', value: personalSummary.visibleResources, icon: Server, color: 'text-sky-400' },
        { label: 'Recursos gestionables', value: personalSummary.modifiableResources, icon: Wrench, color: 'text-indigo-400' },
        ...(user?.rol !== 'ESTUDIANTE'
          ? [{ label: 'Dispositivos IoT autorizados', value: personalSummary.visibleIotDevices, icon: Cpu, color: 'text-amber-400' }]
          : []),
        {
          label: user?.rol === 'TECNICO' ? 'Equipos asignados' : 'Grupos académicos',
          value: user?.rol === 'TECNICO' ? personalSummary.assignedEquipment : personalSummary.assignedGroups,
          icon: Users,
          color: 'text-violet-400',
        },
        { label: 'Mis eventos permitidos', value: personalSummary.allowedEvents, icon: CheckCircle2, color: 'text-emerald-400' },
        { label: 'Mis eventos denegados', value: personalSummary.deniedEvents, icon: Activity, color: 'text-rose-400' },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold">Panel principal del sistema</h2>
        <p className="text-sm text-slate-400">
          {isPrivileged
            ? 'Resumen global en tiempo real de identidades, recursos, dispositivos IoT, auditoría y suite de pruebas P01–P15.'
            : 'Resumen acotado a tu identidad, recursos autorizados y actividad reciente (principio de mínimo privilegio).'}
        </p>
      </div>

      {/* Tarjeta explícita de identidad para todo usuario */}
      {user && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-4">
          <div className="space-y-1 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-100">{user.nombre}</span>
              <span className="rounded bg-indigo-500/20 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                {user.rol}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                <Fingerprint className="h-3.5 w-3.5 text-indigo-400" />
                {user.id}
              </span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-300">
              <span>Departamento: <strong>{user.departamento}</strong></span>
              <span>Segmento: <strong className="font-mono">VLAN {user.vlanAsignada}</strong></span>
              <span>
                Horario:{' '}
                <strong className="font-mono">
                  {String(user.horarioPermitido.inicio).padStart(2, '0')}:00–{String(user.horarioPermitido.fin).padStart(2, '0')}:00
                </strong>
              </span>
              {user.gruposAcademicos.length > 0 && (
                <span>
                  Grupos:{' '}
                  <strong className="font-mono text-sky-300">
                    {user.gruposAcademicos.join(', ')}
                  </strong>
                </span>
              )}
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-950/60 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-900/60"
            >
              <UserCircle2 className="h-4 w-4" />
              Ver mi perfil completo
            </button>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">{c.label}</span>
                <Icon className={`h-5 w-5 ${c.color}`} />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-100">{c.value}</div>
            </div>
          );
        })}
      </div>

      {/* Últimos eventos de auditoría (globales solo para Admin/Auditor, propios para el resto) */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <h3 className="text-sm font-semibold text-slate-200">
          {isPrivileged ? 'Actividad reciente de autorización (global)' : 'Mi actividad reciente'}
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">Identidad</th>
                <th className="py-2 pr-3">Recurso</th>
                <th className="py-2 pr-3">Operación</th>
                <th className="py-2 pr-3">Resultado</th>
                <th className="py-2">Regla</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {recentEvents.map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2 pr-3 font-mono text-slate-400">{ev.id}</td>
                  <td className="py-2 pr-3">{ev.identidad}</td>
                  <td className="py-2 pr-3 font-mono">{ev.recurso}</td>
                  <td className="py-2 pr-3 font-mono text-[11px]">{ev.operacion}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={`rounded px-2 py-0.5 font-semibold ${
                        ev.resultado === 'PERMITIDO'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {ev.resultado}
                    </span>
                  </td>
                  <td className="py-2 font-mono text-slate-400">{ev.reglaId}</td>
                </tr>
              ))}
              {recentEvents.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    Sin eventos registrados aún.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Suite de pruebas P01–P15: visible únicamente para ADMINISTRADOR y AUDITOR */}
      {isPrivileged && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Resultados de pruebas de seguridad P01–P15 (RF11)
              </h3>
              <p className="text-xs text-slate-400">
                Evaluación automatizada en el motor PDP, reglas ACL e IoT del servidor (
                {tests.filter((t) => t.exito).length}/{tests.length} aprobadas).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void runTests()}
                disabled={loadingTests}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Play className="h-3.5 w-3.5" />
                {loadingTests ? 'Ejecutando...' : 'Re-ejecutar P01–P15'}
              </button>
              <button
                onClick={() => downloadJson('reporte_pruebas_P01_P15.json', tests)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" /> JSON
              </button>
              <button
                onClick={() =>
                  downloadCsv(
                    'reporte_pruebas_P01_P15.csv',
                    tests as unknown as Record<string, unknown>[]
                  )
                }
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 pr-2">ID</th>
                  <th className="py-2 pr-3">Escenario</th>
                  <th className="py-2 pr-3">Esperado</th>
                  <th className="py-2 pr-3">Obtenido</th>
                  <th className="py-2 pr-3">Regla</th>
                  <th className="py-2">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {tests.map((tc) => (
                  <tr key={tc.id}>
                    <td className="py-2 pr-2 font-mono font-semibold text-indigo-300">{tc.id}</td>
                    <td className="py-2 pr-3">
                      <div className="font-medium text-slate-200">{tc.escenario}</div>
                      <div className="text-[11px] text-slate-400">{tc.motivo}</div>
                    </td>
                    <td className="py-2 pr-3 font-mono">{tc.resultadoEsperado}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded px-2 py-0.5 font-semibold ${
                          tc.resultadoObtenido === 'PERMITIDO'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {tc.resultadoObtenido}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-400">{tc.reglaId}</td>
                    <td className="py-2">
                      <span className={tc.exito ? 'font-semibold text-emerald-400' : 'font-semibold text-rose-400'}>
                        {tc.exito ? 'OK' : 'FALLO'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
