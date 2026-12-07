import {
  AccessRequest,
  AuditEventType,
  AuthorizationDecision,
  EvaluationLayerResult,
  IotOperation,
  Operation,
  Role,
} from '../types/models';
import { appendAuditEvent, getStore } from '../store/memoryStore';
import { evaluateAclCommunication } from './aclEngine';

const SYSTEM_RESOURCES = new Set([
  'SISTEMA',
  'USUARIOS',
  'RECURSOS',
  'POLITICAS',
  'AUDITORIA',
  'RED',
  'DISPOSITIVOS',
  'PRUEBAS',
]);

const ADMIN_ONLY_OPS = new Set<Operation>([
  'CREAR_USUARIOS',
  'MODIFICAR_USUARIOS',
  'ELIMINAR_USUARIOS',
  'MODIFICAR_POLITICAS',
]);

function isPolicyActive(list: Array<{ id: string; activa: boolean }>, id: string): boolean {
  const found = list.find((p) => p.id === id);
  return found ? found.activa : true;
}

function extractHour(request: AccessRequest): number {
  if (typeof request.contexto?.horaActual === 'number' && !Number.isNaN(request.contexto.horaActual)) {
    return request.contexto.horaActual;
  }
  const parsed = new Date(request.timestamp);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.getUTCHours();
  }
  return 12;
}

function finalizeDecision(
  params: {
    decision: 'PERMITIDO' | 'DENEGADO';
    reglaId: string;
    motivo: string;
    identidadId: string | null;
    identidadLabel: string;
    rol: Role | 'ANONIMO';
    recursoId: string;
    operacion: Operation;
    timestamp: string;
    capas: EvaluationLayerResult[];
    auditEventType?: AuditEventType;
  },
  recordAudit: boolean
): AuthorizationDecision {
  if (recordAudit) {
    const defaultType: AuditEventType =
      params.decision === 'PERMITIDO'
        ? 'ACCESO_PERMITIDO'
        : ADMIN_ONLY_OPS.has(params.operacion)
        ? 'INTENTO_ADMIN_NO_AUTORIZADO'
        : 'ACCESO_DENEGADO';

    appendAuditEvent({
      identidad: params.identidadLabel,
      rol: params.rol,
      recurso: params.recursoId,
      operacion: params.operacion,
      resultado: params.decision,
      motivo: params.motivo,
      reglaId: params.reglaId,
      tipoEvento: params.auditEventType ?? defaultType,
      timestamp: params.timestamp,
    });
  }

  return {
    decision: params.decision,
    reglaId: params.reglaId,
    motivo: params.motivo,
    timestamp: params.timestamp,
    identidadId: params.identidadId,
    rol: params.rol,
    recursoId: params.recursoId,
    operacion: params.operacion,
    capas: params.capas,
  };
}

/**
 * Motor PDP (Policy Decision Point) integral.
 * Combina en orden estricto:
 *   1. Autenticación y cuenta activa (ABAC-01)
 *   2. Existencia del recurso (evita acceso por conocimiento de ID/URL)
 *   3. Matriz RBAC (denegación por defecto)
 *   4. Políticas ABAC (departamento, horario, dispositivo/confianza, red/ACL)
 *   5. Políticas ReBAC (profesor-grupo académico, técnico-equipo asignado)
 */
