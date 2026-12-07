import {
  AbacPolicy,
  AclRule,
  AuditEvent,
  AuditEventType,
  IotDevice,
  RbacMatrix,
  RebacPolicy,
  Resource,
  Role,
  User,
  VlanSegment,
} from '../types/models';
import {
  createSeedAbacPolicies,
  createSeedAclRules,
  createSeedAuditEvents,
  createSeedIotDevices,
  createSeedRbacMatrix,
  createSeedRebacPolicies,
  createSeedResources,
  createSeedUsers,
  createSeedVlans,
} from './seedData';

export interface LoginAttemptBucket {
  count: number;
  resetAt: number;
}

export interface PlatformState {
  users: User[];
  resources: Resource[];
  iotDevices: IotDevice[];
  vlans: VlanSegment[];
  aclRules: AclRule[];
  rbacMatrix: RbacMatrix;
  abacPolicies: AbacPolicy[];
  rebacPolicies: RebacPolicy[];
  /** Bitácora solo-anexar (append-only): jamás se exponen mutaciones destructivas */
  auditLog: AuditEvent[];
  auditCounter: number;
  /** Control de intentos fallidos de inicio de sesión (mitigación fuerza bruta) */
  loginAttempts: Record<string, LoginAttemptBucket>;
}

function buildInitialState(): PlatformState {
  const auditLog = createSeedAuditEvents();
  return {
    users: createSeedUsers(),
    resources: createSeedResources(),
    iotDevices: createSeedIotDevices(),
    vlans: createSeedVlans(),
    aclRules: createSeedAclRules(),
    rbacMatrix: createSeedRbacMatrix(),
    abacPolicies: createSeedAbacPolicies(),
    rebacPolicies: createSeedRebacPolicies(),
    auditLog,
    auditCounter: auditLog.length,
    loginAttempts: {},
  };
}

let state: PlatformState = buildInitialState();

export function getStore(): PlatformState {
  return state;
}

export function resetStore(): PlatformState {
  state = buildInitialState();
  return state;
}

/**
 * Registra un evento inmutable en la bitácora de auditoría (solo-anexar).
 */
export function appendAuditEvent(params: {
  identidad: string;
  rol: Role | 'ANONIMO';
  recurso: string;
  operacion: string;
  resultado: 'PERMITIDO' | 'DENEGADO';
  motivo: string;
  reglaId: string;
  tipoEvento: AuditEventType;
  timestamp?: string;
}): AuditEvent {
  state.auditCounter += 1;
  const event: AuditEvent = {
    id: `AUD-${String(state.auditCounter).padStart(4, '0')}`,
    timestamp: params.timestamp || new Date().toISOString(),
    identidad: params.identidad,
    rol: params.rol,
    recurso: params.recurso,
    operacion: params.operacion,
    resultado: params.resultado,
    motivo: params.motivo,
    reglaId: params.reglaId,
    tipoEvento: params.tipoEvento,
  };
  state.auditLog.unshift(event);
  return event;
}
