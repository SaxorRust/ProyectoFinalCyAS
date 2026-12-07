import {
  IotDevice,
  IotOperation,
  Operation,
  RbacCell,
  Resource,
  Role,
  User,
} from './types/models';
import { evaluateAclCommunication } from './engine/aclEngine';
import { evaluateAccessRequest, evaluateIotOperation } from './engine/pdpEngine';
import { runSecurityTestSuite } from './engine/securityTests';
import { enforcePolicy, resolveIdentityFromHeaders } from './middleware/pep';
import { appendAuditEvent, getStore, resetStore } from './store/memoryStore';
import { resolveSeedPassword } from './store/seedData';
import {
  hashPassword,
  sanitizeText,
  signMfaChallengeToken,
  signSessionToken,
  toPublicUser,
  verifyMfaChallengeToken,
  verifyPassword,
} from './utils/security';
import {
  buildOtpAuthUri,
  formatManualKey,
  generateTotpSecret,
  verifyTotp,
} from './utils/totp';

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

const TOTP_ISSUER = 'CyAS BUAP';
const MAX_LOGIN_FAILURES = 10;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;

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

function isPrivilegedSecurityRole(role: Role): boolean {
  return role === 'ADMINISTRADOR' || role === 'AUDITOR';
}

function getOwnRolePermissions(role: Role): Array<{
  operacion: Operation;
  permiso: RbacCell['permiso'];
  condicion?: string;
  justificacion: string;
}> {
  const store = getStore();
  return VALID_OPERATIONS.map((op) => {
    const cell = store.rbacMatrix[op][role];
    return {
      operacion: op,
      permiso: cell.permiso,
      condicion: cell.condicion,
      justificacion: cell.justificacion,
    };
  });
}

function getVisibleResourcesForUser(
  user: User
): Array<Omit<Resource, 'tecnicoAsignadoId'> & { tecnicoAsignadoId?: string; puedeModificar: boolean }> {
  const store = getStore();
  if (isPrivilegedSecurityRole(user.rol)) {
    return store.resources.map((r) => ({
      ...r,
      puedeModificar: user.rol === 'ADMINISTRADOR',
    }));
  }

  if (user.rol === 'PROFESOR') {
    return store.resources
      .filter((r) => {
        if (r.clasificacion === 'CRITICO' || r.clasificacion === 'RESTRINGIDO') return false;
        if (r.grupoAcademicoId) {
          return user.gruposAcademicos.includes(r.grupoAcademicoId);
        }
        return r.departamento === user.departamento;
      })
      .map((r) => {
        const { tecnicoAsignadoId: _hidden, ...safe } = r;
        const puedeModificar =
          r.tipo === 'SERVICIO_ACADEMICO' &&
          r.clasificacion === 'ACADEMICO' &&
          Boolean(r.grupoAcademicoId && user.gruposAcademicos.includes(r.grupoAcademicoId));
        return { ...safe, puedeModificar };
      });
  }

  if (user.rol === 'TECNICO') {
    return store.resources
      .filter(
        (r) =>
          r.clasificacion !== 'CRITICO' &&
          (r.tecnicoAsignadoId === user.id || user.equiposAsignados.includes(r.id))
      )
      .map((r) => ({ ...r, puedeModificar: true }));
  }

  // ESTUDIANTE: únicamente recursos académicos/públicos de su departamento y grupo
  return store.resources
    .filter((r) => {
      if (r.clasificacion === 'CRITICO' || r.clasificacion === 'RESTRINGIDO') return false;
      if (r.departamento !== user.departamento) return false;
      if (r.grupoAcademicoId && !user.gruposAcademicos.includes(r.grupoAcademicoId)) return false;
      return true;
    })
    .map((r) => {
      const { tecnicoAsignadoId: _hidden, ...safe } = r;
      return { ...safe, puedeModificar: false };
    });
}

