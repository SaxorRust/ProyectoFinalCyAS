import React from 'react';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { AuthorizationDecision } from '../types/models';

export const DecisionBanner: React.FC<{ decision: AuthorizationDecision | null }> = ({ decision }) => {
  if (!decision) return null;
  const allowed = decision.decision === 'PERMITIDO';

  return (
    <div
      className={`rounded-xl border p-4 ${
        allowed
          ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-100'
          : 'border-rose-500/40 bg-rose-950/40 text-rose-100'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-base">
          {allowed ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-400" />
          ) : (
            <ShieldAlert className="h-5 w-5 text-rose-400" />
          )}
          <span>DECISIÓN: {decision.decision}</span>
        </div>
        <span className="rounded-md bg-slate-900/70 px-2.5 py-1 font-mono text-xs text-slate-200">
          Regla: {decision.reglaId}
        </span>
      </div>
      <p className="mt-2 text-sm opacity-95">{decision.motivo}</p>

      {decision.capas?.length > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {decision.capas.map((c, idx) => (
            <div
              key={`${c.capa}-${idx}`}
              className="rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-xs"
            >
              <div className="flex items-center justify-between font-semibold">
                <span>{c.capa}</span>
                <span
                  className={
                    c.estado === 'APROBADO' ? 'text-emerald-400' : 'text-rose-400'
                  }
                >
                  {c.estado}
                </span>
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-400">{c.reglaId}</div>
              <p className="mt-1 text-slate-300">{c.detalle}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
