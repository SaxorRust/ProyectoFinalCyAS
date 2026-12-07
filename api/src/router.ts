import {
  IotOperation,
  Operation,
  RbacCell,
  Role,
  User,
} from './types/models';
import { evaluateAclCommunication } from './engine/aclEngine';
import { evaluateAccessRequest, evaluateIotOperation } from './engine/pdpEngine';
import { runSecurityTestSuite } from './engine/securityTests';
import { enforcePolicy, resolveIdentityFromHeaders } from './middleware/pep';
import { appendAuditEvent, getStore, resetStore } from './store/memoryStore';
import { DEMO_MFA_CODE } from './store/seedData';
import {
  hashPassword,
  sanitizeText,
  signSessionToken,
  toPublicUser,
  verifyPassword,
} from './utils/security';

export interface ApiRequest {
  method: string;
  path: string; // ej. "/users", "/users/usr-01"
  query: Record<string, string>;
  headers: Record<string, string | undefined>;
  body: Record<string, unknown> | null;
}

export interface ApiResponse {
  status: number;
  body: unknown;
}

const VALID_ROLES: Role[] = ['ADMINISTRADOR', 'PROFESOR', 'TECNICO', 'ESTUDIANTE', 'AUDITOR'];
const VALID_OPERATIONS: Operation[] = [
  'CONSULTAR_USUARIOS',
  'CREAR_USUARIOS',
  'MODIFICAR_USUARIOS',
  'ELIMINAR_USUARIOS',
  'CONSULTAR_RECURSOS',
  'MODIFICAR_RECURSOS',
  'AUTORIZAR_SOLICITUDES',
  'CONSULTAR_AUDITORIA',
  'MODIFICAR_POLITICAS',
  'ADMINISTRAR_DISPOSITIVOS',
];
const VALID_RESOURCE_TYPES = [
  'SERVICIO_ACADEMICO',
  'EQUIPO_COMPUTO',
  'SERVIDOR',
  'DISPOSITIVO_RED',
  'APLICACION',
] as const;
const VALID_CLASSIFICATIONS = ['ACADEMICO', 'PUBLICO', 'RESTRINGIDO', 'CRITICO'] as const;
const VALID_PROTOCOLS = ['TCP', 'UDP', 'ICMP', 'ANY'] as const;
function isValidEmail(email: string): boolean {
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || !domain || /\s/.test(email)) return false;
  const dotIdx = domain.indexOf('.');
  return dotIdx > 0 && dotIdx < domain.length - 1 && !domain.includes('..');
}

function json(status: number, body: unknown): ApiResponse {
  return { status, body };
}

