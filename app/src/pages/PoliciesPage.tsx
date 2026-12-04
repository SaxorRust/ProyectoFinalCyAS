import React, { useEffect, useState } from 'react';
import { Shield, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../services/api';
import { AbacPolicy, AuthorizationDecision, Operation, RbacMatrix, RebacPolicy, Role } from '../types/models';
import { DecisionBanner } from '../components/DecisionBanner';

const ROLES: Role[] = ['ADMINISTRADOR', 'PROFESOR', 'TECNICO', 'ESTUDIANTE', 'AUDITOR'];

export const PoliciesPage: React.FC = () => {
  const { user } = useAuth();
  const [rbac, setRbac] = useState<RbacMatrix | null>(null);
  const [abac, setAbac] = useState<AbacPolicy[]>([]);
  const [rebac, setRebac] = useState<RebacPolicy[]>([]);
  const [decision, setDecision] = useState<AuthorizationDecision | null>(null);

  const isAdmin = user?.rol === 'ADMINISTRADOR';

  const loadPolicies = async () => {
    const res = await apiFetch<{
      rbacMatrix?: RbacMatrix;
      abacPolicies?: AbacPolicy[];
      rebacPolicies?: RebacPolicy[];
    }>('/policies');
    if (res.ok) {
      if (res.data.rbacMatrix) setRbac(res.data.rbacMatrix);
      if (res.data.abacPolicies) setAbac(res.data.abacPolicies);
      if (res.data.rebacPolicies) setRebac(res.data.rebacPolicies);
    }
  };

  useEffect(() => {
    void loadPolicies();
  }, []);

  const togglePolicy = async (type: 'ABAC' | 'ReBAC', id: string, activa: boolean) => {
    setDecision(null);
    const res = await apiFetch<{ decision?: AuthorizationDecision }>('/policies', {
      method: 'PATCH',
      body: { type, id, activa },
    });
    if (res.ok) {
      await loadPolicies();
    } else if (res.data.decision) {
      setDecision(res.data.decision);
    }
  };

  const testUnauthorizedPolicyEdit = async () => {
    const res = await apiFetch<{ decision?: AuthorizationDecision }>('/policies', {
      method: 'PATCH',
      body: { type: 'ABAC', id: 'ABAC-02', activa: false },
    });
    if (res.data.decision) setDecision(res.data.decision);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Políticas de autorización: RBAC, ABAC y ReBAC (Parte 5)</h2>
          <p className="text-sm text-slate-400">
            Orden de evaluación del PDP: Autenticación/ABAC-01 → Existencia de recurso → RBAC (denegar por defecto) → ABAC contextual → ACL → ReBAC.
          </p>
        </div>
        {!isAdmin && (
          <button
            onClick={() => void testUnauthorizedPolicyEdit()}
            className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/50"
          >
            <ShieldAlert className="h-4 w-4 text-rose-400" />
            Probar modificación no autorizada (P02)
          </button>
        )}
      </div>

      <DecisionBanner decision={decision} />

      {/* Matriz RBAC */}
      {rbac && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Shield className="h-4 w-4 text-indigo-400" />
            Matriz de acceso RBAC (10 operaciones × 5 roles)
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Operación</th>
                  {ROLES.map((r) => (
                    <th key={r} className="px-2 py-2 text-center font-mono text-[11px]">
                      {r}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(Object.keys(rbac) as Operation[]).map((op) => (
                  <tr key={op}>
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-200">{op}</td>
                    {ROLES.map((role) => {
                      const cell = rbac[op][role];
                      return (
                        <td key={role} className="px-2 py-2 text-center" title={cell.justificacion}>
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold ${
                              cell.permiso === 'SI'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : cell.permiso === 'CONDICIONAL'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {cell.permiso === 'CONDICIONAL'
                              ? `COND (${cell.condicion})`
                              : cell.permiso}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Políticas ABAC y ReBAC */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="text-sm font-semibold text-slate-100">Políticas ABAC (Atributos y Contexto)</h3>
          <div className="mt-3 space-y-3">
            {abac.map((p) => (
              <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-indigo-300">
                    {p.id} · {p.nombre}
                  </span>
                  <button
                    disabled={!isAdmin}
                    onClick={() => void togglePolicy('ABAC', p.id, !p.activa)}
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      p.activa
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-800 text-slate-400'
                    } disabled:cursor-not-allowed`}
                  >
                    {p.activa ? 'ACTIVA' : 'INACTIVA'}
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate-300">{p.descripcion}</p>
                <div className="mt-1 font-mono text-[11px] text-slate-500">Atributos: {p.atributo}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="text-sm font-semibold text-slate-100">Políticas ReBAC (Relaciones Sujeto–Recurso)</h3>
          <div className="mt-3 space-y-3">
            {rebac.map((p) => (
              <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-violet-300">
                    {p.id} · {p.nombre}
                  </span>
                  <button
                    disabled={!isAdmin}
                    onClick={() => void togglePolicy('ReBAC', p.id, !p.activa)}
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      p.activa
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-800 text-slate-400'
                    } disabled:cursor-not-allowed`}
                  >
                    {p.activa ? 'ACTIVA' : 'INACTIVA'}
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate-300">{p.descripcion}</p>
                <div className="mt-1 font-mono text-[11px] text-slate-500">Relación: {p.relacion}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
