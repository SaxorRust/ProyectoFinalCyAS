import React, { useEffect, useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../services/api';
import { AuthorizationDecision, Operation, PublicUser, Resource } from '../types/models';
import { DecisionBanner } from '../components/DecisionBanner';

const OPERATIONS: Operation[] = [
  'CONSULTAR_RECURSOS',
  'MODIFICAR_RECURSOS',
  'CONSULTAR_USUARIOS',
  'CREAR_USUARIOS',
  'MODIFICAR_USUARIOS',
  'ELIMINAR_USUARIOS',
  'AUTORIZAR_SOLICITUDES',
  'CONSULTAR_AUDITORIA',
  'MODIFICAR_POLITICAS',
  'ADMINISTRAR_DISPOSITIVOS',
];

export const RequestsPage: React.FC = () => {
  const { user } = useAuth();
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);

  const [identidadId, setIdentidadId] = useState(user?.id || 'usr-stud-01');
  const [simularAnonimo, setSimularAnonimo] = useState(false);
  const [recursoId, setRecursoId] = useState('RES-SRV-ACAD');
  const [operacion, setOperacion] = useState<Operation>('CONSULTAR_RECURSOS');
  const [horaActual, setHoraActual] = useState(12);
  const [origenVlan, setOrigenVlan] = useState(30);
  const [destinoVlan, setDestinoVlan] = useState(50);
  const [puerto, setPuerto] = useState('443');
  const [dispositivoConfiable, setDispositivoConfiable] = useState(true);
  const [decision, setDecision] = useState<AuthorizationDecision | null>(null);

  useEffect(() => {
    void apiFetch<{ resources?: Resource[] }>('/resources').then((res) => {
      if (res.ok && res.data.resources) setResources(res.data.resources);
    });
    if (user?.rol === 'ADMINISTRADOR') {
      void apiFetch<{ users?: PublicUser[] }>('/users').then((res) => {
        if (res.ok && res.data.users) setUsers(res.data.users);
      });
    }
  }, [user]);

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ decision?: AuthorizationDecision }>('/evaluate', {
      method: 'POST',
      body: {
        identidadId,
        simularAnonimo,
        recursoId,
        operacion,
        contexto: {
          horaActual,
          origenVlan,
          destinoVlan,
          puerto,
          dispositivoConfiable,
        },
      },
    });
    if (res.ok && res.data.decision) setDecision(res.data.decision);
  };

  const applyPreset = (preset: 'P01' | 'P03' | 'P04' | 'P07' | 'P11' | 'P12' | 'P13' | 'P15') => {
    setSimularAnonimo(false);
    setDispositivoConfiable(true);
    if (preset === 'P01') {
      setIdentidadId('usr-stud-01');
      setRecursoId('RES-SRV-ACAD');
      setOperacion('CONSULTAR_RECURSOS');
      setHoraActual(12);
      setOrigenVlan(30);
      setDestinoVlan(50);
      setPuerto('443');
    } else if (preset === 'P03') {
      setIdentidadId('usr-tech-01');
      setRecursoId('RES-PC-LAB01');
      setOperacion('MODIFICAR_RECURSOS');
      setHoraActual(11);
      setOrigenVlan(10);
      setDestinoVlan(30);
      setPuerto('443');
    } else if (preset === 'P04') {
      setIdentidadId('usr-tech-01');
      setRecursoId('RES-PC-LAB02');
      setOperacion('MODIFICAR_RECURSOS');
      setHoraActual(11);
      setOrigenVlan(10);
      setDestinoVlan(20);
      setPuerto('443');
    } else if (preset === 'P07') {
      setIdentidadId('usr-stud-02');
      setRecursoId('RES-SRV-ACAD');
      setOperacion('CONSULTAR_RECURSOS');
      setHoraActual(12);
      setOrigenVlan(30);
      setDestinoVlan(50);
      setPuerto('443');
    } else if (preset === 'P11') {
      setSimularAnonimo(true);
      setRecursoId('RES-SRV-ACAD');
      setOperacion('CONSULTAR_RECURSOS');
    } else if (preset === 'P12') {
      setIdentidadId('usr-prof-01');
      setRecursoId('RES-LAB-REDES');
      setOperacion('MODIFICAR_RECURSOS');
      setHoraActual(12);
      setOrigenVlan(20);
      setDestinoVlan(50);
      setPuerto('443');
    } else if (preset === 'P13') {
      setIdentidadId('usr-tech-01');
      setRecursoId('RES-PC-LAB01');
      setOperacion('MODIFICAR_RECURSOS');
      setHoraActual(23);
      setOrigenVlan(10);
      setDestinoVlan(30);
      setPuerto('443');
    } else if (preset === 'P15') {
      setIdentidadId(user?.id || 'usr-admin-01');
      setRecursoId('RES-INEXISTENTE-999');
      setOperacion('CONSULTAR_RECURSOS');
      setHoraActual(12);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold">Simulador de solicitudes de acceso — Motor PDP (Parte 4)</h2>
        <p className="text-sm text-slate-400">
          Evalúa cualquier combinación de identidad, recurso, operación y atributos contextuales. Cada decisión se registra automáticamente en auditoría.
        </p>
      </div>

      {user?.rol === 'ADMINISTRADOR' && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
            <Sparkles className="h-4 w-4" />
            Escenarios rápidos de demostración (Cuadro 2)
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {(['P01', 'P03', 'P04', 'P07', 'P11', 'P12', 'P13', 'P15'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => applyPreset(p)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-200 hover:border-indigo-500"
              >
                Cargar {p}
              </button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={handleEvaluate} className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-300">Identidad solicitante</label>
            {user?.rol === 'ADMINISTRADOR' ? (
              <select
                disabled={simularAnonimo}
                value={identidadId}
                onChange={(e) => setIdentidadId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs disabled:opacity-40"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre} ({u.rol} · {u.estado})
                  </option>
                ))}
              </select>
            ) : (
              <input
                disabled
                value={`${user?.nombre} (${user?.rol})`}
                className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-400"
              />
            )}
            <label className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
              <input
                type="checkbox"
                checked={simularAnonimo}
                onChange={(e) => setSimularAnonimo(e.target.checked)}
              />
              Simular usuario sin sesión (P11)
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300">Recurso solicitado (ID)</label>
            <input
              list="resources-list"
              value={recursoId}
              onChange={(e) => setRecursoId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs"
            />
            <datalist id="resources-list">
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
              <option value="POLITICAS">POLITICAS</option>
              <option value="AUDITORIA">AUDITORIA</option>
              <option value="USUARIOS">USUARIOS</option>
              <option value="RES-INEXISTENTE-999">Recurso inexistente (P15)</option>
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300">Operación solicitada</label>
            <select
              value={operacion}
              onChange={(e) => setOperacion(e.target.value as Operation)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs"
            >
              {OPERATIONS.map((op) => (
                <option key={op} value={op}>
                  {op}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300">Hora de la solicitud (0–23)</label>
            <input
              type="number"
              min={0}
              max={23}
              value={horaActual}
              onChange={(e) => setHoraActual(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-300">VLAN Orig.</label>
              <select
                value={origenVlan}
                onChange={(e) => setOrigenVlan(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 font-mono text-xs"
              >
                {[10, 20, 30, 40, 50].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">VLAN Dest.</label>
              <select
                value={destinoVlan}
                onChange={(e) => setDestinoVlan(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 font-mono text-xs"
              >
                {[10, 20, 30, 40, 50].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Puerto</label>
              <input
                value={puerto}
                onChange={(e) => setPuerto(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-col justify-between">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={dispositivoConfiable}
                onChange={(e) => setDispositivoConfiable(e.target.checked)}
              />
              Dispositivo marcado como CONFIABLE (ABAC-04)
            </label>
            <button
              type="submit"
              className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Send className="h-3.5 w-3.5" />
              Evaluar solicitud en PDP
            </button>
          </div>
        </div>
      </form>

      <DecisionBanner decision={decision} />
    </div>
  );
};
