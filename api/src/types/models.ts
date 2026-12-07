// ============================================================================
// Modelos de dominio — Plataforma Integral de Control de Acceso (BUAP - FCC)
// ============================================================================

export type Role =
  | 'ADMINISTRADOR'
  | 'PROFESOR'
  | 'TECNICO'
  | 'ESTUDIANTE'
  | 'AUDITOR';

export type AccountState = 'ACTIVO' | 'DESHABILITADO';

export type Operation =
  | 'CONSULTAR_USUARIOS'
  | 'CREAR_USUARIOS'
  | 'MODIFICAR_USUARIOS'
  | 'ELIMINAR_USUARIOS'
  | 'CONSULTAR_RECURSOS'
  | 'MODIFICAR_RECURSOS'
  | 'AUTORIZAR_SOLICITUDES'
  | 'CONSULTAR_AUDITORIA'
  | 'MODIFICAR_POLITICAS'
  | 'ADMINISTRAR_DISPOSITIVOS';

export type RbacPermissionLevel = 'SI' | 'NO' | 'CONDICIONAL';

export interface RbacCell {
  permiso: RbacPermissionLevel;
  condicion?: string;
  justificacion: string;
}

export type RbacMatrix = Record<Operation, Record<Role, RbacCell>>;

export interface TimeWindow {
  inicio: number; // Hora 0..23
  fin: number;    // Hora 0..23
}

export interface User {
  id: string;
  nombre: string;
  correo: string;
  rol: Role;
  departamento: string;
  estado: AccountState;
  fechaRegistro: string;
  horarioPermitido: TimeWindow;
  gruposAcademicos: string[];
  equiposAsignados: string[];
  vlanAsignada: number;
  mfaHabilitado: boolean;
  /** Indica si el usuario completó el enrolamiento de su autenticador TOTP (RFC 6238) */
  mfaConfigurado: boolean;
  /** Secreto TOTP Base32 en servidor; jamás se devuelve en PublicUser ni respuestas públicas */
  mfaSecret?: string;
  /** Secreto TOTP pendiente de confirmación durante rotación/enrolamiento en perfil */
  pendingMfaSecret?: string;
  /** Última ventana de tiempo TOTP utilizada (protección anti-replay) */
  lastTotpStep?: number;
  /** Hash SHA-256 con sal; nunca se almacena en texto plano ni se expone en respuestas */
  passwordHash: string;
}

export type PublicUser = Omit<User, 'passwordHash' | 'mfaSecret' | 'pendingMfaSecret' | 'lastTotpStep'>;

export type ResourceType =
  | 'EQUIPO_COMPUTO'
  | 'SERVIDOR'
  | 'SERVICIO_ACADEMICO'
  | 'DISPOSITIVO_RED'
  | 'APLICACION';

export type ResourceClassification =
  | 'PUBLICO'
  | 'ACADEMICO'
  | 'RESTRINGIDO'
  | 'CRITICO';

export type ResourceDefenseTier =
  | 'PLATAFORMA_ACADEMICA'
  | 'EQUIPO_LABORATORIO'
  | 'INFRAESTRUCTURA_CRITICA';

export interface Resource {
  id: string;
  nombre: string;
  tipo: ResourceType;
  departamento: string;
  clasificacion: ResourceClassification;
  nivelDefensa?: ResourceDefenseTier;
  vlanId: number;
  grupoAcademicoId?: string;
  tecnicoAsignadoId?: string;
  estado: 'ACTIVO' | 'MANTENIMIENTO' | 'INACTIVO';
  descripcion: string;
}

export type IotDeviceType =
  | 'CERRADURA_ELECTRONICA'
  | 'SENSOR_ACCESO'
  | 'EQUIPO_MONITOREO';

export type IotOperation =
  | 'ABRIR_CERRADURA'
  | 'LEER_SENSOR'
  | 'CONSULTAR_MONITOREO'
  | 'ACTIVAR_DISPOSITIVO'
  | 'MODIFICAR_PERMISOS';

