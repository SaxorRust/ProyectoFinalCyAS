import React, { useState } from 'react';
import {
  BadgeCheck,
  Building2,
  Calendar,
  Check,
  Clock,
  Copy,
  Fingerprint,
  KeyRound,
  Mail,
  Network,
  Shield,
  ShieldCheck,
  Smartphone,
  Users,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../services/api';
import { PublicUser } from '../types/models';
import { QrCodeSvg } from '../components/QrCodeSvg';

interface TotpSetupData {
  otpauthUri: string;
  manualKey: string;
  issuer: string;
  periodSeconds: number;
}

export const ProfilePage: React.FC = () => {
  const { user, session, permissions, mfaVerificado, proveedor, updateUser } = useAuth();
  const [setupData, setSetupData] = useState<TotpSetupData | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  if (!user) return null;

  const startTotpSetup = async () => {
    setStatusMsg(null);
    setBusy(true);
    const res = await apiFetch<TotpSetupData & { error?: string }>('/profile/mfa/setup', {
      method: 'POST',
      body: {},
    });
    setBusy(false);
    if (res.ok && res.data.otpauthUri) {
      setSetupData(res.data);
      setTotpCode('');
    } else {
      setStatusMsg({ type: 'err', text: res.data.error || 'No se pudo iniciar la configuración TOTP.' });
    }
  };

  const confirmTotpSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setBusy(true);
    const res = await apiFetch<{ ok?: boolean; user?: PublicUser; error?: string }>(
      '/profile/mfa/confirm',
      {
        method: 'POST',
        body: { code: totpCode.trim() },
      }
    );
    setBusy(false);
    if (res.ok && res.data.user) {
      updateUser(res.data.user);
      setSetupData(null);
      setTotpCode('');
      setStatusMsg({
        type: 'ok',
        text: 'Autenticador TOTP (RFC 6238) configurado y verificado correctamente.',
      });
    } else {
      setStatusMsg({
        type: 'err',
        text: res.data.error || 'Código TOTP inválido. Intenta nuevamente.',
      });
    }
  };

  const handleCopyKey = async (key: string) => {
    try {
      await navigator.clipboard.writeText(key.replace(/\s+/g, ''));
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // Portapapeles no disponible
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold">Mi perfil e identidad digital</h2>
        <p className="text-sm text-slate-400">
          Información verificada de tu cuenta, grupo académico, atributos contextuales (ABAC/ReBAC), estado de sesión y permisos efectivos.
        </p>
      </div>

      {/* Tarjeta principal de identidad */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600/20 text-lg font-bold text-indigo-300 ring-1 ring-indigo-500/40">
              {user.nombre
                .split(' ')
                .slice(0, 2)
                .map((part) => part.charAt(0).toUpperCase())
                .join('')}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold text-slate-100">{user.nombre}</h3>
                <span className="rounded-md bg-indigo-500/20 px-2.5 py-0.5 font-mono text-xs font-semibold text-indigo-300">
                  {user.rol}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    user.estado === 'ACTIVO'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {user.estado}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-mono text-slate-300">
                  <Fingerprint className="h-3.5 w-3.5 text-indigo-400" />
                  ID: {user.id}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-sky-400" />
                  {user.correo}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-2.5 text-xs">
            <div className="text-[10px] uppercase tracking-wide text-slate-400">
              Autenticación de sesión
            </div>
            <div className="mt-1 flex items-center gap-1.5 font-semibold text-emerald-300">
              <BadgeCheck className="h-4 w-4" />
              {mfaVerificado ? 'MFA TOTP verificado' : 'Sesión autenticada'}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
              Proveedor: {proveedor}
            </div>
          </div>
        </div>

        {/* Atributos detallados de identidad y contexto */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Building2 className="h-4 w-4 text-indigo-400" />
              Departamento
            </div>
            <div className="mt-1.5 text-sm font-semibold text-slate-100">{user.departamento}</div>
            <div className="mt-1 text-[11px] text-slate-500">Atributo ABAC-02</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Network className="h-4 w-4 text-sky-400" />
              Segmento de red asignado
            </div>
            <div className="mt-1.5 font-mono text-sm font-semibold text-slate-100">
              VLAN {user.vlanAsignada}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Segmentación ABAC-04 / ACL</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Clock className="h-4 w-4 text-amber-400" />
              Horario autorizado
            </div>
            <div className="mt-1.5 font-mono text-sm font-semibold text-slate-100">
              {String(user.horarioPermitido.inicio).padStart(2, '0')}:00 –{' '}
              {String(user.horarioPermitido.fin).padStart(2, '0')}:00
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Ventana horaria ABAC-03</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Calendar className="h-4 w-4 text-emerald-400" />
              Fecha de registro
            </div>
            <div className="mt-1.5 text-sm font-semibold text-slate-100">
              {new Date(user.fechaRegistro).toLocaleDateString()}
            </div>
            {session && (
              <div className="mt-1 text-[11px] text-slate-500">
                Sesión expira: {new Date(session.exp * 1000).toLocaleTimeString()}
              </div>
            )}
          </div>
        </div>

        {/* Relaciones ReBAC: Grupos académicos y Equipos asignados */}
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Users className="h-4 w-4 text-indigo-400" />
              Grupos académicos asignados (ReBAC-01)
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {user.gruposAcademicos.length > 0 ? (
                user.gruposAcademicos.map((group) => (
                  <span
                    key={group}
                    className="rounded-lg border border-indigo-500/40 bg-indigo-950/50 px-3 py-1 font-mono text-xs font-semibold text-indigo-200"
                  >
                    {group}
                  </span>
                ))
              ) : (
                <span className="text-xs text-slate-500">Sin grupos académicos asignados</span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Wrench className="h-4 w-4 text-amber-400" />
              Equipos y dispositivos asignados (ReBAC-02)
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {user.equiposAsignados.length > 0 ? (
                user.equiposAsignados.map((eq) => (
                  <span
                    key={eq}
                    className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-1 font-mono text-xs font-semibold text-amber-200"
                  >
                    {eq}
                  </span>
                ))
              ) : (
                <span className="text-xs text-slate-500">Sin equipos asignados para mantenimiento</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Seguridad de cuenta y MFA TOTP RFC 6238 */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <KeyRound className="h-4 w-4 text-indigo-400" />
              Segundo factor de autenticación (TOTP RFC 6238)
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Estado actual:{' '}
              <span className="font-semibold text-slate-200">
                {user.mfaHabilitado
                  ? user.mfaConfigurado
                    ? 'Habilitado y enrolado en autenticador'
                    : 'Habilitado (pendiente de vinculación QR)'
                  : 'Deshabilitado (opcional para tu rol)'}
              </span>
            </p>
          </div>

          {!setupData && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void startTotpSetup()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-950/50 px-3.5 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-900/50 disabled:opacity-50"
            >
              <Smartphone className="h-4 w-4" />
              {user.mfaConfigurado ? 'Rotar autenticador TOTP' : 'Configurar autenticador TOTP'}
            </button>
          )}
        </div>

        {statusMsg && (
          <div
            className={`mt-4 rounded-xl border p-3 text-xs ${
              statusMsg.type === 'ok'
                ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {setupData && (
          <div className="mt-4 grid gap-6 rounded-xl border border-indigo-500/40 bg-slate-950/70 p-5 md:grid-cols-2">
            <div className="flex flex-col items-center justify-center">
              <QrCodeSvg value={setupData.otpauthUri} size={184} />
              <div className="mt-3 w-full rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-center">
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span>Clave manual Base32:</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyKey(setupData.manualKey)}
                    className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200"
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
                <div className="mt-1 break-all font-mono text-xs text-indigo-200">
                  {setupData.manualKey}
                </div>
              </div>
            </div>

            <form onSubmit={confirmTotpSetup} className="flex flex-col justify-center space-y-4">
              <div>
                <h4 className="text-sm font-semibold text-slate-100">
                  Confirma tu aplicación autenticadora
                </h4>
                <p className="mt-1 text-xs text-slate-400">
                  Escanea el código QR con Microsoft Authenticator, Google Authenticator o Authy e ingresa el código dinámico de 6 dígitos para activar el nuevo secreto TOTP.
                </p>
              </div>
              <div>
                <label
                  htmlFor="profile-totp-code"
                  className="block text-xs font-medium text-slate-300"
                >
                  Código de verificación (6 dígitos)
                </label>
                <input
                  id="profile-totp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  placeholder="000000"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="mt-1 w-full rounded-lg border border-indigo-500/50 bg-slate-950 px-3 py-2 text-center font-mono text-base tracking-[0.35em] focus:outline-none"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  Confirmar y activar TOTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSetupData(null);
                    setTotpCode('');
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-slate-300 hover:bg-slate-700"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* Permisos efectivos del propio rol (sin exponer la matriz de otros perfiles) */}
      {permissions.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Shield className="h-4 w-4 text-indigo-400" />
            Mis permisos efectivos ({user.rol})
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Alcance autorizado únicamente para tu perfil conforme al principio de mínimo privilegio.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Operación</th>
                  <th className="py-2 pr-3">Estado</th>
                  <th className="py-2">Alcance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {permissions.map((perm) => (
                  <tr key={perm.operacion}>
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-200">
                      {perm.operacion}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${
                          perm.permiso === 'SI'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : perm.permiso === 'CONDICIONAL'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {perm.permiso === 'SI' && <ShieldCheck className="h-3 w-3" />}
                        {perm.permiso === 'CONDICIONAL'
                          ? `CONDICIONAL (${perm.condicion})`
                          : perm.permiso}
                      </span>
                    </td>
                    <td className="py-2 text-slate-300">{perm.justificacion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