export function evaluateAccessRequest(
  request: AccessRequest,
  options: { recordAudit?: boolean } = { recordAudit: true }
): AuthorizationDecision {
  const store = getStore();
  const capas: EvaluationLayerResult[] = [];
  const timestamp = request.timestamp || new Date().toISOString();
  const recordAudit = options.recordAudit !== false;

  // -------------------------------------------------------------------------
  // CAPA 1: Autenticación y cuenta activa (ABAC-01)
  // -------------------------------------------------------------------------
  if (!request.identidadId) {
    const motivo = 'Solicitud sin sesión autenticada. Todo acceso requiere identidad validada (ABAC-01).';
    capas.push({ capa: 'AUTENTICACION', estado: 'DENEGADO', reglaId: 'ABAC-01-NO-SESSION', detalle: motivo });
    return finalizeDecision(
      {
        decision: 'DENEGADO',
        reglaId: 'ABAC-01-NO-SESSION',
        motivo,
        identidadId: null,
        identidadLabel: 'ANONIMO (Sin sesión)',
        rol: 'ANONIMO',
        recursoId: request.recursoId,
        operacion: request.operacion,
        timestamp,
        capas,
      },
      recordAudit
    );
  }

  const user = store.users.find((u) => u.id === request.identidadId);
  if (!user) {
    const motivo = `La identidad '${request.identidadId}' no existe en el módulo de identidades.`;
    capas.push({ capa: 'AUTENTICACION', estado: 'DENEGADO', reglaId: 'AUTH-UNKNOWN-USER', detalle: motivo });
    return finalizeDecision(
      {
        decision: 'DENEGADO',
        reglaId: 'AUTH-UNKNOWN-USER',
        motivo,
        identidadId: request.identidadId,
        identidadLabel: `${request.identidadId} (Desconocido)`,
        rol: 'ANONIMO',
        recursoId: request.recursoId,
        operacion: request.operacion,
        timestamp,
        capas,
      },
      recordAudit
    );
  }

  const userLabel = `${user.id} (${user.nombre})`;

  if (isPolicyActive(store.abacPolicies, 'ABAC-01') && user.estado !== 'ACTIVO') {
    const motivo = `La cuenta '${user.nombre}' se encuentra DESHABILITADA. Acceso bloqueado por ABAC-01.`;
    capas.push({ capa: 'AUTENTICACION', estado: 'DENEGADO', reglaId: 'ABAC-01-DISABLED', detalle: motivo });
    return finalizeDecision(
      {
        decision: 'DENEGADO',
        reglaId: 'ABAC-01-DISABLED',
        motivo,
        identidadId: user.id,
        identidadLabel: userLabel,
        rol: user.rol,
        recursoId: request.recursoId,
        operacion: request.operacion,
        timestamp,
        capas,
      },
      recordAudit
    );
  }

  capas.push({
    capa: 'AUTENTICACION',
    estado: 'APROBADO',
    reglaId: 'ABAC-01',
    detalle: `Identidad validada (${user.rol}) con cuenta ACTIVA.`,
  });

  // -------------------------------------------------------------------------
  // CAPA 2: Validación de existencia del recurso (P15 / no security by obscurity)
  // -------------------------------------------------------------------------
  const resource = store.resources.find((r) => r.id === request.recursoId);
  const iotDevice = store.iotDevices.find((d) => d.id === request.recursoId);
  const isSystemResource = SYSTEM_RESOURCES.has(request.recursoId);

  if (!resource && !iotDevice && !isSystemResource) {
    const motivo = `El recurso '${request.recursoId}' no existe en el catálogo protegido. Denegado por defecto.`;
    capas.push({ capa: 'RECURSO', estado: 'DENEGADO', reglaId: 'RES-NOT-FOUND', detalle: motivo });
    return finalizeDecision(
      {
        decision: 'DENEGADO',
        reglaId: 'RES-NOT-FOUND',
        motivo,
        identidadId: user.id,
        identidadLabel: userLabel,
        rol: user.rol,
        recursoId: request.recursoId,
        operacion: request.operacion,
        timestamp,
        capas,
      },
      recordAudit
    );
  }

  capas.push({
    capa: 'RECURSO',
    estado: 'APROBADO',
    reglaId: 'RES-VALID',
    detalle: `Recurso '${request.recursoId}' localizado en el catálogo.`,
  });

  // -------------------------------------------------------------------------
  // CAPA 3: Evaluación RBAC (Denegar por defecto)
  // -------------------------------------------------------------------------
  const opRow = Object.hasOwn(store.rbacMatrix, request.operacion)
    ? store.rbacMatrix[request.operacion]
    : undefined;
  const rbacCell = opRow && Object.hasOwn(opRow, user.rol) ? opRow[user.rol] : undefined;

  if (!rbacCell || rbacCell.permiso === 'NO') {
    const motivo = `RBAC deniega '${request.operacion}' para el rol ${user.rol}. ${rbacCell?.justificacion ?? 'Sin regla explícita (denegar por defecto).'}`;
    capas.push({ capa: 'RBAC', estado: 'DENEGADO', reglaId: 'RBAC-DENY', detalle: motivo });
    return finalizeDecision(
      {
        decision: 'DENEGADO',
        reglaId: 'RBAC-DENY',
        motivo,
        identidadId: user.id,
        identidadLabel: userLabel,
        rol: user.rol,
        recursoId: request.recursoId,
        operacion: request.operacion,
        timestamp,
        capas,
      },
      recordAudit
    );
  }

  capas.push({
    capa: 'RBAC',
    estado: 'APROBADO',
    reglaId: rbacCell.permiso === 'CONDICIONAL' ? `RBAC-COND (${rbacCell.condicion})` : 'RBAC-ALLOW',
    detalle: `Rol ${user.rol} cuenta con permiso ${rbacCell.permiso} para ${request.operacion}.`,
  });

  // -------------------------------------------------------------------------
  // CAPA 4: Políticas ABAC (Departamento, Horario, Dispositivo/Confianza, Red/ACL)
  // -------------------------------------------------------------------------
  const ctx = request.contexto ?? {};

  // ABAC-02: Departamento y clasificación (aplica a ESTUDIANTE y PROFESOR sobre recursos de catálogo)
  if (isPolicyActive(store.abacPolicies, 'ABAC-02') && resource) {
    if (user.rol === 'ESTUDIANTE' || user.rol === 'PROFESOR') {
      if (resource.clasificacion === 'CRITICO' || resource.clasificacion === 'RESTRINGIDO') {
        const motivo = `ABAC-02 bloquea acceso de ${user.rol} a recurso con clasificación ${resource.clasificacion}.`;
        capas.push({ capa: 'ABAC', estado: 'DENEGADO', reglaId: 'ABAC-02-CLASS', detalle: motivo });
        return finalizeDecision(
          {
            decision: 'DENEGADO',
            reglaId: 'ABAC-02-CLASS',
            motivo,
            identidadId: user.id,
            identidadLabel: userLabel,
            rol: user.rol,
            recursoId: request.recursoId,
            operacion: request.operacion,
            timestamp,
            capas,
          },
          recordAudit
        );
      }
      if (
        user.rol === 'ESTUDIANTE' &&
        resource.departamento !== user.departamento
      ) {
        const motivo = `ABAC-02 deniega acceso: el estudiante pertenece a '${user.departamento}', pero el recurso pertenece a '${resource.departamento}'.`;
        capas.push({ capa: 'ABAC', estado: 'DENEGADO', reglaId: 'ABAC-02-DEPT', detalle: motivo });
        return finalizeDecision(
          {
            decision: 'DENEGADO',
            reglaId: 'ABAC-02-DEPT',
            motivo,
            identidadId: user.id,
            identidadLabel: userLabel,
            rol: user.rol,
            recursoId: request.recursoId,
            operacion: request.operacion,
            timestamp,
            capas,
          },
          recordAudit
        );
      }
      if (
        user.rol === 'PROFESOR' &&
        !resource.grupoAcademicoId &&
        resource.departamento !== user.departamento
      ) {
        const motivo = `ABAC-02 deniega acceso: el docente pertenece a '${user.departamento}', pero el recurso pertenece a '${resource.departamento}'.`;
        capas.push({ capa: 'ABAC', estado: 'DENEGADO', reglaId: 'ABAC-02-DEPT', detalle: motivo });
        return finalizeDecision(
          {
            decision: 'DENEGADO',
            reglaId: 'ABAC-02-DEPT',
            motivo,
            identidadId: user.id,
            identidadLabel: userLabel,
            rol: user.rol,
            recursoId: request.recursoId,
            operacion: request.operacion,
            timestamp,
            capas,
          },
          recordAudit
        );
      }
    }
  }

  // ABAC-03: Ventana horaria autorizada
  if (isPolicyActive(store.abacPolicies, 'ABAC-03')) {
    const hora = extractHour(request);
    const { inicio, fin } = user.horarioPermitido;
    const enHorario = hora >= inicio && hora <= fin;
    const requiereHorario =
      user.rol === 'TECNICO' ||
      request.operacion === 'MODIFICAR_RECURSOS' ||
      request.operacion === 'ADMINISTRAR_DISPOSITIVOS' ||
      typeof ctx.horaActual === 'number';

    if (requiereHorario && !enHorario && user.rol !== 'ADMINISTRADOR') {
      const motivo = `ABAC-03 deniega operación fuera de horario autorizado (hora=${hora}:00, permitido=${inicio}:00-${fin}:00).`;
      capas.push({ capa: 'ABAC', estado: 'DENEGADO', reglaId: 'ABAC-03-SCHEDULE', detalle: motivo });
      return finalizeDecision(
        {
          decision: 'DENEGADO',
          reglaId: 'ABAC-03-SCHEDULE',
          motivo,
          identidadId: user.id,
          identidadLabel: userLabel,
          rol: user.rol,
          recursoId: request.recursoId,
          operacion: request.operacion,
          timestamp,
          capas,
        },
        recordAudit
      );
    }
  }

  // ABAC-04a: Estado y confiabilidad de dispositivo IoT o contexto de dispositivo
  if (isPolicyActive(store.abacPolicies, 'ABAC-04')) {
    const deviceState = ctx.dispositivoEstado ?? iotDevice?.estado;
    const deviceTrusted = ctx.dispositivoConfiable ?? iotDevice?.confiable;

    if (deviceState === 'DESHABILITADO' && request.operacion !== 'ADMINISTRAR_DISPOSITIVOS') {
      const motivo = `ABAC-04 deniega operación: el dispositivo '${request.recursoId}' está DESHABILITADO.`;
      capas.push({ capa: 'ABAC', estado: 'DENEGADO', reglaId: 'ABAC-04-DEV-DISABLED', detalle: motivo });
      return finalizeDecision(
        {
          decision: 'DENEGADO',
          reglaId: 'ABAC-04-DEV-DISABLED',
          motivo,
          identidadId: user.id,
          identidadLabel: userLabel,
          rol: user.rol,
          recursoId: request.recursoId,
          operacion: request.operacion,
          timestamp,
          capas,
        },
        recordAudit
      );
    }

    if (deviceTrusted === false && (resource?.clasificacion === 'RESTRINGIDO' || resource?.clasificacion === 'CRITICO' || iotDevice)) {
      const motivo = `ABAC-04 deniega operación: el dispositivo está marcado como NO CONFIABLE para recursos restringidos.`;
      capas.push({ capa: 'ABAC', estado: 'DENEGADO', reglaId: 'ABAC-04-UNTRUSTED', detalle: motivo });
      return finalizeDecision(
        {
          decision: 'DENEGADO',
          reglaId: 'ABAC-04-UNTRUSTED',
          motivo,
          identidadId: user.id,
          identidadLabel: userLabel,
          rol: user.rol,
          recursoId: request.recursoId,
          operacion: request.operacion,
          timestamp,
          capas,
        },
        recordAudit
      );
    }

    // ABAC-04b: Validación de segmentación VLAN y reglas ACL cuando se indica segmento o el recurso está en otra VLAN
    const origenVlan = ctx.origenVlan ?? user.vlanAsignada;
    const destinoVlan = ctx.destinoVlan ?? resource?.vlanId ?? iotDevice?.vlanId;
    if (destinoVlan && origenVlan !== destinoVlan) {
      const isAcademicReadHttps =
        request.operacion === 'CONSULTAR_RECURSOS' && destinoVlan === 50;
      const isProfessorAcademicServiceHttps =
        user.rol === 'PROFESOR' &&
        (request.operacion === 'MODIFICAR_RECURSOS' ||
          request.operacion === 'AUTORIZAR_SOLICITUDES') &&
        origenVlan === 20 &&
        destinoVlan === 50 &&
        resource?.tipo === 'SERVICIO_ACADEMICO' &&
        resource?.clasificacion === 'ACADEMICO';
      const isTechMaintenance =
        user.rol === 'TECNICO' &&
        (request.operacion === 'MODIFICAR_RECURSOS' || request.operacion === 'CONSULTAR_RECURSOS') &&
        origenVlan === 50 &&
        destinoVlan === 30;
      const defaultPort =
        isAcademicReadHttps || isProfessorAcademicServiceHttps || isTechMaintenance
          ? '443'
          : ctx.puerto ?? 'ANY';
      const aclResult = evaluateAclCommunication({
        origenVlan,
        destinoVlan,
        puerto: ctx.puerto ?? defaultPort,
        protocolo: 'TCP',
      });
      if (!aclResult.permitido) {
        const motivo = `ABAC-04 / ${aclResult.reglaId} bloquea tráfico de VLAN ${origenVlan} hacia VLAN ${destinoVlan}: ${aclResult.motivo}`;
        capas.push({ capa: 'ACL', estado: 'DENEGADO', reglaId: aclResult.reglaId, detalle: motivo });
        return finalizeDecision(
          {
            decision: 'DENEGADO',
            reglaId: aclResult.reglaId,
            motivo,
            identidadId: user.id,
            identidadLabel: userLabel,
            rol: user.rol,
            recursoId: request.recursoId,
            operacion: request.operacion,
            timestamp,
            capas,
          },
          recordAudit
        );
      }
      capas.push({
        capa: 'ACL',
        estado: 'APROBADO',
        reglaId: aclResult.reglaId,
        detalle: `Tráfico VLAN ${origenVlan} -> VLAN ${destinoVlan} permitido por ${aclResult.reglaId}.`,
      });
    }
  }

  capas.push({
    capa: 'ABAC',
    estado: 'APROBADO',
    reglaId: 'ABAC-OK',
    detalle: 'Todas las condiciones contextuales ABAC fueron satisfechas.',
  });

  // -------------------------------------------------------------------------
  // CAPA 5: Políticas ReBAC (Relaciones usuario-recurso)
  // -------------------------------------------------------------------------
  // ReBAC-01: Profesor solo administra/accede a recursos de sus grupos académicos
  if (isPolicyActive(store.rebacPolicies, 'ReBAC-01') && user.rol === 'PROFESOR') {
    const grupoObjetivo = ctx.grupoAcademicoSolicitado ?? resource?.grupoAcademicoId;
    if (grupoObjetivo && !user.gruposAcademicos.includes(grupoObjetivo)) {
      const motivo = `ReBAC-01 deniega acceso: el profesor '${user.nombre}' no es responsable del grupo académico '${grupoObjetivo}'.`;
      capas.push({ capa: 'ReBAC', estado: 'DENEGADO', reglaId: 'ReBAC-01-GROUP', detalle: motivo });
      return finalizeDecision(
        {
          decision: 'DENEGADO',
          reglaId: 'ReBAC-01-GROUP',
          motivo,
          identidadId: user.id,
          identidadLabel: userLabel,
          rol: user.rol,
          recursoId: request.recursoId,
          operacion: request.operacion,
          timestamp,
          capas,
        },
        recordAudit
      );
    }
  }

  // ReBAC-02: Técnico solo consulta/modifica equipos o dispositivos asignados a él
  if (isPolicyActive(store.rebacPolicies, 'ReBAC-02') && user.rol === 'TECNICO') {
    if (resource || iotDevice) {
      const targetId = resource?.id ?? iotDevice!.id;
      const assignedByOwner = (resource?.tecnicoAsignadoId ?? iotDevice?.tecnicoAsignadoId) === user.id;
      const assignedInProfile = user.equiposAsignados.includes(targetId);

      if (!assignedByOwner && !assignedInProfile) {
        const motivo = `ReBAC-02 deniega acceso: el equipo/dispositivo '${targetId}' no está asignado al técnico '${user.nombre}'.`;
        capas.push({ capa: 'ReBAC', estado: 'DENEGADO', reglaId: 'ReBAC-02-UNASSIGNED', detalle: motivo });
        return finalizeDecision(
          {
            decision: 'DENEGADO',
            reglaId: 'ReBAC-02-UNASSIGNED',
            motivo,
            identidadId: user.id,
            identidadLabel: userLabel,
            rol: user.rol,
            recursoId: request.recursoId,
            operacion: request.operacion,
            timestamp,
            capas,
          },
          recordAudit
        );
      }
    }
  }

  // Regla de propio perfil para ESTUDIANTE en CONSULTAR_USUARIOS
  if (
    user.rol === 'ESTUDIANTE' &&
    request.operacion === 'CONSULTAR_USUARIOS' &&
    ctx.targetUserId &&
    ctx.targetUserId !== user.id
  ) {
    const motivo = `ReBAC/RBAC-COND deniega acceso: un estudiante únicamente puede consultar su propio perfil.`;
    capas.push({ capa: 'ReBAC', estado: 'DENEGADO', reglaId: 'RBAC-SELF-ONLY', detalle: motivo });
    return finalizeDecision(
      {
        decision: 'DENEGADO',
        reglaId: 'RBAC-SELF-ONLY',
        motivo,
        identidadId: user.id,
        identidadLabel: userLabel,
        rol: user.rol,
        recursoId: request.recursoId,
        operacion: request.operacion,
        timestamp,
        capas,
      },
      recordAudit
    );
  }

  capas.push({
    capa: 'ReBAC',
    estado: 'APROBADO',
    reglaId: 'ReBAC-OK',
    detalle: 'Relaciones entre sujeto y recurso verificadas correctamente.',
  });

  return finalizeDecision(
    {
      decision: 'PERMITIDO',
      reglaId: 'PDP-ALLOW',
      motivo: `Acceso PERMITIDO para ${user.rol} en '${request.recursoId}' (${request.operacion}) tras validar Autenticación, RBAC, ABAC y ReBAC.`,
      identidadId: user.id,
      identidadLabel: userLabel,
      rol: user.rol,
      recursoId: request.recursoId,
      operacion: request.operacion,
      timestamp,
      capas,
    },
    recordAudit
  );
}