function getVisibleIotDevicesForUser(user: User): Array<Partial<IotDevice> & Pick<IotDevice, 'id' | 'nombre' | 'tipo' | 'ubicacion' | 'estado' | 'confiable' | 'nivelAcceso' | 'vlanId' | 'operacionesPermitidas'>> | null {
  const store = getStore();
  if (isPrivilegedSecurityRole(user.rol)) {
    return store.iotDevices;
  }
  if (user.rol === 'TECNICO') {
    return store.iotDevices
      .filter((d) => d.tecnicoAsignadoId === user.id || user.equiposAsignados.includes(d.id))
      .map((d) => ({
        ...d,
        rolesPermitidos: [user.rol],
      }));
  }
  if (user.rol === 'PROFESOR') {
    return store.iotDevices
      .filter((d) => d.rolesPermitidos.includes('PROFESOR'))
      .map((d) => ({
        id: d.id,
        nombre: d.nombre,
        tipo: d.tipo,
        ubicacion: d.ubicacion,
        estado: d.estado,
        confiable: d.confiable,
        nivelAcceso: d.nivelAcceso,
        vlanId: d.vlanId,
        rolesPermitidos: ['PROFESOR'] as Role[],
        operacionesPermitidas: d.operacionesPermitidas.filter((op) => op !== 'MODIFICAR_PERMISOS'),
        ultimoEvento: d.ultimoEvento?.includes(user.nombre)
          ? d.ultimoEvento
          : 'Estado operativo disponible',
      }));
  }
  return null;
}

function checkLoginRateLimit(key: string): boolean {
  const store = getStore();
  const now = Date.now();
  const bucket = store.loginAttempts[key];
  if (!bucket || bucket.resetAt <= now) {
    return false;
  }
  return bucket.count >= MAX_LOGIN_FAILURES;
}

function recordLoginFailure(key: string): void {
  const store = getStore();
  const now = Date.now();
  const bucket = store.loginAttempts[key];
  if (!bucket || bucket.resetAt <= now) {
    store.loginAttempts[key] = { count: 1, resetAt: now + LOGIN_WINDOW_MS };
  } else {
    bucket.count += 1;
  }
}