export async function handleApiRequest(req: ApiRequest): Promise<ApiResponse> {
  const method = req.method.toUpperCase();
  const path = req.path.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const store = getStore();

  // -------------------------------------------------------------------------
  // Salud del servicio (público)
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/health') {
    return json(200, {
      ok: true,
      service: 'CyAS Access Control Platform API',
      version: '1.0.0',
      entraIdSupported: true,
      timestamp: new Date().toISOString(),
    });
  }

  // -------------------------------------------------------------------------
  // Autenticación (Parte 6)
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/auth/profiles') {
    return json(200, {
      profiles: store.users.map((u) => ({
        id: u.id,
        nombre: u.nombre,
        correo: u.correo,
        rol: u.rol,
        departamento: u.departamento,
        estado: u.estado,
        mfaHabilitado: u.mfaHabilitado,
      })),
      demoHint: {
        passwordDemo: 'LabDemo#2026',
        mfaCodeDemo: DEMO_MFA_CODE,
        nota: 'Credenciales exclusivamente ficticias de prueba académica.',
      },
    });
  }

  if (method === 'POST' && path === '/auth/login') {
    const correo = sanitizeText(req.body?.correo, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const mfaCode = sanitizeText(req.body?.mfaCode, 12);

    const user = store.users.find((u) => u.correo.toLowerCase() === correo);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      appendAuditEvent({
        identidad: correo || 'DESCONOCIDO',
        rol: 'ANONIMO',
        recurso: 'SISTEMA',
        operacion: 'INICIO_SESION',
        resultado: 'DENEGADO',
        motivo: 'Credenciales inválidas en intento de inicio de sesión.',
        reglaId: 'AUTH-INVALID-CREDENTIALS',
        tipoEvento: 'ACCESO_DENEGADO',
      });
      return json(401, {
        error: 'Credenciales inválidas.',
        reglaId: 'AUTH-INVALID-CREDENTIALS',
      });
    }

    if (user.estado !== 'ACTIVO') {
      appendAuditEvent({
        identidad: `${user.id} (${user.nombre})`,
        rol: user.rol,
        recurso: 'SISTEMA',
        operacion: 'INICIO_SESION',
        resultado: 'DENEGADO',
        motivo: `Cuenta deshabilitada (${user.correo}). Bloqueado por ABAC-01.`,
        reglaId: 'ABAC-01-DISABLED',
        tipoEvento: 'ACCESO_DENEGADO',
      });
      return json(403, {
        error: 'La cuenta se encuentra DESHABILITADA. Contacte al administrador.',
        reglaId: 'ABAC-01-DISABLED',
      });
    }

    if (user.mfaHabilitado) {
      if (!mfaCode) {
        return json(200, {
          mfaRequired: true,
          message: 'Se requiere verificación de segundo factor (MFA) para completar la autenticación.',
          mfaDemoCode: DEMO_MFA_CODE,
        });
      }
      if (mfaCode !== DEMO_MFA_CODE) {
        appendAuditEvent({
          identidad: `${user.id} (${user.nombre})`,
          rol: user.rol,
          recurso: 'SISTEMA',
          operacion: 'INICIO_SESION',
          resultado: 'DENEGADO',
          motivo: 'Código MFA incorrecto; autenticación incompleta.',
          reglaId: 'AUTH-MFA-FAILED',
          tipoEvento: 'ACCESO_DENEGADO',
        });
        return json(401, {
          error: 'Código MFA incorrecto. Autenticación denegada.',
          reglaId: 'AUTH-MFA-FAILED',
        });
      }
    }

    const token = signSessionToken({
      userId: user.id,
      rol: user.rol,
      correo: user.correo,
      nombre: user.nombre,
      mfaVerificado: user.mfaHabilitado,
      proveedor: 'LOCAL_FIRMADO',
    });

    appendAuditEvent({
      identidad: `${user.id} (${user.nombre})`,
      rol: user.rol,
      recurso: 'SISTEMA',
      operacion: 'INICIO_SESION',
      resultado: 'PERMITIDO',
      motivo: user.mfaHabilitado
        ? 'Inicio de sesión exitoso con verificación MFA.'
        : 'Inicio de sesión exitoso (perfil sin MFA obligatorio).',
      reglaId: user.mfaHabilitado ? 'AUTH-MFA-OK' : 'AUTH-OK',
      tipoEvento: 'INICIO_SESION',
    });

    return json(200, {
      token,
      user: toPublicUser(user),
      mfaVerificado: user.mfaHabilitado,
      proveedor: 'LOCAL_FIRMADO',
    });
  }

  if (method === 'POST' && path === '/auth/logout') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (auth.user) {
      appendAuditEvent({
        identidad: `${auth.user.id} (${auth.user.nombre})`,
        rol: auth.user.rol,
        recurso: 'SISTEMA',
        operacion: 'CIERRE_SESION',
        resultado: 'PERMITIDO',
        motivo: 'El usuario cerró su sesión activamente.',
        reglaId: 'AUTH-LOGOUT',
        tipoEvento: 'CIERRE_SESION',
      });
    }
    return json(200, { ok: true });
  }

  if (method === 'GET' && path === '/auth/me') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || !auth.session) {
      return json(401, { error: 'No autenticado.' });
    }
    return json(200, {
      user: toPublicUser(auth.user),
      session: auth.session,
    });
  }

  // -------------------------------------------------------------------------
  // Panel Principal (Dashboard)
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/dashboard') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión requerida.' });
    }
    const canViewGlobalAudit =
      auth.user.rol === 'ADMINISTRADOR' || auth.user.rol === 'AUDITOR';
    const visibleAudit = canViewGlobalAudit
      ? store.auditLog
      : store.auditLog.filter((e) => e.identidad.startsWith(`${auth.user!.id} `));
    const allowedCount = visibleAudit.filter((e) => e.resultado === 'PERMITIDO').length;
    const deniedCount = visibleAudit.filter((e) => e.resultado === 'DENEGADO').length;
    return json(200, {
      summary: {
        totalUsers: store.users.length,
        activeUsers: store.users.filter((u) => u.estado === 'ACTIVO').length,
        totalResources: store.resources.length,
        totalIotDevices: store.iotDevices.length,
        activeIotDevices: store.iotDevices.filter((d) => d.estado === 'ACTIVO').length,
        totalVlans: store.vlans.length,
        totalAclRules: store.aclRules.length,
        totalAuditEvents: visibleAudit.length,
        allowedEvents: allowedCount,
        deniedEvents: deniedCount,
      },
      recentEvents: visibleAudit.slice(0, 6),
    });
  }

  // -------------------------------------------------------------------------
  // Módulo de Identidades (Parte 3)
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/users') {
    const check = enforcePolicy({
      headers: req.headers,
      recursoId: 'USUARIOS',
      operacion: 'CONSULTAR_USUARIOS',
      recordAudit: false,
    });
    if (!check.allowed || !check.auth.user) {
      return json(check.statusCode, { error: check.decision.motivo, decision: check.decision });
    }
    const current = check.auth.user;
    let visibleUsers = store.users;
    if (current.rol === 'ESTUDIANTE') {
      visibleUsers = store.users.filter((u) => u.id === current.id);
    } else if (current.rol === 'PROFESOR') {
      visibleUsers = store.users.filter(
        (u) =>
          u.id === current.id ||
          u.gruposAcademicos.some((g) => current.gruposAcademicos.includes(g))
      );
    }
    return json(200, {
      users: visibleUsers.map(toPublicUser),
      rbacMatrix: store.rbacMatrix,
    });
  }

  if (method === 'POST' && path === '/users') {
    const check = enforcePolicy({
      headers: req.headers,
      recursoId: 'USUARIOS',
      operacion: 'CREAR_USUARIOS',
    });
    if (!check.allowed || !check.auth.user) {
      return json(check.statusCode, { error: check.decision.motivo, decision: check.decision });
    }

    const nombre = sanitizeText(req.body?.nombre, 100);
    const correo = sanitizeText(req.body?.correo, 120).toLowerCase();
    const rol = sanitizeText(req.body?.rol, 30) as Role;
    const departamento = sanitizeText(req.body?.departamento, 60);

    if (!nombre || !isValidEmail(correo) || !VALID_ROLES.includes(rol) || !departamento) {
      return json(400, { error: 'Datos de usuario inválidos o incompletos.' });
    }
    if (store.users.some((u) => u.correo.toLowerCase() === correo)) {
      return json(409, { error: 'Ya existe una cuenta registrada con ese correo.' });
    }

    const vlanMap: Record<Role, number> = {
      ADMINISTRADOR: 10,
      AUDITOR: 10,
      PROFESOR: 20,
      ESTUDIANTE: 30,
      TECNICO: 50,
    };

    const newUser: User = {
      id: `usr-${Date.now().toString(36)}`,
      nombre,
      correo,
      rol,
      departamento,
      estado: 'ACTIVO',
      fechaRegistro: new Date().toISOString(),
      horarioPermitido: rol === 'TECNICO' ? { inicio: 8, fin: 18 } : { inicio: 7, fin: 21 },
      gruposAcademicos: Array.isArray(req.body?.gruposAcademicos)
        ? (req.body!.gruposAcademicos as string[]).map((g) => sanitizeText(g, 40)).filter(Boolean)
        : [],
      equiposAsignados: Array.isArray(req.body?.equiposAsignados)
        ? (req.body!.equiposAsignados as string[]).map((e) => sanitizeText(e, 40)).filter(Boolean)
        : [],
      vlanAsignada: vlanMap[rol],
      mfaHabilitado: Boolean(req.body?.mfaHabilitado),
      passwordHash: hashPassword('LabDemo#2026'),
    };
    store.users.push(newUser);

    appendAuditEvent({
      identidad: `${check.auth.user.id} (${check.auth.user.nombre})`,
      rol: check.auth.user.rol,
      recurso: newUser.id,
      operacion: 'CREAR_USUARIOS',
      resultado: 'PERMITIDO',
      motivo: `Usuario '${newUser.nombre}' creado con rol ${newUser.rol}.`,
      reglaId: 'PDP-ALLOW',
      tipoEvento: 'MODIFICACION_ROLES',
    });

    return json(201, { user: toPublicUser(newUser) });
  }

  if (method === 'PATCH' && path.startsWith('/users/')) {
    const targetId = path.split('/')[2];
    const check = enforcePolicy({
      headers: req.headers,
      recursoId: 'USUARIOS',
      operacion: 'MODIFICAR_USUARIOS',
    });
    if (!check.allowed || !check.auth.user) {
      return json(check.statusCode, { error: check.decision.motivo, decision: check.decision });
    }

    const user = store.users.find((u) => u.id === targetId);
    if (!user) {
      return json(404, { error: 'Usuario no encontrado.' });
    }

    const isSelf = user.id === check.auth.user.id;
    if (isSelf && req.body?.estado === 'DESHABILITADO') {
      return json(400, {
        error: 'No puedes deshabilitar tu propia cuenta administrativa activa.',
      });
    }
    if (
      isSelf &&
      typeof req.body?.rol === 'string' &&
      VALID_ROLES.includes(req.body.rol as Role) &&
      req.body.rol !== 'ADMINISTRADOR'
    ) {
      return json(400, {
        error: 'No puedes degradar el rol de tu propia cuenta administrativa activa.',
      });
    }

    if (typeof req.body?.nombre === 'string' && sanitizeText(req.body.nombre)) {
      user.nombre = sanitizeText(req.body.nombre, 100);
    }
    if (typeof req.body?.departamento === 'string' && sanitizeText(req.body.departamento)) {
      user.departamento = sanitizeText(req.body.departamento, 60);
    }
    if (req.body?.estado === 'ACTIVO' || req.body?.estado === 'DESHABILITADO') {
      user.estado = req.body.estado;
    }
    if (typeof req.body?.rol === 'string' && VALID_ROLES.includes(req.body.rol as Role)) {
      user.rol = req.body.rol as Role;
    }
    if (typeof req.body?.mfaHabilitado === 'boolean') {
      user.mfaHabilitado = req.body.mfaHabilitado;
    }

    appendAuditEvent({
      identidad: `${check.auth.user.id} (${check.auth.user.nombre})`,
      rol: check.auth.user.rol,
      recurso: user.id,
      operacion: 'MODIFICAR_USUARIOS',
      resultado: 'PERMITIDO',
      motivo: `Identidad '${user.nombre}' actualizada (rol=${user.rol}, estado=${user.estado}).`,
      reglaId: 'PDP-ALLOW',
      tipoEvento: 'MODIFICACION_ROLES',
    });

    return json(200, { user: toPublicUser(user) });
  }

  if (method === 'DELETE' && path.startsWith('/users/')) {
    const targetId = path.split('/')[2];
    const check = enforcePolicy({
      headers: req.headers,
      recursoId: 'USUARIOS',
      operacion: 'ELIMINAR_USUARIOS',
    });
    if (!check.allowed || !check.auth.user) {
      return json(check.statusCode, { error: check.decision.motivo, decision: check.decision });
    }
    const idx = store.users.findIndex((u) => u.id === targetId);
    if (idx === -1) return json(404, { error: 'Usuario no encontrado.' });
    if (store.users[idx].id === check.auth.user.id) {
      return json(400, { error: 'No puedes eliminar tu propia cuenta administrativa activa.' });
    }
    const [removed] = store.users.splice(idx, 1);
    appendAuditEvent({
      identidad: `${check.auth.user.id} (${check.auth.user.nombre})`,
      rol: check.auth.user.rol,
      recurso: removed.id,
      operacion: 'ELIMINAR_USUARIOS',
      resultado: 'PERMITIDO',
      motivo: `Usuario '${removed.nombre}' eliminado por administrador.`,
      reglaId: 'PDP-ALLOW',
      tipoEvento: 'MODIFICACION_ROLES',
    });
    return json(200, { ok: true, deletedId: removed.id });
  }

  // -------------------------------------------------------------------------
  // Módulo de Recursos (RF03)
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/resources') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    return json(200, { resources: store.resources });
  }

  if (method === 'POST' && path === '/resources') {
    const check = enforcePolicy({
      headers: req.headers,
      recursoId: 'RECURSOS',
      operacion: 'MODIFICAR_RECURSOS',
    });
    if (!check.allowed || !check.auth.user) {
      return json(check.statusCode, { error: check.decision.motivo, decision: check.decision });
    }
    if (check.auth.user.rol !== 'ADMINISTRADOR') {
      return json(403, { error: 'Solo el administrador puede registrar nuevos recursos globales.' });
    }
    const nombre = sanitizeText(req.body?.nombre, 100);
    const departamento = sanitizeText(req.body?.departamento, 60);
    const rawTipo = sanitizeText(req.body?.tipo, 30);
    const rawClasificacion = sanitizeText(req.body?.clasificacion, 30);
    const rawVlan = req.body?.vlanId;
    const vlanId =
      rawVlan === undefined || rawVlan === null || rawVlan === ''
        ? 50
        : Number(rawVlan);
    const descripcion = sanitizeText(req.body?.descripcion, 220);

    if (!nombre || !departamento) {
      return json(400, { error: 'Nombre y departamento son obligatorios.' });
    }
    if (
      rawTipo &&
      !VALID_RESOURCE_TYPES.includes(rawTipo as (typeof VALID_RESOURCE_TYPES)[number])
    ) {
      return json(400, { error: 'Tipo de recurso inválido.' });
    }
    if (
      rawClasificacion &&
      !VALID_CLASSIFICATIONS.includes(
        rawClasificacion as (typeof VALID_CLASSIFICATIONS)[number]
      )
    ) {
      return json(400, { error: 'Clasificación de recurso inválida.' });
    }
    if (!Number.isInteger(vlanId) || vlanId <= 0) {
      return json(400, { error: 'vlanId debe ser un entero positivo.' });
    }

    const tipo = (rawTipo || 'SERVICIO_ACADEMICO') as (typeof VALID_RESOURCE_TYPES)[number];
    const clasificacion = (rawClasificacion || 'ACADEMICO') as (typeof VALID_CLASSIFICATIONS)[number];

    const created = {
      id: `RES-${Date.now().toString(36).toUpperCase()}`,
      nombre,
      tipo,
      departamento,
      clasificacion,
      vlanId,
      grupoAcademicoId: sanitizeText(req.body?.grupoAcademicoId, 40) || undefined,
      tecnicoAsignadoId: sanitizeText(req.body?.tecnicoAsignadoId, 40) || undefined,
      estado: 'ACTIVO' as const,
      descripcion: descripcion || 'Recurso protegido registrado en el laboratorio.',
    };
    store.resources.push(created);
    return json(201, { resource: created });
  }

  if (method === 'PATCH' && path.startsWith('/resources/')) {
    const resourceId = path.split('/')[2];
    const horaSimulada = typeof req.body?.horaActual === 'number' ? req.body.horaActual : undefined;
    const check = enforcePolicy({
      headers: req.headers,
      recursoId: resourceId,
      operacion: 'MODIFICAR_RECURSOS',
      contexto: { horaActual: horaSimulada },
    });
    if (!check.allowed || !check.auth.user) {
      return json(check.statusCode, { error: check.decision.motivo, decision: check.decision });
    }
    const resource = store.resources.find((r) => r.id === resourceId);
    if (!resource) return json(404, { error: 'Recurso no encontrado.' });
    if (req.body?.estado === 'ACTIVO' || req.body?.estado === 'MANTENIMIENTO' || req.body?.estado === 'INACTIVO') {
      resource.estado = req.body.estado;
    }
    if (typeof req.body?.descripcion === 'string' && sanitizeText(req.body.descripcion)) {
      resource.descripcion = sanitizeText(req.body.descripcion, 220);
    }
    return json(200, { resource, decision: check.decision });
  }

  // -------------------------------------------------------------------------
  // Políticas RBAC, ABAC y ReBAC (Parte 5 / RF04)
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/policies') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    return json(200, {
      rbacMatrix: store.rbacMatrix,
      abacPolicies: store.abacPolicies,
      rebacPolicies: store.rebacPolicies,
    });
  }

  if (method === 'PATCH' && path === '/policies') {
    const check = enforcePolicy({
      headers: req.headers,
      recursoId: 'POLITICAS',
      operacion: 'MODIFICAR_POLITICAS',
    });
    if (!check.allowed || !check.auth.user) {
      return json(check.statusCode, { error: check.decision.motivo, decision: check.decision });
    }

    const type = sanitizeText(req.body?.type, 20);
    if (type === 'ABAC') {
      const id = sanitizeText(req.body?.id, 30);
      const policy = store.abacPolicies.find((p) => p.id === id);
      if (!policy) return json(404, { error: 'Política ABAC no encontrada.' });
      if (typeof req.body?.activa === 'boolean') policy.activa = req.body.activa;
      appendAuditEvent({
        identidad: `${check.auth.user.id} (${check.auth.user.nombre})`,
        rol: check.auth.user.rol,
        recurso: policy.id,
        operacion: 'MODIFICAR_POLITICAS',
        resultado: 'PERMITIDO',
        motivo: `Política ${policy.id} (${policy.nombre}) actualizada a activa=${policy.activa}.`,
        reglaId: 'PDP-ALLOW',
        tipoEvento: 'MODIFICACION_POLITICAS',
      });
      return json(200, { policy });
    }

    if (type === 'ReBAC') {
      const id = sanitizeText(req.body?.id, 30);
      const policy = store.rebacPolicies.find((p) => p.id === id);
      if (!policy) return json(404, { error: 'Política ReBAC no encontrada.' });
      if (typeof req.body?.activa === 'boolean') policy.activa = req.body.activa;
      appendAuditEvent({
        identidad: `${check.auth.user.id} (${check.auth.user.nombre})`,
        rol: check.auth.user.rol,
        recurso: policy.id,
        operacion: 'MODIFICAR_POLITICAS',
        resultado: 'PERMITIDO',
        motivo: `Política ${policy.id} (${policy.nombre}) actualizada a activa=${policy.activa}.`,
        reglaId: 'PDP-ALLOW',
        tipoEvento: 'MODIFICACION_POLITICAS',
      });
      return json(200, { policy });
    }

    if (type === 'RBAC') {
      const operacion = sanitizeText(req.body?.operacion, 40) as Operation;
      const rol = sanitizeText(req.body?.rol, 30) as Role;
      const permiso = sanitizeText(req.body?.permiso, 20) as RbacCell['permiso'];
      if (
        !VALID_OPERATIONS.includes(operacion) ||
        !VALID_ROLES.includes(rol) ||
        !Object.hasOwn(store.rbacMatrix, operacion) ||
        !Object.hasOwn(store.rbacMatrix[operacion], rol)
      ) {
        return json(400, { error: 'Celda RBAC inválida.' });
      }
      if (!['SI', 'NO', 'CONDICIONAL'].includes(permiso)) {
        return json(400, { error: 'Nivel de permiso inválido.' });
      }
      store.rbacMatrix[operacion][rol].permiso = permiso;
      appendAuditEvent({
        identidad: `${check.auth.user.id} (${check.auth.user.nombre})`,
        rol: check.auth.user.rol,
        recurso: `RBAC:${operacion}:${rol}`,
        operacion: 'MODIFICAR_POLITICAS',
        resultado: 'PERMITIDO',
        motivo: `Matriz RBAC actualizada: ${rol} -> ${operacion} = ${permiso}.`,
        reglaId: 'PDP-ALLOW',
        tipoEvento: 'MODIFICACION_POLITICAS',
      });
      return json(200, { cell: store.rbacMatrix[operacion][rol] });
    }

    return json(400, { error: 'Tipo de política no reconocido.' });
  }

  // -------------------------------------------------------------------------
  // Motor de Autorización / Simulador de Solicitudes (Parte 4 / RF05-RF06)
  // -------------------------------------------------------------------------
  if (method === 'POST' && path === '/evaluate') {
    const auth = resolveIdentityFromHeaders(req.headers);
    const simularAnonimo = Boolean(req.body?.simularAnonimo);

    // Si no está autenticado y no pide simulación anónima explícita, igual el PDP lo denegará y auditará
    const requestedIdentity = simularAnonimo
      ? null
      : typeof req.body?.identidadId === 'string' && auth.user?.rol === 'ADMINISTRADOR'
      ? sanitizeText(req.body.identidadId, 60)
      : auth.user?.id ?? null;

    const recursoId = sanitizeText(req.body?.recursoId, 60);
    const operacion = sanitizeText(req.body?.operacion, 40) as Operation;

    if (!recursoId || !operacion) {
      return json(400, { error: 'recursoId y operacion son obligatorios.' });
    }

    const decision = evaluateAccessRequest({
      identidadId: requestedIdentity,
      recursoId,
      operacion,
      timestamp: typeof req.body?.timestamp === 'string' ? req.body.timestamp : new Date().toISOString(),
      contexto: (req.body?.contexto as Record<string, unknown>) || {},
    });

    return json(200, { decision });
  }

  // -------------------------------------------------------------------------
  // Simulación de Dispositivos IoT (Parte 7 / RF09)
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/iot') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    return json(200, { devices: store.iotDevices });
  }

  if (method === 'POST' && path.startsWith('/iot/') && path.endsWith('/action')) {
    const deviceId = path.split('/')[2];
    const auth = resolveIdentityFromHeaders(req.headers);
    const iotOperacion = sanitizeText(req.body?.iotOperacion, 40) as IotOperation;
    if (!iotOperacion) {
      return json(400, { error: 'iotOperacion es obligatoria.' });
    }

    const horaActual =
      typeof req.body?.horaActual === 'number' && !Number.isNaN(req.body.horaActual)
        ? req.body.horaActual
        : undefined;

    // Admin puede simular como otro usuario para pruebas en vivo; el resto siempre usa su propia identidad
    const identidadId =
      auth.user?.rol === 'ADMINISTRADOR' && typeof req.body?.identidadId === 'string'
        ? sanitizeText(req.body.identidadId, 60)
        : auth.user?.id ?? null;

    const decision = evaluateIotOperation({
      identidadId,
      deviceId,
      iotOperacion,
      horaActual,
    });
    const statusCode =
      decision.decision === 'PERMITIDO' ? 200 : !auth.user ? 401 : 403;
    return json(statusCode, { decision });
  }

  if (method === 'PATCH' && path.startsWith('/iot/')) {
    const deviceId = path.split('/')[2];
    const check = enforcePolicy({
      headers: req.headers,
      recursoId: deviceId,
      operacion: 'ADMINISTRAR_DISPOSITIVOS',
    });
    if (!check.allowed || !check.auth.user) {
      return json(check.statusCode, { error: check.decision.motivo, decision: check.decision });
    }
    const device = store.iotDevices.find((d) => d.id === deviceId);
    if (!device) return json(404, { error: 'Dispositivo IoT no encontrado.' });

    if (req.body?.estado === 'ACTIVO' || req.body?.estado === 'DESHABILITADO') {
      device.estado = req.body.estado;
    }
    if (typeof req.body?.confiable === 'boolean') {
      device.confiable = req.body.confiable;
    }
    if (Array.isArray(req.body?.rolesPermitidos)) {
      if (check.auth.user.rol !== 'ADMINISTRADOR') {
        return json(403, { error: 'Solo el administrador puede modificar roles permitidos de un dispositivo IoT.' });
      }
      device.rolesPermitidos = (req.body.rolesPermitidos as string[]).filter((r): r is Role =>
        VALID_ROLES.includes(r as Role)
      );
    }

    appendAuditEvent({
      identidad: `${check.auth.user.id} (${check.auth.user.nombre})`,
      rol: check.auth.user.rol,
      recurso: device.id,
      operacion: 'ADMINISTRAR_DISPOSITIVOS',
      resultado: 'PERMITIDO',
      motivo: `Dispositivo '${device.nombre}' actualizado (estado=${device.estado}, confiable=${device.confiable}).`,
      reglaId: 'PDP-ALLOW',
      tipoEvento: 'MODIFICACION_DISPOSITIVOS',
    });

    return json(200, { device });
  }

  // -------------------------------------------------------------------------
  // Segmentación de Red y ACL (Parte 8 / RF10)
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/network') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    return json(200, {
      vlans: store.vlans,
      aclRules: store.aclRules,
    });
  }

  if (method === 'POST' && path === '/network/simulate') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    const rawOrigen = req.body?.origenVlan;
    const rawDestino = req.body?.destinoVlan;
    const origenVlan =
      typeof rawOrigen === 'number' || (typeof rawOrigen === 'string' && rawOrigen.trim() !== '')
        ? Number(rawOrigen)
        : Number.NaN;
    const destinoVlan =
      typeof rawDestino === 'number' || (typeof rawDestino === 'string' && rawDestino.trim() !== '')
        ? Number(rawDestino)
        : Number.NaN;
    const puerto = sanitizeText(req.body?.puerto, 20) || '443';
    const rawProtocolo = sanitizeText(req.body?.protocolo, 10) || 'TCP';

    if (!Number.isInteger(origenVlan) || !Number.isInteger(destinoVlan)) {
      return json(400, { error: 'origenVlan y destinoVlan deben ser enteros.' });
    }
    if (!VALID_PROTOCOLS.includes(rawProtocolo as (typeof VALID_PROTOCOLS)[number])) {
      return json(400, {
        error: 'Protocolo inválido. Valores permitidos: TCP, UDP, ICMP, ANY.',
      });
    }
    const protocolo = rawProtocolo as (typeof VALID_PROTOCOLS)[number];

    const result = evaluateAclCommunication({ origenVlan, destinoVlan, puerto, protocolo });
    appendAuditEvent({
      identidad: `${auth.user.id} (${auth.user.nombre})`,
      rol: auth.user.rol,
      recurso: `VLAN-${origenVlan}->VLAN-${destinoVlan}:${puerto}`,
      operacion: 'SIMULAR_ACL',
      resultado: result.permitido ? 'PERMITIDO' : 'DENEGADO',
      motivo: result.motivo,
      reglaId: result.reglaId,
      tipoEvento: result.permitido ? 'ACCESO_PERMITIDO' : 'ACCESO_DENEGADO',
    });

    return json(200, { result });
  }

  // -------------------------------------------------------------------------
  // Módulo de Auditoría (Parte 9 / RF07-RF08-RF12) — Inmutable (solo-anexar)
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/audit') {
    const check = enforcePolicy({
      headers: req.headers,
      recursoId: 'AUDITORIA',
      operacion: 'CONSULTAR_AUDITORIA',
      recordAudit: false,
    });
    if (!check.allowed) {
      return json(check.statusCode, { error: check.decision.motivo, decision: check.decision });
    }

    let events = store.auditLog;
    const { usuario, recurso, resultado, tipoEvento, rol, busqueda, fechaDesde, fechaHasta } = req.query;

    if (usuario) {
      const q = sanitizeText(usuario, 120).toLowerCase();
      if (q) events = events.filter((e) => e.identidad.toLowerCase().includes(q));
    }
    if (recurso) {
      const q = sanitizeText(recurso, 120).toLowerCase();
      if (q) events = events.filter((e) => e.recurso.toLowerCase().includes(q));
    }
    if (rol) {
      const normalizedRole = sanitizeText(rol, 30).toUpperCase();
      if (VALID_ROLES.includes(normalizedRole as Role) || normalizedRole === 'ANONIMO') {
        events = events.filter((e) => e.rol === normalizedRole);
      }
    }
    if (resultado === 'PERMITIDO' || resultado === 'DENEGADO') {
      events = events.filter((e) => e.resultado === resultado);
    }
    if (tipoEvento) {
      events = events.filter((e) => e.tipoEvento === tipoEvento);
    }
    if (busqueda) {
      const q = sanitizeText(busqueda, 120).toLowerCase();
      if (q) {
        events = events.filter(
          (e) =>
            e.reglaId.toLowerCase().includes(q) ||
            e.operacion.toLowerCase().includes(q) ||
            e.motivo.toLowerCase().includes(q)
        );
      }
    }
    if (fechaDesde) {
      const fromIso =
        fechaDesde.length === 10 && !fechaDesde.includes('T')
          ? `${fechaDesde}T00:00:00.000Z`
          : fechaDesde;
      events = events.filter((e) => e.timestamp >= fromIso);
    }
    if (fechaHasta) {
      const toIso =
        fechaHasta.length === 10 && !fechaHasta.includes('T')
          ? `${fechaHasta}T23:59:59.999Z`
          : fechaHasta;
      events = events.filter((e) => e.timestamp <= toIso);
    }

    return json(200, { events, total: events.length, totalUnfiltered: store.auditLog.length });
  }

  // Protección estricta de inmutabilidad de la bitácora (P06 / Amenaza A05)
  if ((method === 'DELETE' || method === 'PUT' || method === 'PATCH') && path.startsWith('/audit')) {
    const auth = resolveIdentityFromHeaders(req.headers);
    appendAuditEvent({
      identidad: auth.user ? `${auth.user.id} (${auth.user.nombre})` : 'ANONIMO',
      rol: auth.user?.rol ?? 'ANONIMO',
      recurso: 'AUDITORIA',
      operacion: `${method}_AUDITORIA`,
      resultado: 'DENEGADO',
      motivo: 'La bitácora de auditoría es estrictamente solo-anexar (inmutable). Intento de alteración/borrado bloqueado.',
      reglaId: 'AUDIT-IMMUTABLE',
      tipoEvento: 'INTENTO_ADMIN_NO_AUTORIZADO',
    });
    return json(403, {
      error: 'Operación denegada: los registros de auditoría son inmutables (solo-anexar) y no pueden modificarse ni eliminarse.',
      reglaId: 'AUDIT-IMMUTABLE',
    });
  }

  // -------------------------------------------------------------------------
  // Pruebas de Seguridad (Parte 10 / RF11)
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/tests') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    const results = runSecurityTestSuite();
    return json(200, {
      total: results.length,
      passed: results.filter((r) => r.exito).length,
      failed: results.filter((r) => !r.exito).length,
      results,
    });
  }

  // -------------------------------------------------------------------------
  // Reinicio de datos de demostración (Solo Administrador)
  // -------------------------------------------------------------------------
  if (method === 'POST' && path === '/reset') {
    const check = enforcePolicy({
      headers: req.headers,
      recursoId: 'SISTEMA',
      operacion: 'MODIFICAR_POLITICAS',
    });
    if (!check.allowed || check.auth.user?.rol !== 'ADMINISTRADOR') {
      return json(403, { error: 'Solo el administrador puede reiniciar los datos de demostración.' });
    }
    resetStore();
    return json(200, { ok: true, message: 'Datos de laboratorio restaurados al estado inicial.' });
  }

  return json(404, { error: `Ruta no encontrada: ${method} ${path}` });
}
