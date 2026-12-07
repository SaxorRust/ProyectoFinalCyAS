import React, { useCallback, useEffect, useState } from 'react';
import { Check, Pencil, Power, Shield, Trash2, UserPlus, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../services/api';
import {
  AuthorizationDecision,
  DirectoryUser,
  Operation,
  RbacMatrix,
  Role,
} from '../types/models';
import { DecisionBanner } from '../components/DecisionBanner';

const ROLES: Role[] = ['ADMINISTRADOR', 'PROFESOR', 'TECNICO', 'ESTUDIANTE', 'AUDITOR'];

export const UsersPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [rbacMatrix, setRbacMatrix] = useState<RbacMatrix | null>(null);
  const [selectedRole, setSelectedRole] = useState<Role>(currentUser?.rol ?? 'ESTUDIANTE');
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<AuthorizationDecision | null>(null);

  const [nombre, setNombre] = useState('');
  const [correo, setCorreo] = useState('');
  const [rol, setRol] = useState<Role>('ESTUDIANTE');
  const [departamento, setDepartamento] = useState('Ciberseguridad');

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editNombre, setEditNombre] = useState('');
  const [editDepartamento, setEditDepartamento] = useState('');
  const [editMfaHabilitado, setEditMfaHabilitado] = useState(false);

  const isAdmin = currentUser?.rol === 'ADMINISTRADOR';
  const isPrivileged =
    currentUser?.rol === 'ADMINISTRADOR' || currentUser?.rol === 'AUDITOR';

  const loadUsers = useCallback(async () => {
    setError(null);
    const res = await apiFetch<{
      users?: DirectoryUser[];
      rbacMatrix?: RbacMatrix;
      error?: string;
      decision?: AuthorizationDecision;
    }>('/users');
    if (res.ok && res.data.users) {
      setUsers(res.data.users);
      setRbacMatrix(res.data.rbacMatrix ?? null);
    } else {
      setUsers([]);
      setRbacMatrix(null);
      setError(res.data.error || 'Acceso denegado por el servidor.');
      if (res.data.decision) setDecision(res.data.decision);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setDecision(null);
    setError(null);
    const res = await apiFetch<{ user?: DirectoryUser; error?: string; decision?: AuthorizationDecision }>('/users', {
      method: 'POST',
      body: { nombre, correo, rol, departamento },
    });
    if (res.ok) {
      setNombre('');
      setCorreo('');
      await loadUsers();
    } else {
      setError(res.data.error || 'Operación denegada.');
      if (res.data.decision) setDecision(res.data.decision);
    }
  };

  const startEditing = (u: DirectoryUser) => {
    setEditingUserId(u.id);
    setEditNombre(u.nombre);
    setEditDepartamento(u.departamento);
    setEditMfaHabilitado(Boolean(u.mfaHabilitado));
    setError(null);
    setDecision(null);
  };

  const cancelEditing = () => {
    setEditingUserId(null);
  };

  const handleSaveEdit = async (userId: string) => {
    setDecision(null);
    setError(null);
    const trimmedNombre = editNombre.trim();
    const trimmedDepto = editDepartamento.trim();
    if (!trimmedNombre || !trimmedDepto) {
      setError('Nombre y departamento no pueden estar vacíos.');
      return;
    }
    const res = await apiFetch<{ error?: string; decision?: AuthorizationDecision }>(`/users/${userId}`, {
      method: 'PATCH',
      body: {
        nombre: trimmedNombre,
        departamento: trimmedDepto,
        mfaHabilitado: editMfaHabilitado,
      },
    });
    if (res.ok) {
      setEditingUserId(null);
      await loadUsers();
    } else {
      setError(res.data.error || 'Denegado.');
      if (res.data.decision) setDecision(res.data.decision);
    }
  };

  const handleToggleState = async (u: DirectoryUser) => {
    setDecision(null);
    const nextState = u.estado === 'ACTIVO' ? 'DESHABILITADO' : 'ACTIVO';
    const res = await apiFetch<{ error?: string; decision?: AuthorizationDecision }>(`/users/${u.id}`, {
      method: 'PATCH',
      body: { estado: nextState },
    });
    if (res.ok) {
      await loadUsers();
    } else {
      setError(res.data.error || 'Denegado.');
      if (res.data.decision) setDecision(res.data.decision);
    }
  };

  const handleRoleChange = async (u: DirectoryUser, newRole: Role) => {
    setDecision(null);
    const res = await apiFetch<{ error?: string; decision?: AuthorizationDecision }>(`/users/${u.id}`, {
      method: 'PATCH',
      body: { rol: newRole },
    });
    if (res.ok) {
      await loadUsers();
    } else {
      setError(res.data.error || 'Denegado.');
      if (res.data.decision) setDecision(res.data.decision);
    }
  };

  const handleDelete = async (u: DirectoryUser) => {
    setDecision(null);
    const res = await apiFetch<{ error?: string; decision?: AuthorizationDecision }>(`/users/${u.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await loadUsers();
    } else {
      setError(res.data.error || 'Denegado.');
      if (res.data.decision) setDecision(res.data.decision);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold">
          {isPrivileged
            ? 'Módulo de identidades y usuarios (Parte 3)'
            : 'Integrantes de mis grupos académicos (ReBAC-01)'}
        </h2>
        <p className="text-sm text-slate-400">
          {isPrivileged
            ? 'Registro, consulta, modificación, activación/desactivación de cuentas, asignación y consulta de roles protegida en servidor.'
            : 'Directorio acotado únicamente a tu perfil y al alumnado inscrito en tus grupos académicos, sin exponer atributos de seguridad ajenos.'}
        </p>
      </div>

      <DecisionBanner decision={decision} />

      {error && !decision && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {isAdmin && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-5"
        >
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <UserPlus className="h-4 w-4 text-indigo-400" />
            Registrar nueva identidad
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              required
              placeholder="Nombre completo"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              type="email"
              required
              placeholder="usuario@demo.buap.edu"
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
            />
            <select
              value={rol}
              onChange={(e) => setRol(e.target.value as Role)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Departamento"
              value={departamento}
              onChange={(e) => setDepartamento(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Registrar usuario
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <h3 className="text-sm font-semibold text-slate-200">
          Directorio visible para tu perfil ({currentUser?.rol})
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">Nombre / Correo</th>
                <th className="py-2 pr-3">Rol</th>
                <th className="py-2 pr-3">Departamento</th>
                {isPrivileged ? (
                  <>
                    <th className="py-2 pr-3">VLAN / Horario</th>
                    <th className="py-2 pr-3">Registro / MFA</th>
                  </>
                ) : (
                  <th className="py-2 pr-3">Grupos académicos</th>
                )}
                <th className="py-2 pr-3">Estado</th>
                {isAdmin && <th className="py-2">Acciones admin</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {users.map((u) => {
                const isEditing = isAdmin && editingUserId === u.id;
                return (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-3 font-mono text-slate-400">{u.id}</td>
                    <td className="py-2.5 pr-3">
                      {isEditing ? (
                        <input
                          type="text"
                          aria-label="Editar nombre"
                          value={editNombre}
                          onChange={(e) => setEditNombre(e.target.value)}
                          className="w-full rounded border border-indigo-500/60 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                        />
                      ) : (
                        <div className="font-medium text-slate-100">{u.nombre}</div>
                      )}
                      <div className="text-[11px] text-slate-400">{u.correo}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      {isAdmin && u.id !== currentUser?.id ? (
                        <select
                          aria-label={`Rol de ${u.nombre}`}
                          value={u.rol}
                          onChange={(e) => void handleRoleChange(u, e.target.value as Role)}
                          className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px]"
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="rounded bg-indigo-500/20 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                          {u.rol}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      {isEditing ? (
                        <input
                          type="text"
                          aria-label="Editar departamento"
                          value={editDepartamento}
                          onChange={(e) => setEditDepartamento(e.target.value)}
                          className="w-full rounded border border-indigo-500/60 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                        />
                      ) : (
                        u.departamento
                      )}
                    </td>
                    {isPrivileged ? (
                      <>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-400">
                          {typeof u.vlanAsignada === 'number' && u.horarioPermitido
                            ? `VLAN ${u.vlanAsignada} · ${u.horarioPermitido.inicio}:00–${u.horarioPermitido.fin}:00`
                            : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-[11px] text-slate-300">
                          <div className="font-mono text-slate-400">
                            {new Date(u.fechaRegistro).toLocaleDateString()}
                          </div>
                          {isEditing ? (
                            <label className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-300">
                              <input
                                type="checkbox"
                                checked={editMfaHabilitado}
                                onChange={(e) => setEditMfaHabilitado(e.target.checked)}
                              />
                              MFA activo
                            </label>
                          ) : (
                            <div className="text-[10px] text-slate-400">
                              MFA: {u.mfaHabilitado ? (u.mfaConfigurado ? 'TOTP Enrolado' : 'Pendiente QR') : 'No'}
                            </div>
                          )}
                        </td>
                      </>
                    ) : (
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-indigo-300">
                        {u.gruposAcademicos.length > 0 ? u.gruposAcademicos.join(', ') : '—'}
                      </td>
                    )}
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          u.estado === 'ACTIVO'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {u.estado}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="py-2.5">
                        <div className="flex items-center gap-2">
                          {isEditing ? (
                            <>
                              <button
                                onClick={() => void handleSaveEdit(u.id)}
                                title="Guardar cambios"
                                className="rounded border border-emerald-500/40 bg-emerald-950/40 p-1.5 text-emerald-300 hover:bg-emerald-900/50"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={cancelEditing}
                                title="Cancelar edición"
                                className="rounded border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={() => startEditing(u)}
                              title="Editar información"
                              className="rounded border border-slate-700 bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {u.id !== currentUser?.id && (
                            <button
                              onClick={() => void handleToggleState(u)}
                              title="Activar/Desactivar cuenta"
                              className="rounded border border-slate-700 bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700"
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {u.id !== currentUser?.id && (
                            <button
                              onClick={() => void handleDelete(u)}
                              title="Eliminar usuario"
                              className="rounded border border-rose-500/30 bg-rose-950/40 p-1.5 text-rose-300 hover:bg-rose-900/50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {users.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 8 : isPrivileged ? 7 : 6} className="py-6 text-center text-slate-400">
                    Sin usuarios visibles para este rol.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Consulta de permisos asociados a cada rol: visible únicamente para ADMINISTRADOR y AUDITOR */}
      {isPrivileged && rbacMatrix && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Shield className="h-4 w-4 text-indigo-400" />
                Consultar permisos asociados a cada rol (Parte 3)
              </h3>
              <p className="text-xs text-slate-400">
                Permisos vigentes en la matriz RBAC del servidor para cada uno de los cinco perfiles del laboratorio.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSelectedRole(r)}
                  className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                    selectedRole === r
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-700 bg-slate-950 text-slate-300 hover:border-indigo-500'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Operación</th>
                  <th className="py-2 pr-3">Permiso ({selectedRole})</th>
                  <th className="py-2">Justificación técnica</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(Object.keys(rbacMatrix) as Operation[]).map((op) => {
                  const cell = rbacMatrix[op][selectedRole];
                  return (
                    <tr key={op}>
                      <td className="py-2 pr-3 font-mono text-[11px] text-slate-200">{op}</td>
                      <td className="py-2 pr-3">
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
                      <td className="py-2 text-slate-300">{cell.justificacion}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
