import React, { useEffect, useState } from 'react';
import { PlusCircle, Server, Wrench } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../services/api';
import { AuthorizationDecision, Resource } from '../types/models';
import { DecisionBanner } from '../components/DecisionBanner';

export const ResourcesPage: React.FC = () => {
  const { user } = useAuth();
  const [resources, setResources] = useState<Resource[]>([]);
  const [decision, setDecision] = useState<AuthorizationDecision | null>(null);
  const [horaSimulada, setHoraSimulada] = useState<number>(12);

  const [nombre, setNombre] = useState('');
  const [departamento, setDepartamento] = useState('Ciberseguridad');
  const [tipo, setTipo] = useState<Resource['tipo']>('SERVICIO_ACADEMICO');
  const [clasificacion, setClasificacion] = useState<Resource['clasificacion']>('ACADEMICO');
  const [vlanId, setVlanId] = useState(50);

  const loadResources = async () => {
    const res = await apiFetch<{ resources?: Resource[] }>('/resources');
    if (res.ok && res.data.resources) setResources(res.data.resources);
  };

  useEffect(() => {
    void loadResources();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setDecision(null);
    const res = await apiFetch<{ resource?: Resource; decision?: AuthorizationDecision }>('/resources', {
      method: 'POST',
      body: { nombre, departamento, tipo, clasificacion, vlanId },
    });
    if (res.ok) {
      setNombre('');
      await loadResources();
    } else if (res.data.decision) {
      setDecision(res.data.decision);
    }
  };

  const handleModify = async (r: Resource) => {
    const nextState = r.estado === 'ACTIVO' ? 'MANTENIMIENTO' : 'ACTIVO';
    const res = await apiFetch<{ resource?: Resource; decision?: AuthorizationDecision }>(
      `/resources/${r.id}`,
      {
        method: 'PATCH',
        body: { estado: nextState, horaActual: horaSimulada },
      }
    );
    if (res.data.decision) setDecision(res.data.decision);
    if (res.ok) await loadResources();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Recursos protegidos del laboratorio (RF03)</h2>
          <p className="text-sm text-slate-400">
            Equipos, servidores y servicios protegidos con validación RBAC, ABAC (horario/departamento) y ReBAC (grupo/técnico asignado).
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs">
          <span className="text-slate-400">Hora simulada (ABAC-03):</span>
          <input
            type="number"
            min={0}
            max={23}
            value={horaSimulada}
            onChange={(e) => setHoraSimulada(Number(e.target.value))}
            className="w-14 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-center font-mono"
          />
          <span className="text-slate-400">:00</span>
        </div>
      </div>

      <DecisionBanner decision={decision} />

      {user?.rol === 'ADMINISTRADOR' && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <PlusCircle className="h-4 w-4 text-indigo-400" />
            Registrar recurso protegido
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              required
              placeholder="Nombre del recurso"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="Departamento"
              value={departamento}
              onChange={(e) => setDepartamento(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
            />
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value as Resource['tipo'])}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="SERVICIO_ACADEMICO">SERVICIO_ACADEMICO</option>
              <option value="EQUIPO_COMPUTO">EQUIPO_COMPUTO</option>
              <option value="SERVIDOR">SERVIDOR</option>
              <option value="DISPOSITIVO_RED">DISPOSITIVO_RED</option>
              <option value="APLICACION">APLICACION</option>
            </select>
            <select
              value={clasificacion}
              onChange={(e) => setClasificacion(e.target.value as Resource['clasificacion'])}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="ACADEMICO">ACADEMICO</option>
              <option value="PUBLICO">PUBLICO</option>
              <option value="RESTRINGIDO">RESTRINGIDO</option>
              <option value="CRITICO">CRITICO</option>
            </select>
            <div className="flex gap-2">
              <select
                value={vlanId}
                onChange={(e) => setVlanId(Number(e.target.value))}
                className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs"
              >
                {[10, 20, 30, 40, 50].map((v) => (
                  <option key={v} value={v}>
                    VLAN {v}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="flex-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Agregar
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {resources.map((r) => (
          <div key={r.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Server className="h-4 w-4 text-sky-400" />
                  <h4 className="font-semibold text-slate-100">{r.nombre}</h4>
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">
                  {r.id} · {r.tipo} · VLAN {r.vlanId}
                </div>
              </div>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                  r.clasificacion === 'CRITICO'
                    ? 'bg-rose-500/20 text-rose-300'
                    : r.clasificacion === 'RESTRINGIDO'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {r.clasificacion}
              </span>
            </div>

            <p className="mt-2 text-xs text-slate-300">{r.descripcion}</p>

            <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-400">
              <span className="rounded bg-slate-950 px-2 py-0.5">Depto: {r.departamento}</span>
              <span className="rounded bg-slate-950 px-2 py-0.5">Estado: {r.estado}</span>
              {r.grupoAcademicoId && (
                <span className="rounded bg-indigo-950/60 px-2 py-0.5 text-indigo-300">
                  Grupo: {r.grupoAcademicoId}
                </span>
              )}
              {r.tecnicoAsignadoId && (
                <span className="rounded bg-amber-950/60 px-2 py-0.5 text-amber-300">
                  Técnico: {r.tecnicoAsignadoId}
                </span>
              )}
            </div>

            <div className="mt-4 flex justify-end">
              <button
                onClick={() => void handleModify(r)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Wrench className="h-3.5 w-3.5" />
                Modificar estado (validar en PDP)
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
