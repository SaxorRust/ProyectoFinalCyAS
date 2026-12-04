import React, { useEffect, useState } from 'react';
import { ShieldAlert, UserPlus, Power, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../services/api';
import { AuthorizationDecision, PublicUser, Role } from '../types/models';
import { DecisionBanner } from '../components/DecisionBanner';

const ROLES: Role[] = ['ADMINISTRADOR', 'PROFESOR', 'TECNICO', 'ESTUDIANTE', 'AUDITOR'];

export const UsersPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<AuthorizationDecision | null>(null);

  const [nombre, setNombre] = useState('');
  const [correo, setCorreo] = useState('');
  const [rol, setRol] = useState<Role>('ESTUDIANTE');
  const [departamento, setDepartamento] = useState('Ciberseguridad');

  const isAdmin = currentUser?.rol === 'ADMINISTRADOR';

  const loadUsers = async () => {
    setError(null);
    const res = await apiFetch<{ users?: PublicUser[]; error?: string; decision?: AuthorizationDecision }>('/users');
    if (res.ok && res.data.users) {
      setUsers(res.data.users);
    } else {
      setUsers([]);
      setError(res.data.error || 'Acceso denegado por el servidor.');
      if (res.data.decision) setDecision(res.data.decision);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setDecision(null);
    setError(null);
    const res = await apiFetch<{ user?: PublicUser; error?: string; decision?: AuthorizationDecision }>('/users', {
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

  const handleToggleState = async (u: PublicUser) => {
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

  const handleRoleChange = async (u: PublicUser, newRole: Role) => {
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

  const handleDelete = async (u: PublicUser) => {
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

  const handleEscalationTest = async () => {
    if (!currentUser) return;
    setError(null);
    const res = await apiFetch<{ error?: string; decision?: AuthorizationDecision }>(
      `/users/${currentUser.id}`,
      {
        method: 'PATCH',
        body: { rol: 'ADMINISTRADOR' },
      }
    );
    if (res.data.decision) setDecision(res.data.decision);
    if (!res.ok) setError(res.data.error || 'Escalamiento bloqueado por el servidor.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Módulo de identidades y usuarios (Parte 3)</h2>
          <p className="text-sm text-slate-400">
            Registro, consulta, modificación, activación/desactivación de cuentas y asignación de roles protegida en servidor.
          </p>
        </div>
        {!isAdmin && (
          <button
            onClick={() => void handleEscalationTest()}
            className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/50"
          >
            <ShieldAlert className="h-4 w-4 text-rose-400" />
            Probar escalamiento de privilegios (P14)
          </button>
        )}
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
        <h3 className="text-sm font-semibold text-slate-200">Directorio visible para tu perfil ({currentUser?.rol})</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">Nombre / Correo</th>
                <th className="py-2 pr-3">Rol</th>
                <th className="py-2 pr-3">Departamento</th>
                <th className="py-2 pr-3">VLAN / Horario</th>
                <th className="py-2 pr-3">Estado</th>
                {isAdmin && <th className="py-2">Acciones admin</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-3 font-mono text-slate-400">{u.id}</td>
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-slate-100">{u.nombre}</div>
                    <div className="text-[11px] text-slate-400">{u.correo}</div>
                  </td>
                  <td className="py-2.5 pr-3">
                    {isAdmin ? (
                      <select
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
                  <td className="py-2.5 pr-3">{u.departamento}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-400">
                    VLAN {u.vlanAsignada} · {u.horarioPermitido.inicio}:00–{u.horarioPermitido.fin}:00
                  </td>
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
                        <button
                          onClick={() => void handleToggleState(u)}
                          title="Activar/Desactivar cuenta"
                          className="rounded border border-slate-700 bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700"
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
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
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    Sin usuarios visibles para este rol.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
