import React, { useEffect, useState } from 'react';
import { Cpu, Lock, Power, ShieldCheck, ShieldOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../services/api';
import { AuthorizationDecision, IotDevice, Role } from '../types/models';
import { DecisionBanner } from '../components/DecisionBanner';

const ALL_ROLES: Role[] = ['ADMINISTRADOR', 'PROFESOR', 'TECNICO', 'ESTUDIANTE', 'AUDITOR'];

export const IotPage: React.FC = () => {
  const { user } = useAuth();
  const [devices, setDevices] = useState<IotDevice[]>([]);
  const [decision, setDecision] = useState<AuthorizationDecision | null>(null);
  const [horaSimulada, setHoraSimulada] = useState<number>(11);

  const isAdmin = user?.rol === 'ADMINISTRADOR';
  const isPrivileged = user?.rol === 'ADMINISTRADOR' || user?.rol === 'AUDITOR';
  const showScheduleControl = user?.rol === 'ADMINISTRADOR' || user?.rol === 'TECNICO';

  const loadDevices = async () => {
    const res = await apiFetch<{ devices?: IotDevice[] }>('/iot');
    if (res.ok && res.data.devices) setDevices(res.data.devices);
  };

  useEffect(() => {
    void loadDevices();
  }, []);

  const runAction = async (deviceId: string, iotOperacion: string, identidadId?: string) => {
    const res = await apiFetch<{ decision?: AuthorizationDecision }>(`/iot/${deviceId}/action`, {
      method: 'POST',
      body: { iotOperacion, identidadId, horaActual: horaSimulada },
    });
    if (res.data.decision) setDecision(res.data.decision);
    await loadDevices();
  };

  const toggleDeviceField = async (device: IotDevice, patch: Partial<IotDevice>) => {
    setDecision(null);
    const res = await apiFetch<{ device?: IotDevice; decision?: AuthorizationDecision }>(
      `/iot/${device.id}`,
      {
        method: 'PATCH',
        body: patch,
      }
    );
    if (res.data.decision) setDecision(res.data.decision);
    await loadDevices();
  };

  const runDisabledDeviceTest = async () => {
    const lock = devices.find((d) => d.id === 'IOT-LOCK-01');
    const wasActive = lock?.estado === 'ACTIVO';
    if (wasActive) {
      await apiFetch('/iot/IOT-LOCK-01', {
        method: 'PATCH',
        body: { estado: 'DESHABILITADO' },
      });
    }
    await runAction('IOT-LOCK-01', 'ABRIR_CERRADURA', 'usr-prof-01');
    if (wasActive) {
      await apiFetch('/iot/IOT-LOCK-01', {
        method: 'PATCH',
        body: { estado: 'ACTIVO' },
      });
      await loadDevices();
    }
  };

  const handleToggleRole = async (device: IotDevice, role: Role) => {
    const hasRole = device.rolesPermitidos.includes(role);
    const nextRoles = hasRole
      ? device.rolesPermitidos.filter((r) => r !== role)
      : ALL_ROLES.filter((r) => r === role || device.rolesPermitidos.includes(r));
    if (nextRoles.length === 0) return;
    await toggleDeviceField(device, { rolesPermitidos: nextRoles });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Dispositivos IoT autorizados — VLAN 40</h2>
          <p className="text-sm text-slate-400">
            {isPrivileged
              ? 'Cerradura electrónica, sensor de acceso y equipo de monitoreo con evaluación de permisos, horario (ABAC-03), estado y confiabilidad (ABAC-04).'
              : 'Visualizas únicamente los dispositivos IoT habilitados para tu perfil conforme al principio de mínimo privilegio.'}
          </p>
        </div>
        {showScheduleControl && (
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
        )}
      </div>

      {/* Accesos rápidos a las 5 pruebas de la Parte 7 */}
      {isAdmin && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs font-semibold text-indigo-300">
            Pruebas rápidas obligatorias (Parte 7 — los intentos denegados se auditan automáticamente)
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              onClick={() => void runAction('IOT-LOCK-01', 'ABRIR_CERRADURA', 'usr-prof-01')}
              className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-xs text-emerald-200 hover:bg-emerald-900/40"
            >
              1. Profesor abre cerradura (P09)
            </button>
            <button
              onClick={() => void runAction('IOT-LOCK-01', 'ACTIVAR_DISPOSITIVO', 'usr-stud-01')}
              className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-2.5 py-1 text-xs text-rose-200 hover:bg-rose-900/40"
            >
              2. Estudiante intenta activar cerradura
            </button>
            <button
              onClick={() => void runDisabledDeviceTest()}
              className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-2.5 py-1 text-xs text-amber-200 hover:bg-amber-900/40"
            >
              3. Dispositivo deshabilitado intenta operar
            </button>
            <button
              onClick={() => void runAction('IOT-LOCK-01', 'MODIFICAR_PERMISOS', 'usr-admin-01')}
              className="rounded-lg border border-indigo-500/40 bg-indigo-950/30 px-2.5 py-1 text-xs text-indigo-200 hover:bg-indigo-900/40"
            >
              4. Admin modifica permisos de dispositivo
            </button>
          </div>
        </div>
      )}

      <DecisionBanner decision={decision} />

      <div className="grid gap-4 lg:grid-cols-3">
        {devices.map((d) => {
          const roleAllowed = Boolean(user && d.rolesPermitidos.includes(user.rol));
          const canActivate =
            roleAllowed && d.operacionesPermitidas.includes('ACTIVAR_DISPOSITIVO');

          return (
            <div key={d.id} className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {d.tipo === 'CERRADURA_ELECTRONICA' ? (
                      <Lock className="h-5 w-5 text-amber-400" />
                    ) : (
                      <Cpu className="h-5 w-5 text-sky-400" />
                    )}
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">{d.nombre}</h3>
                      <div className="font-mono text-[11px] text-slate-400">
                        {d.id} · VLAN {d.vlanId}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      d.estado === 'ACTIVO'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {d.estado}
                  </span>
                </div>

                <div className="mt-3 space-y-1 text-xs text-slate-300">
                  <div>
                    <span className="text-slate-400">Ubicación:</span> {d.ubicacion}
                  </div>
                  <div>
                    <span className="text-slate-400">Nivel de acceso:</span> {d.nivelAcceso}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400">Confiabilidad:</span>
                    {d.confiable ? (
                      <span className="flex items-center gap-1 text-emerald-300">
                        <ShieldCheck className="h-3.5 w-3.5" /> Confiable
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-rose-300">
                        <ShieldOff className="h-3.5 w-3.5" /> No confiable
                      </span>
                    )}
                  </div>
                  {isPrivileged && (
                    <div>
                      <span className="text-slate-400">Roles permitidos:</span>{' '}
                      <span className="font-mono text-[11px] text-indigo-300">
                        {d.rolesPermitidos.join(', ')}
                      </span>
                    </div>
                  )}
                  {d.ultimoEvento && (
                    <div className="rounded bg-slate-950/70 p-2 text-[11px] text-slate-400">
                      Último evento: {d.ultimoEvento}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 space-y-2 border-t border-slate-800 pt-3">
                {roleAllowed ? (
                  <div className="flex flex-wrap gap-2">
                    {d.tipo === 'CERRADURA_ELECTRONICA' &&
                      d.operacionesPermitidas.includes('ABRIR_CERRADURA') && (
                        <button
                          onClick={() => void runAction(d.id, 'ABRIR_CERRADURA')}
                          className="flex-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                        >
                          Abrir cerradura
                        </button>
                      )}
                    {d.tipo === 'SENSOR_ACCESO' &&
                      d.operacionesPermitidas.includes('LEER_SENSOR') && (
                        <button
                          onClick={() => void runAction(d.id, 'LEER_SENSOR')}
                          className="flex-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                        >
                          Leer sensor
                        </button>
                      )}
                    {d.tipo === 'EQUIPO_MONITOREO' &&
                      d.operacionesPermitidas.includes('CONSULTAR_MONITOREO') && (
                        <button
                          onClick={() => void runAction(d.id, 'CONSULTAR_MONITOREO')}
                          className="flex-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                        >
                          Consultar monitoreo
                        </button>
                      )}
                    {canActivate && (
                      <button
                        onClick={() => void runAction(d.id, 'ACTIVAR_DISPOSITIVO')}
                        className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
                      >
                        Activar
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="text-center text-[11px] text-slate-500">
                    Solo supervisión de cumplimiento ({user?.rol})
                  </div>
                )}

                {isAdmin && (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <button
                      onClick={() =>
                        void toggleDeviceField(d, {
                          estado: d.estado === 'ACTIVO' ? 'DESHABILITADO' : 'ACTIVO',
                        })
                      }
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-300 hover:border-amber-500"
                    >
                      <Power className="h-3 w-3" />
                      {d.estado === 'ACTIVO' ? 'Deshabilitar' : 'Habilitar'}
                    </button>
                    <button
                      onClick={() => void toggleDeviceField(d, { confiable: !d.confiable })}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-300 hover:border-rose-500"
                    >
                      {d.confiable ? 'Marcar no confiable' : 'Marcar confiable'}
                    </button>
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2">
                    <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Modificar permisos por rol (Prueba 4)
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {ALL_ROLES.map((role) => {
                        const enabled = d.rolesPermitidos.includes(role);
                        return (
                          <button
                            key={role}
                            type="button"
                            onClick={() => void handleToggleRole(d, role)}
                            className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                              enabled
                                ? 'bg-indigo-600/80 text-white hover:bg-indigo-500'
                                : 'border border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500'
                            }`}
                          >
                            {role}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