function clearLoginFailures(key: string): void {
  const store = getStore();
  delete store.loginAttempts[key];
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
      version: '1.1.0',
      entraIdSupported: true,
      totpStandard: 'RFC-6238',
      timestamp: new Date().toISOString(),
    });
  }

  // -------------------------------------------------------------------------
  // Autenticación y MFA TOTP RFC 6238 (Parte 6)
  // -------------------------------------------------------------------------
  // Por seguridad (OWASP A07 - prevención de enumeración de usuarios y fuga de credenciales),
  // este endpoint está deshabilitado por defecto y jamás expone contraseñas ni códigos MFA.
  if (method === 'GET' && path === '/auth/profiles') {
    if (process.env.ALLOW_PUBLIC_DEMO_PROFILES !== 'true') {
      return json(404, { error: 'Ruta no encontrada: GET /auth/profiles' });
    }
    return json(200, {
      profiles: store.users.map((u) => ({
        rol: u.rol,
        departamento: u.departamento,
        mfaHabilitado: u.mfaHabilitado,
      })),
    });
  }

  // Sonda de sesión no intrusiva para SPA (evita errores 401 en consola al cargar sin sesión)
  if (method === 'GET' && path === '/auth/session') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || !auth.session || auth.user.estado !== 'ACTIVO') {
      return json(200, {
        authenticated: false,
        user: null,
        session: null,
      });
    }
    return json(200, {
      authenticated: true,
      user: toPublicUser(auth.user),
      session: auth.session,
      permissions: getOwnRolePermissions(auth.user.rol),
    });
  }

  if (method === 'POST' && path === '/auth/login') {
    const challengeToken = sanitizeText(req.body?.challengeToken, 400);
    const mfaCode = sanitizeText(req.body?.mfaCode, 12);

    let user: User | undefined;
    let rateKey: string;

    if (challengeToken) {
      const challenge = verifyMfaChallengeToken(challengeToken);
      if (!challenge) {
        return json(401, {
          error: 'El reto de verificación MFA expiró o es inválido. Inicia sesión nuevamente.',
          reglaId: 'AUTH-MFA-CHALLENGE-EXPIRED',
        });
      }
      user = store.users.find((u) => u.id === challenge.userId);
      if (!user) {
        return json(401, {
          error: 'Credenciales inválidas.',
          reglaId: 'AUTH-INVALID-CREDENTIALS',
        });
      }
      rateKey = user.correo.toLowerCase();
      if (checkLoginRateLimit(rateKey)) {
        return json(429, {
          error: 'Demasiados intentos fallidos. Espera unos minutos antes de reintentar.',
          reglaId: 'AUTH-RATE-LIMITED',
        });
      }
    } else {
      const correo = sanitizeText(req.body?.correo, 120).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      rateKey = correo || 'anon';

      if (checkLoginRateLimit(rateKey)) {
        appendAuditEvent({
          identidad: correo || 'DESCONOCIDO',
          rol: 'ANONIMO',
          recurso: 'SISTEMA',
          operacion: 'INICIO_SESION',
          resultado: 'DENEGADO',
          motivo: 'Límite temporal de intentos fallidos alcanzado (protección contra fuerza bruta).',
          reglaId: 'AUTH-RATE-LIMITED',
          tipoEvento: 'ACCESO_DENEGADO',
        });
        return json(429, {
          error: 'Demasiados intentos fallidos. Espera unos minutos antes de reintentar.',
          reglaId: 'AUTH-RATE-LIMITED',
        });
      }

      user = store.users.find((u) => u.correo.toLowerCase() === correo);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        recordLoginFailure(rateKey);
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
      if (!user.mfaSecret) {
        user.mfaSecret = generateTotpSecret();
        user.mfaConfigurado = false;
      }

      if (!mfaCode) {
        const needsEnrollment = !user.mfaConfigurado;
        const nextChallenge = signMfaChallengeToken(
          user.id,
          needsEnrollment ? 'MFA_ENROLL' : 'MFA_LOGIN'
        );

        if (needsEnrollment) {
          return json(200, {
            mfaRequired: true,
            mfaEnrollmentRequired: true,
            challengeToken: nextChallenge,
            otpauthUri: buildOtpAuthUri({
              issuer: TOTP_ISSUER,
              accountName: user.correo,
              secret: user.mfaSecret,
            }),
            manualKey: formatManualKey(user.mfaSecret),
            issuer: TOTP_ISSUER,
            periodSeconds: 30,
            message:
              'Primer acceso con MFA: vincula tu aplicación autenticadora TOTP (Microsoft/Google Authenticator) escaneando el código QR e ingresa el código de 6 dígitos.',
          });
        }

        return json(200, {
          mfaRequired: true,
          mfaEnrollmentRequired: false,
          challengeToken: nextChallenge,
          periodSeconds: 30,
          message:
            'Se requiere verificación de segundo factor (TOTP RFC 6238). Ingresa el código de 6 dígitos de tu autenticador.',
        });
      }

      const verification = verifyTotp(user.mfaSecret, mfaCode, {
        lastUsedStep: user.lastTotpStep,
      });

      if (!verification.valid) {
        recordLoginFailure(rateKey);
        const reglaId = verification.replayed ? 'AUTH-MFA-REPLAY' : 'AUTH-MFA-FAILED';
        const motivo = verification.replayed
          ? 'Código TOTP ya utilizado en la ventana actual (protección anti-replay).'
          : 'Código TOTP (RFC 6238) incorrecto o expirado; autenticación incompleta.';
        appendAuditEvent({
          identidad: `${user.id} (${user.nombre})`,
          rol: user.rol,
          recurso: 'SISTEMA',
          operacion: 'INICIO_SESION',
          resultado: 'DENEGADO',
          motivo,
          reglaId,
          tipoEvento: 'ACCESO_DENEGADO',
        });
        return json(401, {
          error: verification.replayed
            ? 'Este código TOTP ya fue utilizado. Espera al siguiente código de 6 dígitos.'
            : 'Código TOTP incorrecto o expirado. Autenticación denegada.',
          reglaId,
        });
      }

      user.mfaConfigurado = true;
      if (verification.step !== null) {
        user.lastTotpStep = verification.step;
      }
    }

    clearLoginFailures(rateKey);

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
        ? 'Inicio de sesión exitoso con verificación TOTP (RFC 6238).'
        : 'Inicio de sesión exitoso (perfil sin MFA obligatorio).',
      reglaId: user.mfaHabilitado ? 'AUTH-MFA-OK' : 'AUTH-OK',
      tipoEvento: 'INICIO_SESION',
    });

    return json(200, {
      token,
      user: toPublicUser(user),
      mfaVerificado: user.mfaHabilitado,
      proveedor: 'LOCAL_FIRMADO',
      permissions: getOwnRolePermissions(user.rol),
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
      permissions: getOwnRolePermissions(auth.user.rol),
    });
  }

  // -------------------------------------------------------------------------
  // Gestión de perfil propio y enrolamiento/rotación TOTP
  // -------------------------------------------------------------------------
  if (method === 'POST' && path === '/profile/mfa/setup') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    const pendingSecret = generateTotpSecret();
    auth.user.pendingMfaSecret = pendingSecret;
    return json(200, {
      otpauthUri: buildOtpAuthUri({
        issuer: TOTP_ISSUER,
        accountName: auth.user.correo,
        secret: pendingSecret,
      }),
      manualKey: formatManualKey(pendingSecret),
      issuer: TOTP_ISSUER,
      periodSeconds: 30,
    });
  }

  if (method === 'POST' && path === '/profile/mfa/confirm') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    if (!auth.user.pendingMfaSecret) {
      return json(400, { error: 'No hay una configuración TOTP pendiente. Inicia el enrolamiento primero.' });
    }
    const code = sanitizeText(req.body?.code, 12);
    const verification = verifyTotp(auth.user.pendingMfaSecret, code);
    if (!verification.valid) {
      return json(400, {
        error: 'Código TOTP inválido. Verifica la hora de tu dispositivo e intenta nuevamente.',
        reglaId: 'AUTH-MFA-FAILED',
      });
    }
    auth.user.mfaSecret = auth.user.pendingMfaSecret;
    auth.user.pendingMfaSecret = undefined;
    auth.user.mfaHabilitado = true;
    auth.user.mfaConfigurado = true;
    auth.user.lastTotpStep = verification.step ?? undefined;

    appendAuditEvent({
      identidad: `${auth.user.id} (${auth.user.nombre})`,
      rol: auth.user.rol,
      recurso: auth.user.id,
      operacion: 'CONFIGURAR_MFA',
      resultado: 'PERMITIDO',
      motivo: 'El usuario configuró o rotó su autenticador TOTP (RFC 6238) en su perfil.',
      reglaId: 'AUTH-MFA-ENROLLED',
      tipoEvento: 'MODIFICACION_ROLES',
    });

    return json(200, {
      ok: true,
      user: toPublicUser(auth.user),
    });
  }

  // -------------------------------------------------------------------------
  // Panel Principal (Dashboard) — acotado por rol (prevención de descubrimiento insider)
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/dashboard') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión requerida.' });
    }
    const isGlobal = isPrivilegedSecurityRole(auth.user.rol);
    const visibleAudit = isGlobal
      ? store.auditLog
      : store.auditLog.filter((e) => e.identidad.startsWith(`${auth.user!.id} `));
    const allowedCount = visibleAudit.filter((e) => e.resultado === 'PERMITIDO').length;
    const deniedCount = visibleAudit.filter((e) => e.resultado === 'DENEGADO').length;

    if (isGlobal) {
      return json(200, {
        scope: 'GLOBAL',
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

    const visibleResources = getVisibleResourcesForUser(auth.user);
    const visibleIot = getVisibleIotDevicesForUser(auth.user) ?? [];
    return json(200, {
      scope: 'PERSONAL',
      summary: {
        visibleResources: visibleResources.length,
        modifiableResources: visibleResources.filter((r) => r.puedeModificar).length,
        visibleIotDevices: visibleIot.length,
        assignedGroups: auth.user.gruposAcademicos.length,
        assignedEquipment: auth.user.equiposAsignados.length,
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
    if (isPrivilegedSecurityRole(current.rol)) {
      return json(200, {
        users: store.users.map(toPublicUser),
        rbacMatrix: store.rbacMatrix,
      });
    }
    if (current.rol === 'ESTUDIANTE') {
      return json(200, {
        users: [toPublicUser(current)],
      });
    }
    // PROFESOR: solo su propio perfil completo y datos académicos mínimos de estudiantes en sus grupos
    const visibleUsers = store.users
      .filter(
        (u) =>
          u.id === current.id ||
          (u.rol === 'ESTUDIANTE' &&
            u.gruposAcademicos.some((g) => current.gruposAcademicos.includes(g)))
      )
      .map((u) => {
        if (u.id === current.id) {
          return toPublicUser(u);
        }
        return {
          id: u.id,
          nombre: u.nombre,
          correo: u.correo,
          rol: u.rol,
          departamento: u.departamento,
          estado: u.estado,
          fechaRegistro: u.fechaRegistro,
          gruposAcademicos: u.gruposAcademicos.filter((g) =>
            current.gruposAcademicos.includes(g)
          ),
        };
      });
    return json(200, {
      users: visibleUsers,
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

    const mfaEnabled = Boolean(req.body?.mfaHabilitado);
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
      mfaHabilitado: mfaEnabled,
      mfaConfigurado: false,
      mfaSecret: mfaEnabled ? generateTotpSecret() : undefined,
      passwordHash: hashPassword(resolveSeedPassword()),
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
      if (user.mfaHabilitado && !user.mfaSecret) {
        user.mfaSecret = generateTotpSecret();
        user.mfaConfigurado = false;
      }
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
  // Módulo de Recursos (RF03) — visibilidad acotada por rol/clasificación
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/resources') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    return json(200, { resources: getVisibleResourcesForUser(auth.user) });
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
    const nivelDefensa =
      clasificacion === 'CRITICO' || tipo === 'SERVIDOR' || tipo === 'DISPOSITIVO_RED'
        ? ('INFRAESTRUCTURA_CRITICA' as const)
        : tipo === 'EQUIPO_COMPUTO'
        ? ('EQUIPO_LABORATORIO' as const)
        : ('PLATAFORMA_ACADEMICA' as const);

    const created: Resource = {
      id: `RES-${Date.now().toString(36).toUpperCase()}`,
      nombre,
      tipo,
      departamento,
      clasificacion,
      nivelDefensa,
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
  // Políticas RBAC, ABAC y ReBAC (Parte 5 / RF04) — restringido a Admin/Auditor
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/policies') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    if (!isPrivilegedSecurityRole(auth.user.rol)) {
      return json(403, {
        error: 'Acceso denegado: la consulta global de políticas de seguridad está restringida a ADMINISTRADOR y AUDITOR (prevención de descubrimiento interno).',
        reglaId: 'RBAC-LEAST-PRIVILEGE',
      });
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
  // Simulación de Dispositivos IoT (Parte 7 / RF09) — acotado por rol
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/iot') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    const visibleDevices = getVisibleIotDevicesForUser(auth.user);
    if (!visibleDevices) {
      return json(403, {
        error: 'Acceso denegado: tu perfil no cuenta con permisos sobre infraestructura IoT (mínimo privilegio).',
        reglaId: 'RBAC-IOT-DENY',
      });
    }
    return json(200, { devices: visibleDevices });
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
  // Segmentación de Red y ACL (Parte 8 / RF10) — restringido a roles de infraestructura/seguridad
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/network') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    const allowedNetworkRoles: Role[] = ['ADMINISTRADOR', 'AUDITOR', 'TECNICO'];
    if (!allowedNetworkRoles.includes(auth.user.rol)) {
      return json(403, {
        error: 'Acceso denegado: la topología VLAN y reglas ACL están restringidas a personal de infraestructura y auditoría (prevención de reconocimiento interno).',
        reglaId: 'RBAC-NETWORK-DENY',
      });
    }
    if (auth.user.rol === 'TECNICO') {
      // El técnico solo observa segmentos operativos (sin exponer detalles internos de VLAN 10 Administración)
      return json(200, {
        vlans: store.vlans.filter((v) => v.vlanId !== 10),
        aclRules: store.aclRules.filter(
          (r) => r.origenVlan !== 10 && r.destinoVlan !== 10
        ),
      });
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
    const allowedNetworkRoles: Role[] = ['ADMINISTRADOR', 'AUDITOR', 'TECNICO'];
    if (!allowedNetworkRoles.includes(auth.user.rol)) {
      return json(403, {
        error: 'Acceso denegado: la simulación ACL está restringida a personal de infraestructura y auditoría.',
        reglaId: 'RBAC-NETWORK-DENY',
      });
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
  // Pruebas de Seguridad (Parte 10 / RF11) — restringido a Admin/Auditor
  // -------------------------------------------------------------------------
  if (method === 'GET' && path === '/tests') {
    const auth = resolveIdentityFromHeaders(req.headers);
    if (!auth.user || auth.user.estado !== 'ACTIVO') {
      return json(401, { error: 'Sesión autenticada requerida.' });
    }
    if (!isPrivilegedSecurityRole(auth.user.rol)) {
      return json(403, {
        error: 'Acceso denegado: la suite de pruebas de seguridad solo puede ejecutarse por ADMINISTRADOR o AUDITOR.',
        reglaId: 'RBAC-TESTS-DENY',
      });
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
