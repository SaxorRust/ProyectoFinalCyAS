import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, ShieldCheck, AlertTriangle, Cloud } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../services/api';
import { PublicUser, Role } from '../types/models';

interface DemoProfile {
  id: string;
  nombre: string;
  correo: string;
  rol: Role;
  departamento: string;
  estado: 'ACTIVO' | 'DESHABILITADO';
  mfaHabilitado: boolean;
}

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const [profiles, setProfiles] = useState<DemoProfile[]>([]);
  const [correo, setCorreo] = useState('admin.lab@demo.buap.edu');
  const [password, setPassword] = useState('LabDemo#2026');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaHint, setMfaHint] = useState('482910');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void apiFetch<{
      profiles?: DemoProfile[];
      demoHint?: { mfaCodeDemo: string };
    }>('/auth/profiles', { skipAuth: true }).then((res) => {
      if (res.ok && res.data.profiles) {
        setProfiles(res.data.profiles);
        if (res.data.demoHint?.mfaCodeDemo) {
          setMfaHint(res.data.demoHint.mfaCodeDemo);
        }
      }
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const res = await apiFetch<{
      mfaRequired?: boolean;
      mfaDemoCode?: string;
      token?: string;
      user?: PublicUser;
      mfaVerificado?: boolean;
      proveedor?: string;
      error?: string;
    }>('/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: { correo, password, mfaCode: mfaRequired ? mfaCode : undefined },
    });

    setSubmitting(false);

    if (!res.ok) {
      setError(res.data.error || 'No se pudo iniciar sesión.');
      return;
    }

    if (res.data.mfaRequired) {
      setMfaRequired(true);
      if (res.data.mfaDemoCode) setMfaHint(res.data.mfaDemoCode);
      return;
    }

    if (res.data.token && res.data.user) {
      login(
        res.data.user,
        res.data.token,
        Boolean(res.data.mfaVerificado),
        res.data.proveedor || 'LOCAL_FIRMADO'
      );
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-400 ring-1 ring-indigo-500/40">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Plataforma Integral de Control de Acceso
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            BUAP · Facultad de Ciencias de la Computación · Control y Acceso de Sistemas (Microsoft Azure)
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-5">
          {/* Formulario de autenticación + MFA */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 lg:col-span-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Lock className="h-5 w-5 text-indigo-400" />
              Inicio de sesión y verificación MFA
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Las credenciales se validan con hash SHA-256 en el servidor (/api) y emiten un token firmado HMAC-SHA256.
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Correo de cuenta de prueba
                </label>
                <input
                  type="email"
                  required
                  value={correo}
                  onChange={(e) => {
                    setCorreo(e.target.value);
                    setMfaRequired(false);
                    setMfaCode('');
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Contraseña ficticia de laboratorio
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {mfaRequired && (
                <div className="rounded-xl border border-indigo-500/40 bg-indigo-950/30 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
                    <KeyRound className="h-4 w-4" />
                    Segundo factor requerido (MFA simulado)
                  </div>
                  <p className="mt-1 text-xs text-slate-300">
                    Ingresa el código TOTP de prueba para completar la autenticación:{' '}
                    <code className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-indigo-300">
                      {mfaHint}
                    </code>
                  </p>
                  <input
                    type="text"
                    required
                    placeholder="Código de 6 dígitos"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    className="mt-2 w-full rounded-lg border border-indigo-500/50 bg-slate-950 px-3 py-2 font-mono text-sm tracking-widest focus:outline-none"
                  />
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 p-3 text-sm text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {submitting
                  ? 'Validando en servidor...'
                  : mfaRequired
                  ? 'Verificar código MFA y entrar'
                  : 'Iniciar sesión'}
              </button>
            </form>

            {/* Enlace opcional Microsoft Entra ID */}
            <div className="mt-5 border-t border-slate-800 pt-4">
              <a
                href="/.auth/login/aad"
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
              >
                <Cloud className="h-4 w-4 text-sky-400" />
                Iniciar con Microsoft Entra ID (Azure App Service / Easy Auth)
              </a>
              <p className="mt-2 text-[11px] text-slate-400">
                Nota (Parte 6): En suscripciones <em>Azure for Students</em> con tenant institucional restringido (HTTP 401 en Entra ID), las pruebas multi-rol y MFA se demuestran mediante el proveedor firmado local sin credenciales reales.
              </p>
            </div>
          </div>

          {/* Selector rápido de cuentas de prueba */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 lg:col-span-2">
            <h3 className="text-sm font-semibold text-slate-200">
              Cuentas ficticias de prueba (5 perfiles + cuenta inactiva)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Haz clic en un perfil para rellenar el correo. Contraseña común de prueba:{' '}
              <code className="text-indigo-300">LabDemo#2026</code>
            </p>
            <div className="mt-4 space-y-2">
              {profiles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setCorreo(p.correo);
                    setPassword('LabDemo#2026');
                    setMfaRequired(false);
                    setMfaCode('');
                    setError(null);
                  }}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    correo === p.correo
                      ? 'border-indigo-500 bg-indigo-950/40'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">{p.nombre}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        p.estado === 'ACTIVO'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {p.estado}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-mono">{p.rol}</span>
                    <span>{p.mfaHabilitado ? 'MFA activo' : 'Sin MFA'}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
