import React, { useEffect, useState } from 'react';
import { Activity, CheckCircle2, Cpu, Download, Network, Play, Server, ShieldCheck, Users } from 'lucide-react';
import { apiFetch, downloadCsv, downloadJson } from '../services/api';
import { AuditEvent, SecurityTestCaseResult } from '../types/models';

interface DashboardSummary {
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

export const DashboardPage: React.FC = () => {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [recentEvents, setRecentEvents] = useState<AuditEvent[]>([]);
  const [tests, setTests] = useState<SecurityTestCaseResult[]>([]);
  const [loadingTests, setLoadingTests] = useState(false);

  const loadDashboard = async () => {
    const res = await apiFetch<{ summary?: DashboardSummary; recentEvents?: AuditEvent[] }>('/dashboard');
    if (res.ok && res.data.summary) {
      setSummary(res.data.summary);
      setRecentEvents(res.data.recentEvents || []);
    }
  };

  const runTests = async () => {
    setLoadingTests(true);
    const res = await apiFetch<{ results?: SecurityTestCaseResult[] }>('/tests');
    if (res.ok && res.data.results) {
      setTests(res.data.results);
    }
    setLoadingTests(false);
  };

  useEffect(() => {
    void loadDashboard();
    void runTests();
  }, []);

  const cards = summary
    ? [
        { label: 'Identidades activas', value: `${summary.activeUsers} / ${summary.totalUsers}`, icon: Users, color: 'text-indigo-400' },
        { label: 'Recursos protegidos', value: summary.totalResources, icon: Server, color: 'text-sky-400' },
        { label: 'Dispositivos IoT activos', value: `${summary.activeIotDevices} / ${summary.totalIotDevices}`, icon: Cpu, color: 'text-amber-400' },
        { label: 'Segmentos VLAN / ACL', value: `${summary.totalVlans} VLANs · ${summary.totalAclRules} ACLs`, icon: Network, color: 'text-violet-400' },
        { label: 'Eventos permitidos', value: summary.allowedEvents, icon: CheckCircle2, color: 'text-emerald-400' },
        { label: 'Eventos denegados', value: summary.deniedEvents, icon: Activity, color: 'text-rose-400' },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold">Panel principal del sistema</h2>
        <p className="text-sm text-slate-400">
          Resumen en tiempo real de identidades, recursos, dispositivos IoT, auditoría y suite de pruebas P01–P15 (RF11).
        </p>
      </div>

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

      {/* Últimos eventos de auditoría */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <h3 className="text-sm font-semibold text-slate-200">Actividad reciente de autorización</h3>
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
            </tbody>
          </table>
        </div>
      </div>

      {/* Resultados de las 15 pruebas de seguridad (RF11 + RF12) */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Resultados de pruebas de seguridad P01–P15 (RF11)
            </h3>
            <p className="text-xs text-slate-400">
              Evaluación automatizada en el motor PDP, reglas ACL e IoT del servidor ({tests.filter((t) => t.exito).length}/{tests.length} aprobadas).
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
    </div>
  );
};