export interface IotDevice {
  id: string;
  nombre: string;
  tipo: IotDeviceType;
  ubicacion: string;
  estado: 'ACTIVO' | 'DESHABILITADO';
  confiable: boolean;
  nivelAcceso: 'BAJO' | 'MEDIO' | 'ALTO' | 'CRITICO';
  vlanId: number;
  tecnicoAsignadoId?: string;
  rolesPermitidos: Role[];
  operacionesPermitidas: IotOperation[];
  ultimoEvento?: string;
}

export interface VlanSegment {
  vlanId: number;
  nombre: string;
  subred: string;
  descripcion: string;
  rolesAsociados: Role[];
  dispositivosEjemplo: string[];
}

export interface AclRule {
  id: string;
  prioridad: number;
  origenVlan: number | 'ANY';
  destinoVlan: number | 'ANY';
  puerto: string;
  protocolo: 'TCP' | 'UDP' | 'ICMP' | 'ANY';
  accion: 'PERMITIR' | 'DENEGAR';
  descripcion: string;
  activa: boolean;
}

export interface AbacPolicy {
  id: string;
  nombre: string;
  descripcion: string;
  atributo: string;
  activa: boolean;
}

export interface RebacPolicy {
  id: string;
  nombre: string;
  descripcion: string;
  relacion: string;
  activa: boolean;
}

export interface AccessContext {
  horaActual?: number; // 0..23 (si no se envía, se usa la hora del timestamp)
  origenVlan?: number;
  destinoVlan?: number;
  puerto?: string;
  dispositivoId?: string;
  dispositivoConfiable?: boolean;
  dispositivoEstado?: 'ACTIVO' | 'DESHABILITADO';
  grupoAcademicoSolicitado?: string;
  recursoTargetId?: string;
  targetUserId?: string;
  iotOperacion?: IotOperation;
}

export interface AccessRequest {
  identidadId: string | null;
  recursoId: string;
  operacion: Operation;
  timestamp: string;
  contexto?: AccessContext;
}

export interface EvaluationLayerResult {
  capa: 'AUTENTICACION' | 'RECURSO' | 'RBAC' | 'ABAC' | 'ReBAC' | 'ACL';
  estado: 'APROBADO' | 'DENEGADO' | 'OMITIDO';
  reglaId: string;
  detalle: string;
}

export interface AuthorizationDecision {
  decision: 'PERMITIDO' | 'DENEGADO';
  reglaId: string;
  motivo: string;
  timestamp: string;
  identidadId: string | null;
  rol: Role | 'ANONIMO';
  recursoId: string;
  operacion: Operation;
  capas: EvaluationLayerResult[];
}

export type AuditEventType =
  | 'INICIO_SESION'
  | 'CIERRE_SESION'
  | 'ACCESO_PERMITIDO'
  | 'ACCESO_DENEGADO'
  | 'MODIFICACION_ROLES'
  | 'MODIFICACION_POLITICAS'
  | 'MODIFICACION_DISPOSITIVOS'
  | 'INTENTO_ADMIN_NO_AUTORIZADO';

export interface AuditEvent {
  id: string;
  timestamp: string;
  identidad: string;
  rol: Role | 'ANONIMO';
  recurso: string;
  operacion: string;
  resultado: 'PERMITIDO' | 'DENEGADO';
  motivo: string;
  reglaId: string;
  tipoEvento: AuditEventType;
}

export interface SessionPayload {
  userId: string;
  rol: Role;
  correo: string;
  nombre: string;
  mfaVerificado: boolean;
  proveedor: 'LOCAL_FIRMADO' | 'MICROSOFT_ENTRA_ID';
  iat: number;
  exp: number;
}

export interface SecurityTestCaseResult {
  id: string;
  escenario: string;
  objetivo: string;
  configuracionInicial: string;
  accionEjecutada: string;
  resultadoEsperado: 'PERMITIDO' | 'DENEGADO';
  resultadoObtenido: 'PERMITIDO' | 'DENEGADO';
  exito: boolean;
  reglaId: string;
  motivo: string;
  conclusion: string;
}