/**
 * Evalúa una acción específica sobre un dispositivo IoT (Parte 7).
 */
export function evaluateIotOperation(params: {
  identidadId: string | null;
  deviceId: string;
  iotOperacion: IotOperation;
  horaActual?: number;
  recordAudit?: boolean;
}): AuthorizationDecision {
  const store = getStore();
  const timestamp = new Date().toISOString();
  const recordAudit = params.recordAudit !== false;
  const device = store.iotDevices.find((d) => d.id === params.deviceId);
  const user = params.identidadId ? store.users.find((u) => u.id === params.identidadId) : undefined;
  const userLabel = user ? `${user.id} (${user.nombre})` : 'ANONIMO (Sin sesión)';

  if (!user || user.estado !== 'ACTIVO') {
    return finalizeDecision(
      {
        decision: 'DENEGADO',
        reglaId: !user ? 'ABAC-01-NO-SESSION' : 'ABAC-01-DISABLED',
        motivo: !user
          ? 'Usuario no autenticado intentando operar dispositivo IoT.'
          : `Cuenta '${user.nombre}' deshabilitada.`,
        identidadId: params.identidadId,
        identidadLabel: userLabel,
        rol: user?.rol ?? 'ANONIMO',
        recursoId: params.deviceId,
        operacion: 'ADMINISTRAR_DISPOSITIVOS',
        timestamp,
        capas: [{ capa: 'AUTENTICACION', estado: 'DENEGADO', reglaId: 'ABAC-01', detalle: 'Identidad inválida o inactiva.' }],
      },
      recordAudit
    );
  }

  if (!device) {
    return finalizeDecision(
      {
        decision: 'DENEGADO',
        reglaId: 'IOT-NOT-FOUND',
        motivo: `Dispositivo IoT '${params.deviceId}' no existe.`,
        identidadId: user.id,
        identidadLabel: userLabel,
        rol: user.rol,
        recursoId: params.deviceId,
        operacion: 'ADMINISTRAR_DISPOSITIVOS',
        timestamp,
        capas: [{ capa: 'RECURSO', estado: 'DENEGADO', reglaId: 'IOT-NOT-FOUND', detalle: 'Dispositivo inexistente.' }],
      },
      recordAudit
    );
  }

  // Modificar permisos es exclusivo de ADMINISTRADOR
  if (params.iotOperacion === 'MODIFICAR_PERMISOS') {
    if (user.rol !== 'ADMINISTRADOR') {
      return finalizeDecision(
        {
          decision: 'DENEGADO',
          reglaId: 'RBAC-IOT-ADMIN-ONLY',
          motivo: `Solo el ADMINISTRADOR puede modificar permisos de dispositivos IoT (intento de ${user.rol}).`,
          identidadId: user.id,
          identidadLabel: userLabel,
          rol: user.rol,
          recursoId: device.id,
          operacion: 'ADMINISTRAR_DISPOSITIVOS',
          timestamp,
          capas: [{ capa: 'RBAC', estado: 'DENEGADO', reglaId: 'RBAC-IOT-ADMIN-ONLY', detalle: 'Operación reservada a administrador.' }],
          auditEventType: 'INTENTO_ADMIN_NO_AUTORIZADO',
        },
        recordAudit
      );
    }
    return finalizeDecision(
      {
        decision: 'PERMITIDO',
        reglaId: 'IOT-ADMIN-ALLOW',
        motivo: `Administrador autorizado para modificar permisos del dispositivo '${device.nombre}'.`,
        identidadId: user.id,
        identidadLabel: userLabel,
        rol: user.rol,
        recursoId: device.id,
        operacion: 'ADMINISTRAR_DISPOSITIVOS',
        timestamp,
        capas: [{ capa: 'RBAC', estado: 'APROBADO', reglaId: 'IOT-ADMIN-ALLOW', detalle: 'Administrador autorizado.' }],
        auditEventType: 'MODIFICACION_DISPOSITIVOS',
      },
      recordAudit
    );
  }

  // Dispositivo deshabilitado o no confiable
  if (device.estado === 'DESHABILITADO') {
    return finalizeDecision(
      {
        decision: 'DENEGADO',
        reglaId: 'ABAC-04-DEV-DISABLED',
        motivo: `El dispositivo IoT '${device.nombre}' está DESHABILITADO y no puede ejecutar '${params.iotOperacion}'.`,
        identidadId: user.id,
        identidadLabel: userLabel,
        rol: user.rol,
        recursoId: device.id,
        operacion: 'ADMINISTRAR_DISPOSITIVOS',
        timestamp,
        capas: [{ capa: 'ABAC', estado: 'DENEGADO', reglaId: 'ABAC-04-DEV-DISABLED', detalle: 'Dispositivo deshabilitado.' }],
      },
      recordAudit
    );
  }

  if (!device.confiable) {
    return finalizeDecision(
      {
        decision: 'DENEGADO',
        reglaId: 'ABAC-04-UNTRUSTED',
        motivo: `El dispositivo IoT '${device.nombre}' está marcado como NO CONFIABLE.`,
        identidadId: user.id,
        identidadLabel: userLabel,
        rol: user.rol,
        recursoId: device.id,
        operacion: 'ADMINISTRAR_DISPOSITIVOS',
        timestamp,
        capas: [{ capa: 'ABAC', estado: 'DENEGADO', reglaId: 'ABAC-04-UNTRUSTED', detalle: 'Dispositivo no confiable.' }],
      },
      recordAudit
    );
  }

  if (!device.rolesPermitidos.includes(user.rol) || !device.operacionesPermitidas.includes(params.iotOperacion)) {
    return finalizeDecision(
      {
        decision: 'DENEGADO',
        reglaId: 'IOT-POLICY-DENY',
        motivo: `El rol ${user.rol} no tiene permiso para '${params.iotOperacion}' en '${device.nombre}'.`,
        identidadId: user.id,
        identidadLabel: userLabel,
        rol: user.rol,
        recursoId: device.id,
        operacion: 'ADMINISTRAR_DISPOSITIVOS',
        timestamp,
        capas: [{ capa: 'RBAC', estado: 'DENEGADO', reglaId: 'IOT-POLICY-DENY', detalle: 'Política IoT deniega operación.' }],
      },
      recordAudit
    );
  }

  // ABAC-03 para técnicos en dispositivos IoT (H06: coherencia con R2+A2 en matriz RBAC)
  if (isPolicyActive(store.abacPolicies, 'ABAC-03') && user.rol === 'TECNICO') {
    const hora =
      typeof params.horaActual === 'number' && !Number.isNaN(params.horaActual)
        ? params.horaActual
        : new Date(timestamp).getUTCHours();
    const { inicio, fin } = user.horarioPermitido;
    if (hora < inicio || hora > fin) {
      return finalizeDecision(
        {
          decision: 'DENEGADO',
          reglaId: 'ABAC-03-SCHEDULE',
          motivo: `ABAC-03 deniega operación IoT '${params.iotOperacion}' fuera de horario autorizado del técnico (hora=${hora}:00, permitido=${inicio}:00-${fin}:00).`,
          identidadId: user.id,
          identidadLabel: userLabel,
          rol: user.rol,
          recursoId: device.id,
          operacion: 'ADMINISTRAR_DISPOSITIVOS',
          timestamp,
          capas: [
            {
              capa: 'ABAC',
              estado: 'DENEGADO',
              reglaId: 'ABAC-03-SCHEDULE',
              detalle: `Operación fuera de horario permitido (${inicio}:00-${fin}:00).`,
            },
          ],
        },
        recordAudit
      );
    }
  }

  // ReBAC-02 para técnicos en dispositivos IoT
  if (user.rol === 'TECNICO' && device.tecnicoAsignadoId !== user.id && !user.equiposAsignados.includes(device.id)) {
    return finalizeDecision(
      {
        decision: 'DENEGADO',
        reglaId: 'ReBAC-02-UNASSIGNED',
        motivo: `El dispositivo '${device.id}' no está asignado al técnico '${user.nombre}'.`,
        identidadId: user.id,
        identidadLabel: userLabel,
        rol: user.rol,
        recursoId: device.id,
        operacion: 'ADMINISTRAR_DISPOSITIVOS',
        timestamp,
        capas: [{ capa: 'ReBAC', estado: 'DENEGADO', reglaId: 'ReBAC-02-UNASSIGNED', detalle: 'Dispositivo no asignado.' }],
      },
      recordAudit
    );
  }

  if (recordAudit) {
    device.ultimoEvento = `${params.iotOperacion} ejecutado por ${user.nombre} (${timestamp})`;
  }

  return finalizeDecision(
    {
      decision: 'PERMITIDO',
      reglaId: 'IOT-ALLOW',
      motivo: `Operación IoT '${params.iotOperacion}' autorizada para ${user.rol} sobre '${device.nombre}'.`,
      identidadId: user.id,
      identidadLabel: userLabel,
      rol: user.rol,
      recursoId: device.id,
      operacion: 'ADMINISTRAR_DISPOSITIVOS',
      timestamp,
      capas: [
        { capa: 'AUTENTICACION', estado: 'APROBADO', reglaId: 'ABAC-01', detalle: 'Cuenta activa.' },
        { capa: 'RBAC', estado: 'APROBADO', reglaId: 'IOT-ROLE-OK', detalle: `Rol ${user.rol} permitido en dispositivo.` },
        { capa: 'ABAC', estado: 'APROBADO', reglaId: 'ABAC-04', detalle: 'Dispositivo ACTIVO y CONFIABLE.' },
      ],
    },
    recordAudit
  );
}
