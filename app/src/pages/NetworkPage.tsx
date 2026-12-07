import React, { useEffect, useState } from 'react';
import { CheckCircle2, Network, ShieldAlert, Play } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../services/api';
import { AclRule, VlanSegment } from '../types/models';

interface SimResult {
  permitido: boolean;
  accion: 'PERMITIR' | 'DENEGAR';
  reglaId: string;
  motivo: string;
  origenVlan: number;
  destinoVlan: number;
  puerto: string;
  protocolo: string;
}

export const NetworkPage: React.FC = () => {
  const { user } = useAuth();
  const isPrivileged = user?.rol === 'ADMINISTRADOR' || user?.rol === 'AUDITOR';

  const [vlans, setVlans] = useState<VlanSegment[]>([]);
  const [acls, setAcls] = useState<AclRule[]>([]);
  const [origenVlan, setOrigenVlan] = useState(50);
  const [destinoVlan, setDestinoVlan] = useState(30);
  const [puerto, setPuerto] = useState('443');
  const [protocolo, setProtocolo] = useState<'TCP' | 'UDP' | 'ICMP'>('TCP');
  const [simResult, setSimResult] = useState<SimResult | null>(null);

  useEffect(() => {
    void apiFetch<{ vlans?: VlanSegment[]; aclRules?: AclRule[] }>('/network').then((res) => {
      if (res.ok) {
        if (res.data.vlans) {
          setVlans(res.data.vlans);
          const ids = res.data.vlans.map((v) => v.vlanId);
          if (ids.includes(30) && ids.includes(10)) {
            setOrigenVlan(30);
            setDestinoVlan(10);
          } else if (ids.includes(50) && ids.includes(30)) {
            setOrigenVlan(50);
            setDestinoVlan(30);
          }
        }
        if (res.data.aclRules) setAcls(res.data.aclRules);
      }
    });
  }, []);

  const runSimulation = async (e?: React.FormEvent, override?: { o: number; d: number; p: string }) => {
    e?.preventDefault();
    const o = override?.o ?? origenVlan;
    const d = override?.d ?? destinoVlan;
    const p = override?.p ?? puerto;
    if (override) {
      setOrigenVlan(o);
      setDestinoVlan(d);
      setPuerto(p);
    }
    const res = await apiFetch<{ result?: SimResult }>('/network/simulate', {
      method: 'POST',
      body: { origenVlan: o, destinoVlan: d, puerto: p, protocolo },
    });
    if (res.ok && res.data.result) setSimResult(res.data.result);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold">
          {isPrivileged
            ? 'Segmentación de red (VLAN 10–50) y políticas ACL (Parte 8)'
            : 'Segmentos operativos y reglas ACL visibles (Mantenimiento)'}
        </h2>
        <p className="text-sm text-slate-400">
          {isPrivileged
            ? 'Representación lógica del laboratorio y simulador de tráfico inter-VLAN con evaluación ordenada y denegación por defecto.'
            : 'Segmentos operativos autorizados para mantenimiento técnico (el segmento administrativo VLAN 10 permanece aislado y oculto).'}
        </p>
      </div>

      {/* Segmentos VLAN */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {vlans.map((v) => (
          <div key={v.vlanId} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 font-mono text-xs font-bold text-indigo-300">
              <Network className="h-4 w-4" />
              VLAN {v.vlanId}
            </div>
            <div className="mt-1 text-sm font-semibold text-slate-100">
              {v.nombre.replace(/^VLAN \d+:\s*/, '')}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-400">{v.subred}</div>
            <p className="mt-2 text-[11px] text-slate-300">{v.descripcion}</p>
            {v.rolesAsociados.length > 0 && (
              <div className="mt-2 text-[10px] text-slate-400">
                <span className="font-semibold text-slate-300">Roles:</span>{' '}
                <span className="font-mono">{v.rolesAsociados.join(', ')}</span>
              </div>
            )}
            {v.dispositivosEjemplo.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {v.dispositivosEjemplo.map((dev) => (
                  <span
                    key={dev}
                    className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-300"
                  >
                    {dev}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Simulador ACL */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">Simulador de comunicación entre segmentos</h3>
          <div className="flex flex-wrap gap-2">
            {isPrivileged && (
              <>
                <button
                  type="button"
                  onClick={() => void runSimulation(undefined, { o: 30, d: 10, p: '443' })}
                  className="rounded border border-rose-500/40 bg-rose-950/30 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-900/40"
                >
                  P08: Estudiantes → Admin
                </button>
                <button
                  type="button"
                  onClick={() => void runSimulation(undefined, { o: 40, d: 10, p: '22' })}
                  className="rounded border border-rose-500/40 bg-rose-950/30 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-900/40"
                >
                  P10: IoT → Admin
                </button>
                <button
                  type="button"
                  onClick={() => void runSimulation(undefined, { o: 10, d: 50, p: '443' })}
                  className="rounded border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[11px] text-emerald-200 hover:bg-emerald-900/40"
                >
                  Admin → Servidores (ACL-06)
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void runSimulation(undefined, { o: 20, d: 50, p: '443' })}
              className="rounded border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[11px] text-emerald-200 hover:bg-emerald-900/40"
            >
              Profesores → Servidores (443)
            </button>
            <button
              type="button"
              onClick={() => void runSimulation(undefined, { o: 50, d: 30, p: '443' })}
              className="rounded border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[11px] text-emerald-200 hover:bg-emerald-900/40"
            >
              Mantenimiento 50 → 30 (ACL-08)
            </button>
            <button
              type="button"
              onClick={() => void runSimulation(undefined, { o: 30, d: 50, p: '22' })}
              className="rounded border border-rose-500/40 bg-rose-950/30 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-900/40"
            >
              Estudiantes → Servidores SSH (22)
            </button>
          </div>
        </div>

        <form onSubmit={(e) => void runSimulation(e)} className="mt-4 grid gap-3 sm:grid-cols-5">
          <select
            value={origenVlan}
            onChange={(e) => setOrigenVlan(Number(e.target.value))}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
          >
            {vlans.map((v) => (
              <option key={v.vlanId} value={v.vlanId}>
                Origen: {v.nombre}
              </option>
            ))}
          </select>
          <select
            value={destinoVlan}
            onChange={(e) => setDestinoVlan(Number(e.target.value))}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
          >
            {vlans.map((v) => (
              <option key={v.vlanId} value={v.vlanId}>
                Destino: {v.nombre}
              </option>
            ))}
          </select>
          <input
            value={puerto}
            onChange={(e) => setPuerto(e.target.value)}
            placeholder="Puerto (ej. 443, 22)"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs"
          />
          <select
            value={protocolo}
            onChange={(e) => setProtocolo(e.target.value as 'TCP' | 'UDP' | 'ICMP')}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="TCP">TCP</option>
            <option value="UDP">UDP</option>
            <option value="ICMP">ICMP</option>
          </select>
          <button
            type="submit"
            className="flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Play className="h-3.5 w-3.5" /> Evaluar ACL
          </button>
        </form>

        {simResult && (
          <div
            className={`mt-4 flex items-start gap-3 rounded-xl border p-4 text-xs ${
              simResult.permitido
                ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-100'
                : 'border-rose-500/40 bg-rose-950/40 text-rose-100'
            }`}
          >
            {simResult.permitido ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            ) : (
              <ShieldAlert className="h-5 w-5 shrink-0 text-rose-400" />
            )}
            <div>
              <div className="font-semibold">
                {simResult.accion} · VLAN {simResult.origenVlan} → VLAN {simResult.destinoVlan} ({simResult.protocolo}:{simResult.puerto}) · Regla {simResult.reglaId}
              </div>
              <p className="mt-1 opacity-90">{simResult.motivo}</p>
            </div>
          </div>
        )}
      </div>

      {/* Tabla de reglas ACL */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <h3 className="text-sm font-semibold text-slate-100">Reglas ACL ordenadas por prioridad</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2 pr-2">ID</th>
                <th className="py-2 pr-2">Prio</th>
                <th className="py-2 pr-2">Origen</th>
                <th className="py-2 pr-2">Destino</th>
                <th className="py-2 pr-2">Proto/Puerto</th>
                <th className="py-2 pr-3">Acción</th>
                <th className="py-2">Descripción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {acls.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-2 font-mono text-indigo-300">{r.id}</td>
                  <td className="py-2 pr-2 font-mono">{r.prioridad}</td>
                  <td className="py-2 pr-2 font-mono">VLAN {r.origenVlan}</td>
                  <td className="py-2 pr-2 font-mono">VLAN {r.destinoVlan}</td>
                  <td className="py-2 pr-2 font-mono">
                    {r.protocolo}:{r.puerto}
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={`rounded px-2 py-0.5 font-semibold ${
                        r.accion === 'PERMITIR'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {r.accion}
                    </span>
                  </td>
                  <td className="py-2 text-slate-300">{r.descripcion}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
