import React, { useCallback, useEffect, useState } from 'react';
import { Download, Filter, RotateCcw, ShieldAlert, Trash2 } from 'lucide-react';
import { apiFetch, downloadCsv, downloadJson } from '../services/api';
import { AuditEvent } from '../types/models';

export const AuditPage: React.FC = () => {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tamperMsg, setTamperMsg] = useState<string | null>(null);

  const [usuario, setUsuario] = useState('');
  const [recurso, setRecurso] = useState('');
  const [resultado, setResultado] = useState('');
  const [tipoEvento, setTipoEvento] = useState('');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');

  const fetchAudit = useCallback(async (qs = '') => {
    setError(null);
    const res = await apiFetch<{ events?: AuditEvent[]; error?: string }>(`/audit${qs}`);
    if (res.ok && res.data.events) {
      setEvents(res.data.events);
    } else {
      setEvents([]);
      setError(res.data.error || 'No tienes permiso para consultar la bitácora de auditoría.');
    }
  }, []);

  const loadAudit = async () => {
    const params = new URLSearchParams();
    if (usuario) params.set('usuario', usuario);
    if (recurso) params.set('recurso', recurso);
    if (resultado) params.set('resultado', resultado);
    if (tipoEvento) params.set('tipoEvento', tipoEvento);
    if (fechaDesde) params.set('fechaDesde', `${fechaDesde}T00:00:00.000Z`);
    if (fechaHasta) params.set('fechaHasta', `${fechaHasta}T23:59:59.999Z`);

    const qs = params.toString() ? `?${params.toString()}` : '';
    await fetchAudit(qs);
  };

  const handleClearFilters = async () => {
    setUsuario('');
    setRecurso('');
    setResultado('');
    setTipoEvento('');
    setFechaDesde('');
    setFechaHasta('');
    await fetchAudit('');
  };

  useEffect(() => {
    void fetchAudit('');
  }, [fetchAudit]);

  const handleTamperTest = async () => {
    setTamperMsg(null);
    const res = await apiFetch<{ error?: string; reglaId?: string }>('/audit', {
      method: 'DELETE',
    });
    setTamperMsg(
      `HTTP ${res.status} (${res.data.reglaId || 'DENEGADO'}): ${res.data.error || 'Eliminación bloqueada.'}`
    );
    await loadAudit();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Módulo de auditoría inmutable (Parte 9)</h2>
          <p className="text-sm text-slate-400">
            Registro solo-anexar de eventos de seguridad con filtros, exportación (RF12) y protección contra borrado o alteración (P06).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void handleTamperTest()}
            className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/50"
          >
            <Trash2 className="h-3.5 w-3.5 text-rose-400" />
            Probar borrado de bitácora (P06)
          </button>
          <button
            onClick={() => downloadJson('bitacora_auditoria_cyas.json', events)}
            disabled={events.length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> JSON
          </button>
          <button
            onClick={() =>
              downloadCsv(
                'bitacora_auditoria_cyas.csv',
                events as unknown as Record<string, unknown>[]
              )
            }
            disabled={events.length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
        </div>
      </div>

      {tamperMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{tamperMsg}</span>
        </div>
      )}

      {error ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200">
          {error}
        </div>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadAudit();
            }}
            className="grid gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <input
              placeholder="Filtrar por usuario..."
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              placeholder="Filtrar por recurso..."
              value={recurso}
              onChange={(e) => setRecurso(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
            />
            <select
              value={resultado}
              onChange={(e) => setResultado(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">Todos los resultados</option>
              <option value="PERMITIDO">PERMITIDO</option>
              <option value="DENEGADO">DENEGADO</option>
            </select>
            <select
              value={tipoEvento}
              onChange={(e) => setTipoEvento(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">Todos los tipos</option>
              <option value="INICIO_SESION">INICIO_SESION</option>
              <option value="CIERRE_SESION">CIERRE_SESION</option>
              <option value="ACCESO_PERMITIDO">ACCESO_PERMITIDO</option>
              <option value="ACCESO_DENEGADO">ACCESO_DENEGADO</option>
              <option value="MODIFICACION_ROLES">MODIFICACION_ROLES</option>
              <option value="MODIFICACION_POLITICAS">MODIFICACION_POLITICAS</option>
              <option value="MODIFICACION_DISPOSITIVOS">MODIFICACION_DISPOSITIVOS</option>
              <option value="INTENTO_ADMIN_NO_AUTORIZADO">INTENTO_ADMIN_NO_AUTORIZADO</option>
            </select>
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-[11px] text-slate-400">Desde:</span>
              <input
                type="date"
                aria-label="Fecha desde"
                value={fechaDesde}
                onChange={(e) => setFechaDesde(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-[11px] text-slate-400">Hasta:</span>
              <input
                type="date"
                aria-label="Fecha hasta"
                value={fechaHasta}
                onChange={(e) => setFechaHasta(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Filter className="h-3.5 w-3.5" /> Aplicar filtros
            </button>
            <button
              type="button"
              onClick={() => void handleClearFilters()}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Limpiar
            </button>
          </form>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">ID / Fecha</th>
                    <th className="py-2 pr-3">Identidad</th>
                    <th className="py-2 pr-3">Recurso / Operación</th>
                    <th className="py-2 pr-3">Tipo</th>
                    <th className="py-2 pr-3">Resultado</th>
                    <th className="py-2">Motivo / Regla</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {events.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono font-semibold text-indigo-300">{ev.id}</div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(ev.timestamp).toLocaleString()}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div>{ev.identidad}</div>
                        <div className="font-mono text-[10px] text-slate-400">{ev.rol}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono">{ev.recurso}</div>
                        <div className="font-mono text-[10px] text-slate-400">{ev.operacion}</div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[10px] text-slate-300">{ev.tipoEvento}</td>
                      <td className="py-2.5 pr-3">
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
                      <td className="py-2.5">
                        <div className="text-slate-200">{ev.motivo}</div>
                        <div className="font-mono text-[10px] text-slate-400">{ev.reglaId}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
