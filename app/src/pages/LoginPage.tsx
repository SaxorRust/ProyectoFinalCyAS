import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Cloud,
  Copy,
  KeyRound,
  Lock,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../services/api';
import { PublicUser, RolePermissionItem } from '../types/models';
import { QrCodeSvg } from '../components/QrCodeSvg';

interface MfaStepState {
  challengeToken: string;
  enrollmentRequired: boolean;
  otpauthUri?: string;
  manualKey?: string;
  message: string;
}

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const [correo, setCorreo] = useState('');
  const [password, setPassword] = useState('');
  const [mfaStep, setMfaStep] = useState<MfaStepState | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [copiedKey, setCopiedKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const resetMfaStep = () => {
    setMfaStep(null);
    setMfaCode('');
    setCopiedKey(false);
    setError(null);
  };

  const handleCopyManualKey = async (key: string) => {
    try {
      await navigator.clipboard.writeText(key.replace(/\s+/g, ''));
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // Portapapeles no disponible en contexto sin HTTPS
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const payload = mfaStep
      ? {
          challengeToken: mfaStep.challengeToken,
          mfaCode: mfaCode.trim(),
        }
      : {
          correo: correo.trim(),
          password,
        };

    const res = await apiFetch<{
      mfaRequired?: boolean;
      mfaEnrollmentRequired?: boolean;
      challengeToken?: string;
      otpauthUri?: string;
      manualKey?: string;
      message?: string;
      token?: string;
      user?: PublicUser;
      mfaVerificado?: boolean;
      proveedor?: string;
      permissions?: RolePermissionItem[];
      error?: string;
      reglaId?: string;
    }>('/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: payload,
    });

    setSubmitting(false);

    if (!res.ok) {
      if (res.data.reglaId === 'AUTH-MFA-CHALLENGE-EXPIRED') {
        setMfaStep(null);
        setMfaCode('');
      }
      setError(res.data.error || 'No se pudo completar la autenticación.');
      return;
    }

    if (res.data.mfaRequired && res.data.challengeToken) {
      // Limpiar la contraseña en memoria/DOM al avanzar al paso de verificación TOTP
      setPassword('');
      setMfaCode('');
      setMfaStep({
        challengeToken: res.data.challengeToken,
        enrollmentRequired: Boolean(res.data.mfaEnrollmentRequired),
        otpauthUri: res.data.otpauthUri,
        manualKey: res.data.manualKey,
        message:
          res.data.message ||
          'Ingresa el código TOTP de 6 dígitos generado por tu aplicación autenticadora.',
      });
      return;
    }

    if (res.data.token && res.data.user) {
      setPassword('');
      setMfaCode('');
      login(
        res.data.user,
        res.data.token,
        Boolean(res.data.mfaVerificado),
        res.data.proveedor || 'LOCAL_FIRMADO',
        res.data.permissions
      );
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10 text-slate-100">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-400 ring-1 ring-indigo-500/40">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            Plataforma de Control de Acceso
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            BUAP · Facultad de Ciencias de la Computación · Acceso autenticado
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-xl">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            {mfaStep ? (
              <>
                <KeyRound className="h-5 w-5 text-indigo-400" />
                Verificación en dos pasos (TOTP)
              </>
            ) : (
              <>
                <Lock className="h-5 w-5 text-indigo-400" />
                Iniciar sesión
              </>
            )}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {mfaStep
              ? mfaStep.message
              : 'Ingresa tus credenciales institucionales autorizadas para acceder a la plataforma.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" autoComplete="on">
            {!mfaStep ? (
              <>
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Correo institucional
                  </label>
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="nombre.usuario@demo.buap.edu"
                    value={correo}
                    onChange={(e) => setCorreo(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Contraseña
                  </label>
                  <input
                    id="login-password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    placeholder="Ingresa tu contraseña"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </>
            ) : (
              <div className="space-y-4">
                {mfaStep.enrollmentRequired && mfaStep.otpauthUri && (
                  <div className="rounded-xl border border-indigo-500/40 bg-indigo-950/30 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
                      <Smartphone className="h-4 w-4" />
                      Vinculación inicial de autenticador (RFC 6238)
                    </div>
                    <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] text-slate-300">
                      <li>Abre Microsoft Authenticator, Google Authenticator o Authy.</li>
                      <li>Escanea este código QR (solo se muestra en el primer acceso).</li>
                      <li>Captura el código dinámico de 6 dígitos generado por tu app.</li>
                    </ol>

                    <div className="mt-3 flex justify-center">
                      <QrCodeSvg value={mfaStep.otpauthUri} size={176} />
                    </div>

                    {mfaStep.manualKey && (
                      <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                          <span>Clave manual (si no puedes escanear el QR):</span>
                          <button
                            type="button"
                            onClick={() => void handleCopyManualKey(mfaStep.manualKey!)}
                            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-indigo-300 hover:border-indigo-500"
                          >
                            {copiedKey ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-400" /> Copiada
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" /> Copiar
                              </>
                            )}
                          </button>
                        </div>
                        <div className="mt-1 break-all font-mono text-xs tracking-wider text-indigo-200">
                          {mfaStep.manualKey}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="login-totp"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Código TOTP de 6 dígitos
                  </label>
                  <input
                    id="login-totp"
                    name="one-time-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    placeholder="000000"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="mt-1 w-full rounded-lg border border-indigo-500/50 bg-slate-950 px-3 py-2.5 text-center font-mono text-lg tracking-[0.4em] text-slate-100 placeholder:text-slate-600 focus:border-indigo-400 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={resetMfaStep}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Usar otra cuenta
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200"
              >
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
                ? 'Validando credenciales...'
                : mfaStep
                ? 'Verificar código TOTP y entrar'
                : 'Continuar'}
            </button>
          </form>

          {!mfaStep && (
            <div className="mt-5 border-t border-slate-800 pt-4">
              <a
                href="/.auth/login/aad"
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
              >
                <Cloud className="h-4 w-4 text-sky-400" />
                Iniciar con Microsoft Entra ID
              </a>
            </div>
          )}
        </div>

        <p className="mt-4 text-center text-[11px] text-slate-500">
          Acceso restringido a personal y alumnado autorizado. Toda actividad es auditada.
        </p>
      </div>
    </div>
  );
};
