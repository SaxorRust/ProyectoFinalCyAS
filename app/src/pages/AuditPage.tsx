import React, { useCallback, useEffect, useState } from 'react';
import { Download, Filter, RotateCcw, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { apiFetch, downloadCsv, downloadJson } from '../services/api';
import { AuditEvent } from '../types/models';

interface AuditFilterValues {
  usuario: string;
  recurso: string;
  rol: string;
  resultado: string;
  tipoEvento: string;
  busqueda: string;
  fechaDesde: string;
  fechaHasta: string;
}

const EMPTY_FILTERS: AuditFilterValues = {
  usuario: '',
  recurso: '',
  rol: '',
  resultado: '',
  tipoEvento: '',
  busqueda: '',
  fechaDesde: '',
  fechaHasta: '',
};

function localDateStartToIso(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? `${dateStr}T00:00:00.000Z` : parsed.toISOString();
}

function localDateEndToIso(dateStr: string): string {
  const parsed = new Date(`${dateStr}T23:59:59.999`);
  return Number.isNaN(parsed.getTime()) ? `${dateStr}T23:59:59.999Z` : parsed.toISOString();
}

function getTodayLocalDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const AuditPage: React.FC = () => {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [totalUnfiltered, setTotalUnfiltered] = useState<number>(0);
  const [knownUsers, setKnownUsers] = useState<string[]>([]);
  const [knownResources, setKnownResources] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tamperMsg, setTamperMsg] = useState<string | null>(null);

  const [usuario, setUsuario] = useState('');
  const [recurso, setRecurso] = useState('');
  const [rol, setRol] = useState('');
  const [resultado, setResultado] = useState('');
  const [tipoEvento, setTipoEvento] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');

  const buildQueryString = (f: AuditFilterValues): string => {
    const params = new URLSearchParams();
    if (f.usuario.trim()) params.set('usuario', f.usuario.trim());
    if (f.recurso.trim()) params.set('recurso', f.recurso.trim());
    if (f.rol) params.set('rol', f.rol);
    if (f.resultado) params.set('resultado', f.resultado);
    if (f.tipoEvento) params.set('tipoEvento', f.tipoEvento);
    if (f.busqueda.trim()) params.set('busqueda', f.busqueda.trim());
    if (f.fechaDesde) params.set('fechaDesde', localDateStartToIso(f.fechaDesde));
    if (f.fechaHasta) params.set('fechaHasta', localDateEndToIso(f.fechaHasta));
    return params.toString() ? `?${params.toString()}` : '';
  };

  const fetchAudit = useCallback(async (qs = '', captureSuggestions = false) => {
    setError(null);
    const res = await apiFetch<{
      events?: AuditEvent[];
      totalUnfiltered?: number;
      error?: string;
    }>(`/audit${qs}`);
    if (res.ok && res.data.events) {
      setEvents(res.data.events);
      setTotalUnfiltered(res.data.totalUnfiltered ?? res.data.events.length);
      if (captureSuggestions) {
        const usersSet = new Set(res.data.events.map((e) => e.identidad));
        const resourcesSet = new Set([
          'SISTEMA',
          'POLITICAS',
          'AUDITORIA',
          'USUARIOS',
          'RES-SRV-ACAD',
          'RES-LAB-REDES',
          'RES-PC-LAB01',
          'IOT-LOCK-01',
          ...res.data.events.map((e) => e.recurso),
        ]);
        setKnownUsers(Array.from(usersSet));
        setKnownResources(Array.from(resourcesSet));
      }
    } else {
      setEvents([]);
      setTotalUnfiltered(0);
      setError(res.data.error || 'No tienes permiso para consultar la bitácora de auditoría.');
    }
  }, []);

  const loadAudit = async (override?: AuditFilterValues) => {
    const activeFilters: AuditFilterValues = override ?? {
      usuario,
      recurso,
      rol,
      resultado,
      tipoEvento,
      busqueda,
      fechaDesde,
      fechaHasta,
    };
    await fetchAudit(buildQueryString(activeFilters), false);
  };

  const applyFiltersAndFetch = async (next: AuditFilterValues) => {
    setUsuario(next.usuario);
    setRecurso(next.recurso);
    setRol(next.rol);
    setResultado(next.resultado);
    setTipoEvento(next.tipoEvento);
    setBusqueda(next.busqueda);
    setFechaDesde(next.fechaDesde);
    setFechaHasta(next.fechaHasta);
    await loadAudit(next);
  };

  const handleClearFilters = async () => {
    await applyFiltersAndFetch(EMPTY_FILTERS);
  };

  useEffect(() => {
    void fetchAudit('', true);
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

  const hasActiveFilters = Boolean(
    usuario || recurso || rol || resultado || tipoEvento || busqueda || fechaDesde || fechaHasta
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Módulo de auditoría inmutable (Parte 9)</h2>
          <p className="text-sm text-slate-400">
            Registro solo-anexar de eventos de seguridad con filtros por usuario, rol, recurso, resultado, fecha y regla, exportación (RF12) y protección contra borrado (P06).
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
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Filtros rápidos:
                </span>
                <button
                  type="button"
                  onClick={() => void handleClearFilters()}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    !hasActiveFilters
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-700 bg-slate-950 text-slate-300 hover:border-indigo-500'
                  }`}
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void applyFiltersAndFetch({ ...EMPTY_FILTERS, resultado: 'DENEGADO' })
                  }
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    resultado === 'DENEGADO' && !tipoEvento
                      ? 'bg-rose-600 text-white'
                      : 'border border-rose-500/30 bg-rose-950/30 text-rose-200 hover:bg-rose-900/40'
                  }`}
                >
                  Solo denegados
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void applyFiltersAndFetch({
                      ...EMPTY_FILTERS,
                      tipoEvento: 'INTENTO_ADMIN_NO_AUTORIZADO',
                    })
                  }
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    tipoEvento === 'INTENTO_ADMIN_NO_AUTORIZADO'
                      ? 'bg-amber-600 text-white'
                      : 'border border-amber-500/30 bg-amber-950/30 text-amber-200 hover:bg-amber-900/40'
                  }`}
                >
                  Intentos admin no autorizados
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const today = getTodayLocalDate();
                    void applyFiltersAndFetch({
                      ...EMPTY_FILTERS,
                      fechaDesde: today,
                      fechaHasta: today,
                    });
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-indigo-500"
                >
                  Eventos de hoy
                </button>
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                Mostrando {events.length} de {totalUnfiltered} registros
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadAudit();
              }}
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              <input
                list="audit-users-list"
                aria-label="Filtrar por usuario"
                placeholder="Filtrar por usuario..."
                value={usuario}
                onChange={(e) => setUsuario(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
              />
              <datalist id="audit-users-list">
                {knownUsers.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>

              <select
                aria-label="Filtrar por rol"
                value={rol}
                onChange={(e) => setRol(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">Todos los roles</option>
                <option value="ADMINISTRADOR">ADMINISTRADOR</option>
                <option value="PROFESOR">PROFESOR</option>
                <option value="TECNICO">TECNICO</option>
                <option value="ESTUDIANTE">ESTUDIANTE</option>
                <option value="AUDITOR">AUDITOR</option>
                <option value="ANONIMO">ANONIMO</option>
              </select>

              <input
                list="audit-resources-list"
                aria-label="Filtrar por recurso"
                placeholder="Filtrar por recurso..."
                value={recurso}
                onChange={(e) => setRecurso(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
              />
              <datalist id="audit-resources-list">
                {knownResources.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>

              <select
                aria-label="Filtrar por resultado"
                value={resultado}
                onChange={(e) => setResultado(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">Todos los resultados</option>
                <option value="PERMITIDO">PERMITIDO</option>
                <option value="DENEGADO">DENEGADO</option>
              </select>

              <select
                aria-label="Filtrar por tipo de evento"
                value={tipoEvento}
                onChange={(e) => setTipoEvento(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">Todos los tipos de evento</option>
                <option value="INICIO_SESION">INICIO_SESION</option>
                <option value="CIERRE_SESION">CIERRE_SESION</option>
                <option value="ACCESO_PERMITIDO">ACCESO_PERMITIDO</option>
                <option value="ACCESO_DENEGADO">ACCESO_DENEGADO</option>
                <option value="MODIFICACION_ROLES">MODIFICACION_ROLES</option>
                <option value="MODIFICACION_POLITICAS">MODIFICACION_POLITICAS</option>
                <option value="MODIFICACION_DISPOSITIVOS">MODIFICACION_DISPOSITIVOS</option>
                <option value="INTENTO_ADMIN_NO_AUTORIZADO">INTENTO_ADMIN_NO_AUTORIZADO</option>
              </select>

              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-500" />
                <input
                  aria-label="Buscar por regla, operación o motivo"
                  placeholder="Regla, operación o motivo..."
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-8 pr-3 text-xs"
                />
              </div>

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

              <div className="flex gap-2 sm:col-span-2 lg:col-span-4 lg:justify-end">
                <button
                  type="submit"
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <Filter className="h-3.5 w-3.5" /> Aplicar filtros
                </button>
                <button
                  type="button"
                  onClick={() => void handleClearFilters()}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Limpiar
                </button>
              </div>
            </form>
          </div>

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
                  {events.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No hay eventos de auditoría que coincidan con los filtros seleccionados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
