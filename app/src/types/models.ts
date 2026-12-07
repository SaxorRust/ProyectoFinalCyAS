export type Role = 'ADMINISTRADOR' | 'PROFESOR' | 'TECNICO' | 'ESTUDIANTE' | 'AUDITOR';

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

export interface PublicUser {
  id: string;
  nombre: string;
  correo: string;
  rol: Role;
  departamento: string;
  estado: 'ACTIVO' | 'DESHABILITADO';
  fechaRegistro: string;
  horarioPermitido: { inicio: number; fin: number };
  gruposAcademicos: string[];
  equiposAsignados: string[];
  vlanAsignada: number;
  mfaHabilitado: boolean;
  mfaConfigurado?: boolean;
}

export interface DirectoryUser {
  id: string;
  nombre: string;
  correo: string;
  rol: Role;
  departamento: string;
  estado: 'ACTIVO' | 'DESHABILITADO';
  fechaRegistro: string;
  horarioPermitido?: { inicio: number; fin: number };
  gruposAcademicos: string[];
  equiposAsignados?: string[];
  vlanAsignada?: number;
  mfaHabilitado?: boolean;
  mfaConfigurado?: boolean;
}

export interface SessionInfo {
  userId: string;
  rol: Role;
  correo: string;
  nombre: string;
  mfaVerificado: boolean;
  proveedor: 'LOCAL_FIRMADO' | 'MICROSOFT_ENTRA_ID' | string;
  iat: number;
  exp: number;
}

export interface RolePermissionItem {
  operacion: Operation;
  permiso: 'SI' | 'NO' | 'CONDICIONAL';
  condicion?: string;
  justificacion: string;
}

export type ResourceDefenseTier =
  | 'PLATAFORMA_ACADEMICA'
  | 'EQUIPO_LABORATORIO'
  | 'INFRAESTRUCTURA_CRITICA';

export interface Resource {
  id: string;
  nombre: string;
  tipo: 'EQUIPO_COMPUTO' | 'SERVIDOR' | 'SERVICIO_ACADEMICO' | 'DISPOSITIVO_RED' | 'APLICACION';
  departamento: string;
  clasificacion: 'PUBLICO' | 'ACADEMICO' | 'RESTRINGIDO' | 'CRITICO';
  nivelDefensa?: ResourceDefenseTier;
  vlanId: number;
  grupoAcademicoId?: string;
  tecnicoAsignadoId?: string;
  estado: 'ACTIVO' | 'MANTENIMIENTO' | 'INACTIVO';
  descripcion: string;
  puedeModificar?: boolean;
}

export interface IotDevice {
  id: string;
  nombre: string;
  tipo: 'CERRADURA_ELECTRONICA' | 'SENSOR_ACCESO' | 'EQUIPO_MONITOREO';
  ubicacion: string;
  estado: 'ACTIVO' | 'DESHABILITADO';
  confiable: boolean;
  nivelAcceso: 'BAJO' | 'MEDIO' | 'ALTO' | 'CRITICO';
  vlanId: number;
  tecnicoAsignadoId?: string;
  rolesPermitidos: Role[];
  operacionesPermitidas: string[];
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
  protocolo: string;
  accion: 'PERMITIR' | 'DENEGAR';
  descripcion: string;
  activa: boolean;
}

export interface RbacCell {
  permiso: 'SI' | 'NO' | 'CONDICIONAL';
  condicion?: string;
  justificacion: string;
}

export type RbacMatrix = Record<Operation, Record<Role, RbacCell>>;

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

export interface AuthorizationDecision {
  decision: 'PERMITIDO' | 'DENEGADO';
  reglaId: string;
  motivo: string;
  timestamp: string;
  identidadId: string | null;
  rol: Role | 'ANONIMO';
  recursoId: string;
  operacion: string;
  capas: Array<{
    capa: string;
    estado: 'APROBADO' | 'DENEGADO' | 'OMITIDO';
    reglaId: string;
    detalle: string;
  }>;
}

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
  tipoEvento: string;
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
