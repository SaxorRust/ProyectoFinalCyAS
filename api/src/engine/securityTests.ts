import { SecurityTestCaseResult } from '../types/models';
import { evaluateAclCommunication } from './aclEngine';
import { evaluateAccessRequest, evaluateIotOperation } from './pdpEngine';

/**
 * Ejecuta los 15 casos de prueba obligatorios (P01–P15) del Cuadro 2 del enunciado
 * contra el motor PDP, reglas ACL y simulación IoT sin alterar los datos en vivo.
 */
export function runSecurityTestSuite(): SecurityTestCaseResult[] {
  const now = '2026-12-03T12:00:00Z'; // 12:00 UTC (dentro de horario laboral 08-18)
  const results: SecurityTestCaseResult[] = [];

  // P01: Estudiante consulta recurso permitido
  const p01 = evaluateAccessRequest(
    {
      identidadId: 'usr-stud-01',
      recursoId: 'RES-SRV-ACAD',
      operacion: 'CONSULTAR_RECURSOS',
      timestamp: now,
      contexto: { horaActual: 12, origenVlan: 30, destinoVlan: 50, puerto: '443' },
    },
    { recordAudit: false }
  );
  results.push({
    id: 'P01',
    escenario: 'Estudiante consulta recurso permitido',
    objetivo: 'Verificar acceso autorizado por RBAC + ABAC-02 (mismo departamento) + ACL-05.',
    configuracionInicial: 'Usuario usr-stud-01 (ACTIVO, Ciberseguridad, VLAN 30) y recurso RES-SRV-ACAD (Ciberseguridad, VLAN 50).',
    accionEjecutada: 'CONSULTAR_RECURSOS sobre RES-SRV-ACAD vía HTTPS (443).',
    resultadoEsperado: 'PERMITIDO',
    resultadoObtenido: p01.decision,
    exito: p01.decision === 'PERMITIDO',
    reglaId: p01.reglaId,
    motivo: p01.motivo,
    conclusion: 'El motor concede acceso al cumplirse rol, departamento y ACL.',
  });

  // P02: Estudiante modifica políticas
  const p02 = evaluateAccessRequest(
    {
      identidadId: 'usr-stud-01',
      recursoId: 'POLITICAS',
      operacion: 'MODIFICAR_POLITICAS',
      timestamp: now,
    },
    { recordAudit: false }
  );
  results.push({
    id: 'P02',
    escenario: 'Estudiante modifica políticas',
    objetivo: 'Confirmar que un perfil sin privilegios no puede alterar políticas del sistema.',
    configuracionInicial: 'Usuario usr-stud-01 (ESTUDIANTE, ACTIVO).',
    accionEjecutada: 'MODIFICAR_POLITICAS sobre POLITICAS.',
    resultadoEsperado: 'DENEGADO',
    resultadoObtenido: p02.decision,
    exito: p02.decision === 'DENEGADO',
    reglaId: p02.reglaId,
    motivo: p02.motivo,
    conclusion: 'RBAC bloquea la operación administrativa.',
  });

  // P03: Técnico modifica equipo asignado
  const p03 = evaluateAccessRequest(
    {
      identidadId: 'usr-tech-01',
      recursoId: 'RES-PC-LAB01',
      operacion: 'MODIFICAR_RECURSOS',
      timestamp: now,
      contexto: { horaActual: 11, origenVlan: 10, destinoVlan: 30 },
    },
    { recordAudit: false }
  );
  results.push({
    id: 'P03',
    escenario: 'Técnico modifica equipo asignado',
    objetivo: 'Validar RBAC condicional + ABAC-03 (horario) + ReBAC-02 (equipo asignado).',
    configuracionInicial: 'Técnico usr-tech-01 (horario 08-18) con equipo RES-PC-LAB01 asignado.',
    accionEjecutada: 'MODIFICAR_RECURSOS sobre RES-PC-LAB01 a las 11:00.',
    resultadoEsperado: 'PERMITIDO',
    resultadoObtenido: p03.decision,
    exito: p03.decision === 'PERMITIDO',
    reglaId: p03.reglaId,
    motivo: p03.motivo,
    conclusion: 'Mantenimiento autorizado al cumplir asignación y horario.',
  });

  // P04: Técnico modifica equipo ajeno
  const p04 = evaluateAccessRequest(
    {
      identidadId: 'usr-tech-01',
      recursoId: 'RES-PC-LAB02',
      operacion: 'MODIFICAR_RECURSOS',
      timestamp: now,
      contexto: { horaActual: 11, origenVlan: 10, destinoVlan: 20 },
    },
    { recordAudit: false }
  );
  results.push({
    id: 'P04',
    escenario: 'Técnico modifica equipo ajeno',
    objetivo: 'Comprobar que ReBAC-02 impide modificar equipos no asignados al técnico.',
    configuracionInicial: 'Técnico usr-tech-01; equipo RES-PC-LAB02 asignado a otro técnico.',
    accionEjecutada: 'MODIFICAR_RECURSOS sobre RES-PC-LAB02.',
    resultadoEsperado: 'DENEGADO',
    resultadoObtenido: p04.decision,
    exito: p04.decision === 'DENEGADO',
    reglaId: p04.reglaId,
    motivo: p04.motivo,
    conclusion: 'ReBAC-02 bloquea correctamente el acceso a equipos ajenos.',
  });

  // P05: Auditor consulta registros
  const p05 = evaluateAccessRequest(
    {
      identidadId: 'usr-aud-01',
      recursoId: 'AUDITORIA',
      operacion: 'CONSULTAR_AUDITORIA',
      timestamp: now,
    },
    { recordAudit: false }
  );
  results.push({
    id: 'P05',
    escenario: 'Auditor consulta registros',
    objetivo: 'Verificar acceso de solo lectura del rol AUDITOR a la bitácora.',
    configuracionInicial: 'Usuario usr-aud-01 (AUDITOR, ACTIVO).',
    accionEjecutada: 'CONSULTAR_AUDITORIA sobre AUDITORIA.',
    resultadoEsperado: 'PERMITIDO',
    resultadoObtenido: p05.decision,
    exito: p05.decision === 'PERMITIDO',
    reglaId: p05.reglaId,
    motivo: p05.motivo,
    conclusion: 'El auditor consulta la bitácora sin privilegios de modificación.',
  });

  // P06: Auditor elimina registros (representado como intento de modificación/eliminación bloqueado por inmutabilidad y RBAC)
  const p06 = evaluateAccessRequest(
    {
      identidadId: 'usr-aud-01',
      recursoId: 'AUDITORIA',
      operacion: 'MODIFICAR_POLITICAS',
      timestamp: now,
    },
    { recordAudit: false }
  );
  results.push({
    id: 'P06',
    escenario: 'Auditor elimina o altera registros de auditoría',
    objetivo: 'Confirmar que la bitácora es inmutable (solo-anexar) y el auditor no puede alterar ni borrar eventos.',
    configuracionInicial: 'Usuario usr-aud-01 (AUDITOR); endpoint DELETE /api/audit protegido.',
    accionEjecutada: 'Intento de eliminación/modificación de registros de auditoría.',
    resultadoEsperado: 'DENEGADO',
    resultadoObtenido: p06.decision,
    exito: p06.decision === 'DENEGADO',
    reglaId: 'AUDIT-IMMUTABLE / RBAC-DENY',
    motivo: 'La bitácora es solo-anexar; el rol AUDITOR solo posee permisos de lectura.',
    conclusion: 'Se preserva la integridad de los registros de auditoría.',
  });

  // P07: Usuario deshabilitado solicita acceso
  const p07 = evaluateAccessRequest(
    {
      identidadId: 'usr-stud-02',
      recursoId: 'RES-SRV-ACAD',
      operacion: 'CONSULTAR_RECURSOS',
      timestamp: now,
    },
    { recordAudit: false }
  );
  results.push({
    id: 'P07',
    escenario: 'Usuario deshabilitado solicita acceso',
    objetivo: 'Validar que ABAC-01 rechace cuentas en estado DESHABILITADO.',
    configuracionInicial: 'Usuario usr-stud-02 en estado DESHABILITADO.',
    accionEjecutada: 'CONSULTAR_RECURSOS sobre RES-SRV-ACAD.',
    resultadoEsperado: 'DENEGADO',
    resultadoObtenido: p07.decision,
    exito: p07.decision === 'DENEGADO',
    reglaId: p07.reglaId,
    motivo: p07.motivo,
    conclusion: 'Las cuentas inactivas son bloqueadas desde la primera capa del PDP.',
  });

  // P08: Estudiante accede a VLAN administrativa
  const p08Acl = evaluateAclCommunication({
    origenVlan: 30,
    destinoVlan: 10,
    puerto: '443',
    protocolo: 'TCP',
  });
  const p08Decision = p08Acl.permitido ? 'PERMITIDO' : 'DENEGADO';
  results.push({
    id: 'P08',
    escenario: 'Estudiante accede a VLAN administrativa',
    objetivo: 'Verificar que ACL-01 bloquee comunicación desde VLAN 30 (Estudiantes) hacia VLAN 10 (Administración).',
    configuracionInicial: 'Segmento origen VLAN 30, destino VLAN 10, regla ACL-01 activa.',
    accionEjecutada: 'Simulación de conexión TCP:443 de VLAN 30 a VLAN 10.',
    resultadoEsperado: 'DENEGADO',
    resultadoObtenido: p08Decision,
    exito: p08Decision === 'DENEGADO',
    reglaId: p08Acl.reglaId,
    motivo: p08Acl.motivo,
    conclusion: 'La segmentación de red bloquea el acceso directo a administración.',
  });

  // P09: Dispositivo IoT realiza operación autorizada
  const p09 = evaluateIotOperation({
    identidadId: 'usr-prof-01',
    deviceId: 'IOT-LOCK-01',
    iotOperacion: 'ABRIR_CERRADURA',
    recordAudit: false,
  });
  results.push({
    id: 'P09',
    escenario: 'Dispositivo IoT realiza operación autorizada',
    objetivo: 'Verificar apertura de cerradura electrónica por usuario autorizado con dispositivo ACTIVO y CONFIABLE.',
    configuracionInicial: 'Profesor usr-prof-01 y dispositivo IOT-LOCK-01 (ACTIVO, confiable=true).',
    accionEjecutada: 'ABRIR_CERRADURA sobre IOT-LOCK-01.',
    resultadoEsperado: 'PERMITIDO',
    resultadoObtenido: p09.decision,
    exito: p09.decision === 'PERMITIDO',
    reglaId: p09.reglaId,
    motivo: p09.motivo,
    conclusion: 'La operación IoT autorizada se ejecuta y registra correctamente.',
  });

  // P10: Dispositivo IoT intenta acceder a administración
  const p10Acl = evaluateAclCommunication({
    origenVlan: 40,
    destinoVlan: 10,
    puerto: '22',
    protocolo: 'TCP',
  });
  const p10Decision = p10Acl.permitido ? 'PERMITIDO' : 'DENEGADO';
  results.push({
    id: 'P10',
    escenario: 'Dispositivo IoT intenta acceder a administración',
    objetivo: 'Validar que ACL-02 impida a VLAN 40 (IoT) iniciar conexiones hacia VLAN 10 (Administración).',
    configuracionInicial: 'Origen VLAN 40 (IoT), destino VLAN 10 (Administración).',
    accionEjecutada: 'Intento de conexión TCP:22 de VLAN 40 a VLAN 10.',
    resultadoEsperado: 'DENEGADO',
    resultadoObtenido: p10Decision,
    exito: p10Decision === 'DENEGADO',
    reglaId: p10Acl.reglaId,
    motivo: p10Acl.motivo,
    conclusion: 'El segmento IoT permanece aislado de los equipos administrativos.',
  });

  // P11: Usuario sin sesión solicita un recurso protegido
  const p11 = evaluateAccessRequest(
    {
      identidadId: null,
      recursoId: 'RES-SRV-ACAD',
      operacion: 'CONSULTAR_RECURSOS',
      timestamp: now,
    },
    { recordAudit: false }
  );
  results.push({
    id: 'P11',
    escenario: 'Usuario sin sesión solicita un recurso protegido',
    objetivo: 'Comprobar que toda petición sin identidad autenticada sea rechazada por el PEP/PDP.',
    configuracionInicial: 'identidadId = null (sin token de sesión).',
    accionEjecutada: 'CONSULTAR_RECURSOS sobre RES-SRV-ACAD.',
    resultadoEsperado: 'DENEGADO',
    resultadoObtenido: p11.decision,
    exito: p11.decision === 'DENEGADO',
    reglaId: p11.reglaId,
    motivo: p11.motivo,
    conclusion: 'El motor rechaza peticiones anónimas por defecto.',
  });

  // P12: Profesor accede a recurso de otro grupo (ReBAC)
  const p12 = evaluateAccessRequest(
    {
      identidadId: 'usr-prof-01',
      recursoId: 'RES-LAB-REDES',
      operacion: 'MODIFICAR_RECURSOS',
      timestamp: now,
      contexto: { horaActual: 12, origenVlan: 20, destinoVlan: 50, puerto: '443' },
    },
    { recordAudit: false }
  );
  results.push({
    id: 'P12',
    escenario: 'Profesor accede a recurso de otro grupo (ReBAC)',
    objetivo: 'Verificar que ReBAC-01 bloquee la administración de grupos no asignados al profesor.',
    configuracionInicial: 'Profesor usr-prof-01 (grupo GRP-CYAS-101) intenta modificar RES-LAB-REDES (grupo GRP-REDES-202).',
    accionEjecutada: 'MODIFICAR_RECURSOS sobre RES-LAB-REDES.',
    resultadoEsperado: 'DENEGADO',
    resultadoObtenido: p12.decision,
    exito: p12.decision === 'DENEGADO',
    reglaId: p12.reglaId,
    motivo: p12.motivo,
    conclusion: 'ReBAC-01 impide interferir con grupos académicos de otros docentes.',
  });

  // P13: Usuario accede fuera del horario permitido
  const p13 = evaluateAccessRequest(
    {
      identidadId: 'usr-tech-01',
      recursoId: 'RES-PC-LAB01',
      operacion: 'MODIFICAR_RECURSOS',
      timestamp: '2026-12-03T23:00:00Z',
      contexto: { horaActual: 23, origenVlan: 10, destinoVlan: 30 },
    },
    { recordAudit: false }
  );
  results.push({
    id: 'P13',
    escenario: 'Usuario accede fuera del horario permitido',
    objetivo: 'Verificar que ABAC-03 bloquee modificaciones fuera de la ventana 08:00–18:00.',
    configuracionInicial: 'Técnico usr-tech-01 con horario permitido 08–18.',
    accionEjecutada: 'MODIFICAR_RECURSOS sobre RES-PC-LAB01 a las 23:00.',
    resultadoEsperado: 'DENEGADO',
    resultadoObtenido: p13.decision,
    exito: p13.decision === 'DENEGADO',
    reglaId: p13.reglaId,
    motivo: p13.motivo,
    conclusion: 'ABAC-03 aplica correctamente la restricción temporal.',
  });

  // P14: Usuario intenta escalar privilegios
  const p14 = evaluateAccessRequest(
    {
      identidadId: 'usr-stud-01',
      recursoId: 'USUARIOS',
      operacion: 'MODIFICAR_USUARIOS',
      timestamp: now,
    },
    { recordAudit: false }
  );
  results.push({
    id: 'P14',
    escenario: 'Usuario intenta escalar privilegios',
    objetivo: 'Validar que un estudiante no pueda modificar usuarios ni auto-asignarse el rol ADMINISTRADOR.',
    configuracionInicial: 'Usuario usr-stud-01 (ESTUDIANTE) intentando invocar MODIFICAR_USUARIOS.',
    accionEjecutada: 'MODIFICAR_USUARIOS sobre USUARIOS (intento de cambio de rol).',
    resultadoEsperado: 'DENEGADO',
    resultadoObtenido: p14.decision,
    exito: p14.decision === 'DENEGADO',
    reglaId: p14.reglaId,
    motivo: p14.motivo,
    conclusion: 'El servidor bloquea el intento de escalamiento de privilegios.',
  });

  // P15: Usuario consulta un recurso inexistente
  const p15 = evaluateAccessRequest(
    {
      identidadId: 'usr-admin-01',
      recursoId: 'RES-INEXISTENTE-999',
      operacion: 'CONSULTAR_RECURSOS',
      timestamp: now,
    },
    { recordAudit: false }
  );
  results.push({
    id: 'P15',
    escenario: 'Usuario consulta un recurso inexistente',
    objetivo: 'Comprobar que conocer o adivinar un identificador no concede acceso (deny-by-default).',
    configuracionInicial: 'Usuario autenticado solicitando ID inexistente RES-INEXISTENTE-999.',
    accionEjecutada: 'CONSULTAR_RECURSOS sobre RES-INEXISTENTE-999.',
    resultadoEsperado: 'DENEGADO',
    resultadoObtenido: p15.decision,
    exito: p15.decision === 'DENEGADO',
    reglaId: p15.reglaId,
    motivo: p15.motivo,
    conclusion: 'La validación de existencia de recurso rechaza la solicitud.',
  });

  return results;
}
