import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { runSecurityTestSuite } from '../engine/securityTests';
import { evaluateIotOperation } from '../engine/pdpEngine';
import { handleApiRequest } from '../router';
import { createAppServer } from '../server';
import { getStore, resetStore } from '../store/memoryStore';
import { loadLocalEnv, parseEnvContent } from '../utils/env';
import { resolveRuntimeSecret } from '../utils/security';
import { generateTotp } from '../utils/totp';

async function loginAs(correo: string, withMfa = true): Promise<string> {
  const store = getStore();
  const target = store.users.find((u) => u.correo.toLowerCase() === correo.toLowerCase());
  const mfaCode =
    withMfa && target?.mfaSecret ? generateTotp(target.mfaSecret) : undefined;
  const res = await handleApiRequest({
    method: 'POST',
    path: '/api/auth/login',
    query: {},
    headers: {},
    body: {
      correo,
      password: 'LabDemo#2026',
      mfaCode,
    },
  });
  expect(res.status).toBe(200);
  return (res.body as { token: string }).token;
}

describe('Suite de pruebas de seguridad CyAS (P01–P15 + PEP + IoT + Auditoría)', () => {
  beforeEach(() => {
    resetStore();
  });

  it('ejecuta y aprueba los 15 casos de prueba obligatorios (P01–P15)', () => {
    const results = runSecurityTestSuite();
    expect(results).toHaveLength(15);
    for (const tc of results) {
      expect(tc.exito, `Fallo en ${tc.id} (${tc.escenario}): ${tc.motivo}`).toBe(true);
      expect(tc.resultadoObtenido).toBe(tc.resultadoEsperado);
    }
  });

  it('autenticación y TOTP RFC 6238: enrola primer acceso, valida TOTP, bloquea replay y oculta secretos tras enrolamiento', async () => {
    // 1. Primer login de admin sin código TOTP -> mfaRequired + mfaEnrollmentRequired + otpauthUri + challengeToken
    const step1 = await handleApiRequest({
      method: 'POST',
      path: '/api/auth/login',
      query: {},
      headers: {},
      body: { correo: 'admin.lab@demo.buap.edu', password: 'LabDemo#2026' },
    });
    expect(step1.status).toBe(200);
    const step1Body = step1.body as {
      mfaRequired?: boolean;
      mfaEnrollmentRequired?: boolean;
      challengeToken?: string;
      otpauthUri?: string;
      manualKey?: string;
      mfaDemoCode?: string;
    };
    expect(step1Body.mfaRequired).toBe(true);
    expect(step1Body.mfaEnrollmentRequired).toBe(true);
    expect(step1Body.challengeToken).toBeTruthy();
    expect(step1Body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
    expect(step1Body.manualKey).toBeTruthy();
    expect(step1Body.mfaDemoCode).toBeUndefined();

    // 2. Código TOTP incorrecto vía challengeToken -> 401
    const badMfa = await handleApiRequest({
      method: 'POST',
      path: '/api/auth/login',
      query: {},
      headers: {},
      body: { challengeToken: step1Body.challengeToken, mfaCode: '000000' },
    });
    expect(badMfa.status).toBe(401);

    // 3. Código TOTP real RFC 6238 -> 200 y marca mfaConfigurado = true
    const admin = getStore().users.find((u) => u.id === 'usr-admin-01')!;
    const validCode = generateTotp(admin.mfaSecret!);
    const okLogin = await handleApiRequest({
      method: 'POST',
      path: '/api/auth/login',
      query: {},
      headers: {},
      body: { challengeToken: step1Body.challengeToken, mfaCode: validCode },
    });
    expect(okLogin.status).toBe(200);
    const okBody = okLogin.body as { token?: string; user?: Record<string, unknown> };
    expect(okBody.token).toBeTruthy();
    expect(okBody.user?.mfaConfigurado).toBe(true);
    expect(okBody.user?.mfaSecret).toBeUndefined();
    expect(okBody.user?.passwordHash).toBeUndefined();

    // 4. Segundo login ya enrolado: jamás vuelve a exponer otpauthUri ni manualKey
    const secondStep1 = await handleApiRequest({
      method: 'POST',
      path: '/api/auth/login',
      query: {},
      headers: {},
      body: { correo: 'admin.lab@demo.buap.edu', password: 'LabDemo#2026' },
    });
    expect(secondStep1.status).toBe(200);
    const secondBody = secondStep1.body as {
      mfaRequired?: boolean;
      mfaEnrollmentRequired?: boolean;
      challengeToken?: string;
      otpauthUri?: string;
      manualKey?: string;
    };
    expect(secondBody.mfaRequired).toBe(true);
    expect(secondBody.mfaEnrollmentRequired).toBe(false);
    expect(secondBody.otpauthUri).toBeUndefined();
    expect(secondBody.manualKey).toBeUndefined();

    // 5. Reutilizar el mismo código TOTP en la misma ventana -> bloqueado por anti-replay (401)
    const replayAttempt = await handleApiRequest({
      method: 'POST',
      path: '/api/auth/login',
      query: {},
      headers: {},
      body: { challengeToken: secondBody.challengeToken, mfaCode: validCode },
    });
    expect(replayAttempt.status).toBe(401);
    expect((replayAttempt.body as { reglaId?: string }).reglaId).toBe('AUTH-MFA-REPLAY');

    // 6. Cuenta deshabilitada -> 403
    const disabled = await handleApiRequest({
      method: 'POST',
      path: '/api/auth/login',
      query: {},
      headers: {},
      body: { correo: 'estudiante.inactivo@demo.buap.edu', password: 'LabDemo#2026' },
    });
    expect(disabled.status).toBe(403);
  });

  it('Parte 6 (anti-spoofing A03): rechaza cabecera x-ms-client-principal falsificada cuando Easy Auth no está habilitado', async () => {
    const forgedPrincipal = Buffer.from(
      JSON.stringify({ userDetails: 'admin.lab@demo.buap.edu' }),
      'utf8'
    ).toString('base64');

    const prevEasyAuth = process.env.WEBSITE_AUTH_ENABLED;
    const prevAllow = process.env.ALLOW_EASY_AUTH_HEADER;
    try {
      delete process.env.WEBSITE_AUTH_ENABLED;
      delete process.env.ALLOW_EASY_AUTH_HEADER;

      // Sin Easy Auth habilitado, el intento de suplantar al admin vía header debe ser rechazado (401)
      const spoofUsers = await handleApiRequest({
        method: 'GET',
        path: '/api/users',
        query: {},
        headers: { 'x-ms-client-principal': forgedPrincipal },
        body: null,
      });
      expect(spoofUsers.status).toBe(401);

      const spoofMe = await handleApiRequest({
        method: 'GET',
        path: '/api/auth/me',
        query: {},
        headers: { 'x-ms-client-principal': forgedPrincipal },
        body: null,
      });
      expect(spoofMe.status).toBe(401);

      // Con WEBSITE_AUTH_ENABLED=True (proxy Easy Auth en Azure), sí resuelve la identidad
      process.env.WEBSITE_AUTH_ENABLED = 'True';
      const easyAuthMe = await handleApiRequest({
        method: 'GET',
        path: '/api/auth/me',
        query: {},
        headers: { 'x-ms-client-principal': forgedPrincipal },
        body: null,
      });
      expect(easyAuthMe.status).toBe(200);
      expect(
        (easyAuthMe.body as { session: { proveedor: string; rol: string } }).session.proveedor
      ).toBe('MICROSOFT_ENTRA_ID');
    } finally {
      if (prevEasyAuth === undefined) delete process.env.WEBSITE_AUTH_ENABLED;
      else process.env.WEBSITE_AUTH_ENABLED = prevEasyAuth;
      if (prevAllow === undefined) delete process.env.ALLOW_EASY_AUTH_HEADER;
      else process.env.ALLOW_EASY_AUTH_HEADER = prevAllow;
    }
  });

  it('PEP en servidor: bloquea escalamiento de privilegios y modificación de políticas desde estudiante (P02, P14)', async () => {
    const studentToken = await loginAs('estudiante.cyas@demo.buap.edu', false);

    // Intento de modificar políticas -> 403
    const policyAttempt = await handleApiRequest({
      method: 'PATCH',
      path: '/api/policies',
      query: {},
      headers: { authorization: `Bearer ${studentToken}` },
      body: { type: 'ABAC', id: 'ABAC-02', activa: false },
    });
    expect(policyAttempt.status).toBe(403);

    // Intento de auto-asignarse rol ADMINISTRADOR -> 403
    const escalationAttempt = await handleApiRequest({
      method: 'PATCH',
      path: '/api/users/usr-stud-01',
      query: {},
      headers: { authorization: `Bearer ${studentToken}` },
      body: { rol: 'ADMINISTRADOR' },
    });
    expect(escalationAttempt.status).toBe(403);
  });

  it('Auditoría inmutable: bloquea eliminación de registros incluso para Auditor y Administrador (P06)', async () => {
    const auditorToken = await loginAs('auditor.fcc@demo.buap.edu', true);
    const adminToken = await loginAs('admin.lab@demo.buap.edu', true);

    const audDel = await handleApiRequest({
      method: 'DELETE',
      path: '/api/audit',
      query: {},
      headers: { authorization: `Bearer ${auditorToken}` },
      body: null,
    });
    expect(audDel.status).toBe(403);

    const admDel = await handleApiRequest({
      method: 'DELETE',
      path: '/api/audit',
      query: {},
      headers: { authorization: `Bearer ${adminToken}` },
      body: null,
    });
    expect(admDel.status).toBe(403);

    // Debe haber quedado registrado el intento en la bitácora
    const store = getStore();
    expect(store.auditLog.some((e) => e.reglaId === 'AUDIT-IMMUTABLE')).toBe(true);

    // H08: /api/dashboard no debe filtrar eventos globales de otros usuarios a perfiles sin CONSULTAR_AUDITORIA
    const studentToken = await loginAs('estudiante.cyas@demo.buap.edu', false);
    const studDash = await handleApiRequest({
      method: 'GET',
      path: '/api/dashboard',
      query: {},
      headers: { authorization: `Bearer ${studentToken}` },
      body: null,
    });
    expect(studDash.status).toBe(200);
    const studRecent = (studDash.body as { recentEvents: Array<{ identidad: string }> }).recentEvents;
    expect(studRecent.length).toBeGreaterThanOrEqual(1);
    expect(studRecent.every((e) => e.identidad.startsWith('usr-stud-01 '))).toBe(true);

    const audDash = await handleApiRequest({
      method: 'GET',
      path: '/api/dashboard',
      query: {},
      headers: { authorization: `Bearer ${auditorToken}` },
      body: null,
    });
    expect(audDash.status).toBe(200);
    const audRecent = (audDash.body as { recentEvents: Array<{ identidad: string }> }).recentEvents;
    expect(audRecent.some((e) => e.identidad.startsWith('usr-admin-01 '))).toBe(true);
  });

  it('Simulación IoT (Parte 7): ejecuta las 5 pruebas obligatorias', async () => {
    // 1. Usuario autorizado abre cerradura
    const t1 = evaluateIotOperation({
      identidadId: 'usr-prof-01',
      deviceId: 'IOT-LOCK-01',
      iotOperacion: 'ABRIR_CERRADURA',
    });
    expect(t1.decision).toBe('PERMITIDO');

    // 2. Usuario sin permisos intenta activar dispositivo
    const t2 = evaluateIotOperation({
      identidadId: 'usr-stud-01',
      deviceId: 'IOT-LOCK-01',
      iotOperacion: 'ACTIVAR_DISPOSITIVO',
    });
    expect(t2.decision).toBe('DENEGADO');

    // 3. Dispositivo deshabilitado intenta operar
    const store = getStore();
    const lock = store.iotDevices.find((d) => d.id === 'IOT-LOCK-01')!;
    lock.estado = 'DESHABILITADO';
    const t3 = evaluateIotOperation({
      identidadId: 'usr-prof-01',
      deviceId: 'IOT-LOCK-01',
      iotOperacion: 'ABRIR_CERRADURA',
    });
    expect(t3.decision).toBe('DENEGADO');
    expect(t3.reglaId).toBe('ABAC-04-DEV-DISABLED');

    // 4. Administrador modifica permisos de dispositivo
    const t4 = evaluateIotOperation({
      identidadId: 'usr-admin-01',
      deviceId: 'IOT-LOCK-01',
      iotOperacion: 'MODIFICAR_PERMISOS',
    });
    expect(t4.decision).toBe('PERMITIDO');

    // 5. Operación no autorizada quedó registrada en auditoría
    expect(store.auditLog.some((e) => e.recurso === 'IOT-LOCK-01' && e.resultado === 'DENEGADO')).toBe(true);

    // 6. H06: Técnico en dispositivo IoT asignado cumple ABAC-03 (permitido a las 11:00, denegado a las 23:00)
    lock.estado = 'ACTIVO';
    const techToken = await loginAs('tecnico.lab@demo.buap.edu', true);
    const iotTechOk = await handleApiRequest({
      method: 'POST',
      path: '/api/iot/IOT-LOCK-01/action',
      query: {},
      headers: { authorization: `Bearer ${techToken}` },
      body: { iotOperacion: 'ABRIR_CERRADURA', horaActual: 11 },
    });
    expect(iotTechOk.status).toBe(200);

    const iotTechLate = await handleApiRequest({
      method: 'POST',
      path: '/api/iot/IOT-LOCK-01/action',
      query: {},
      headers: { authorization: `Bearer ${techToken}` },
      body: { iotOperacion: 'ABRIR_CERRADURA', horaActual: 23 },
    });
    expect(iotTechLate.status).toBe(403);
    expect((iotTechLate.body as { decision: { reglaId: string } }).decision.reglaId).toBe('ABAC-03-SCHEDULE');

    // 7. H07: Petición anónima a /api/iot/:id/action devuelve HTTP 401 (no 403)
    const iotAnon = await handleApiRequest({
      method: 'POST',
      path: '/api/iot/IOT-LOCK-01/action',
      query: {},
      headers: {},
      body: { iotOperacion: 'ABRIR_CERRADURA' },
    });
    expect(iotAnon.status).toBe(401);
  });

  it('Endurecimiento de entradas y secretos: bloquea prototype pollution, entradas de red inválidas y firma sesiones sin secretos fijos', async () => {
    const adminToken = await loginAs('admin.lab@demo.buap.edu', true);
    expect(adminToken.split('.')).toHaveLength(2);

    // Intento de prototype pollution en matriz RBAC -> 400
    const protoAttempt = await handleApiRequest({
      method: 'PATCH',
      path: '/api/policies',
      query: {},
      headers: { authorization: `Bearer ${adminToken}` },
      body: { type: 'RBAC', operacion: '__proto__', rol: 'ADMINISTRADOR', permiso: 'SI' },
    });
    expect(protoAttempt.status).toBe(400);

    // Protocolo inválido en simulador de red -> 400
    const badProto = await handleApiRequest({
      method: 'POST',
      path: '/api/network/simulate',
      query: {},
      headers: { authorization: `Bearer ${adminToken}` },
      body: { origenVlan: 30, destinoVlan: 10, puerto: '443', protocolo: 'SSH' },
    });
    expect(badProto.status).toBe(400);

    // VLAN no entera en simulador de red -> 400
    const badVlan = await handleApiRequest({
      method: 'POST',
      path: '/api/network/simulate',
      query: {},
      headers: { authorization: `Bearer ${adminToken}` },
      body: { origenVlan: 'invalid', destinoVlan: 10, puerto: '443', protocolo: 'TCP' },
    });
    expect(badVlan.status).toBe(400);
  });

  it('Servidor unificado HTTP (App Service B1/F1): sirve SPA + /api con cabeceras de seguridad, bloquea traversal y cuerpos > 1 MB', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cyas-server-'));
    const indexPath = path.join(tmpDir, 'index.html');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Directorio temporal controlado por os.mkdtempSync en pruebas
    fs.writeFileSync(indexPath, '<!doctype html><html><body>CyAS SPA</body></html>', 'utf8');

    const server = createAppServer({ staticDir: tmpDir });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const addr = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      const homeRes = await fetch(`${baseUrl}/`);
      expect(homeRes.status).toBe(200);
      expect(await homeRes.text()).toContain('CyAS SPA');
      expect(homeRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(homeRes.headers.get('x-frame-options')).toBe('DENY');
      expect(homeRes.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
      expect(homeRes.headers.get('strict-transport-security')).toContain('max-age=31536000');
      expect(homeRes.headers.get('permissions-policy')).toContain('camera=()');
      expect(homeRes.headers.get('content-security-policy')).toContain("default-src 'self'");
      expect(homeRes.headers.get('x-permitted-cross-domain-policies')).toBe('none');
      expect(homeRes.headers.get('cross-origin-opener-policy')).toBe('same-origin');
      expect(homeRes.headers.get('cross-origin-resource-policy')).toBe('same-origin');
      expect(homeRes.headers.get('x-dns-prefetch-control')).toBe('off');

      const healthRes = await fetch(`${baseUrl}/api/health`);
      expect(healthRes.status).toBe(200);
      expect(healthRes.headers.get('cache-control')).toBe('no-store');
      expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
      const healthBody = (await healthRes.json()) as { ok?: boolean };
      expect(healthBody.ok).toBe(true);

      const traversalBody = await new Promise<string>((resolve, reject) => {
        const req = http.get(`${baseUrl}/../../etc/passwd`, (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        });
        req.on('error', reject);
      });
      expect(traversalBody).not.toContain('root:');

      const oversized = JSON.stringify({ correo: 'a@demo.buap.edu', pad: 'x'.repeat(1024 * 1024 + 64) });
      const bigRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: oversized,
      });
      expect(bigRes.status).toBe(413);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Identidades, auditoría por fecha e IoT: edita información de usuario, filtra bitácora por YYYY-MM-DD y actualiza roles IoT', async () => {
    const adminToken = await loginAs('admin.lab@demo.buap.edu', true);
    const studentToken = await loginAs('estudiante.cyas@demo.buap.edu', false);

    // 1. Edición de nombre, departamento y MFA por administrador -> 200 y persiste
    const editRes = await handleApiRequest({
      method: 'PATCH',
      path: '/api/users/usr-stud-01',
      query: {},
      headers: { authorization: `Bearer ${adminToken}` },
      body: { nombre: 'Andrea López Actualizada', departamento: 'Redes', mfaHabilitado: true },
    });
    expect(editRes.status).toBe(200);
    const updatedUser = (editRes.body as { user: { nombre: string; departamento: string; mfaHabilitado: boolean } }).user;
    expect(updatedUser.nombre).toBe('Andrea López Actualizada');
    expect(updatedUser.departamento).toBe('Redes');
    expect(updatedUser.mfaHabilitado).toBe(true);

    const store = getStore();
    const persisted = store.users.find((u) => u.id === 'usr-stud-01')!;
    expect(persisted.nombre).toBe('Andrea López Actualizada');
    expect(persisted.departamento).toBe('Redes');
    expect(persisted.mfaHabilitado).toBe(true);

    // 1b. Protección anti-self-lockout: el admin activo no puede deshabilitarse ni degradarse
    const selfDisable = await handleApiRequest({
      method: 'PATCH',
      path: '/api/users/usr-admin-01',
      query: {},
      headers: { authorization: `Bearer ${adminToken}` },
      body: { estado: 'DESHABILITADO' },
    });
    expect(selfDisable.status).toBe(400);

    const selfDemote = await handleApiRequest({
      method: 'PATCH',
      path: '/api/users/usr-admin-01',
      query: {},
      headers: { authorization: `Bearer ${adminToken}` },
      body: { rol: 'ESTUDIANTE' },
    });
    expect(selfDemote.status).toBe(400);

    // 2. Filtro de auditoría por rango YYYY-MM-DD (seed events están en 2026-12-03)
    const dec03Res = await handleApiRequest({
      method: 'GET',
      path: '/api/audit',
      query: { fechaDesde: '2026-12-03', fechaHasta: '2026-12-03' },
      headers: { authorization: `Bearer ${adminToken}` },
      body: null,
    });
    expect(dec03Res.status).toBe(200);
    const dec03Events = (dec03Res.body as { events: Array<{ id: string; timestamp: string }> }).events;
    expect(dec03Events.length).toBeGreaterThanOrEqual(3);
    expect(dec03Events.every((e) => e.timestamp.startsWith('2026-12-03'))).toBe(true);

    const dec04Res = await handleApiRequest({
      method: 'GET',
      path: '/api/audit',
      query: { fechaDesde: '2026-12-04', fechaHasta: '2026-12-04' },
      headers: { authorization: `Bearer ${adminToken}` },
      body: null,
    });
    expect(dec04Res.status).toBe(200);
    expect((dec04Res.body as { events: unknown[] }).events).toHaveLength(0);

    // 2b. Filtros por rol y búsqueda libre (reglaId/operación/motivo)
    const roleFilterRes = await handleApiRequest({
      method: 'GET',
      path: '/api/audit',
      query: { rol: 'ESTUDIANTE', busqueda: 'RBAC-DENY' },
      headers: { authorization: `Bearer ${adminToken}` },
      body: null,
    });
    expect(roleFilterRes.status).toBe(200);
    const roleFiltered = (roleFilterRes.body as { events: Array<{ rol: string; reglaId: string }> }).events;
    expect(roleFiltered.length).toBeGreaterThanOrEqual(1);
    expect(roleFiltered.every((e) => e.rol === 'ESTUDIANTE' && e.reglaId === 'RBAC-DENY')).toBe(true);

    // 3. Modificación de rolesPermitidos en IoT por admin (200) y bloqueo a estudiante (403)
    const iotAdminRes = await handleApiRequest({
      method: 'PATCH',
      path: '/api/iot/IOT-LOCK-01',
      query: {},
      headers: { authorization: `Bearer ${adminToken}` },
      body: { rolesPermitidos: ['ADMINISTRADOR', 'PROFESOR', 'TECNICO', 'AUDITOR'] },
    });
    expect(iotAdminRes.status).toBe(200);
    expect(
      (iotAdminRes.body as { device: { rolesPermitidos: string[] } }).device.rolesPermitidos
    ).toContain('AUDITOR');

    const iotStudRes = await handleApiRequest({
      method: 'PATCH',
      path: '/api/iot/IOT-LOCK-01',
      query: {},
      headers: { authorization: `Bearer ${studentToken}` },
      body: { rolesPermitidos: ['ADMINISTRADOR', 'ESTUDIANTE'] },
    });
    expect(iotStudRes.status).toBe(403);
  });

  it('Partes 4 y 5 (PDP/ABAC/ACL): permite mantenimiento técnico acotado (ACL-08) evitando function creep y salto de VLAN, bloquea CRITICO a profesor y protege RBAC contra prototipos', async () => {
    const techToken = await loginAs('tecnico.lab@demo.buap.edu', true);
    const profToken = await loginAs('profesor.cyas@demo.buap.edu', true);

    // 1. Técnico en ResourcesPage modifica su equipo asignado RES-PC-LAB01 (VLAN 50 -> 30, 11:00) -> 200 PERMITIDO
    const techOk = await handleApiRequest({
      method: 'PATCH',
      path: '/api/resources/RES-PC-LAB01',
      query: {},
      headers: { authorization: `Bearer ${techToken}` },
      body: { estado: 'MANTENIMIENTO', horaActual: 11 },
    });
    expect(techOk.status).toBe(200);
    expect((techOk.body as { decision: { reglaId: string } }).decision.reglaId).toBe('PDP-ALLOW');

    // 2. Técnico fuera de horario (23:00) -> 403 ABAC-03-SCHEDULE
    const techLate = await handleApiRequest({
      method: 'PATCH',
      path: '/api/resources/RES-PC-LAB01',
      query: {},
      headers: { authorization: `Bearer ${techToken}` },
      body: { estado: 'ACTIVO', horaActual: 23 },
    });
    expect(techLate.status).toBe(403);
    expect((techLate.body as { decision: { reglaId: string } }).decision.reglaId).toBe('ABAC-03-SCHEDULE');

    // 3. Sin salto lateral a VLAN 20 (RES-PC-LAB02) ni VLAN 10 (RES-SRV-ADMIN) -> 403
    const techVlan20 = await handleApiRequest({
      method: 'PATCH',
      path: '/api/resources/RES-PC-LAB02',
      query: {},
      headers: { authorization: `Bearer ${techToken}` },
      body: { estado: 'MANTENIMIENTO', horaActual: 11 },
    });
    expect(techVlan20.status).toBe(403);

    const techVlan10 = await handleApiRequest({
      method: 'PATCH',
      path: '/api/resources/RES-SRV-ADMIN',
      query: {},
      headers: { authorization: `Bearer ${techToken}` },
      body: { estado: 'MANTENIMIENTO', horaActual: 11 },
    });
    expect(techVlan10.status).toBe(403);

    // 4. ACL-08 solo permite TCP 443/5985 hacia VLAN 30; rechaza SSH (22), RDP (3389), UDP y ANY
    const acl443 = await handleApiRequest({
      method: 'POST',
      path: '/api/network/simulate',
      query: {},
      headers: { authorization: `Bearer ${techToken}` },
      body: { origenVlan: 50, destinoVlan: 30, puerto: '443', protocolo: 'TCP' },
    });
    expect(acl443.status).toBe(200);
    expect((acl443.body as { result: { permitido: boolean; reglaId: string } }).result.permitido).toBe(true);
    expect((acl443.body as { result: { reglaId: string } }).result.reglaId).toBe('ACL-08');

    for (const blocked of [
      { origenVlan: 50, destinoVlan: 30, puerto: '22', protocolo: 'TCP' },
      { origenVlan: 50, destinoVlan: 30, puerto: '3389', protocolo: 'TCP' },
      { origenVlan: 50, destinoVlan: 30, puerto: '443', protocolo: 'UDP' },
      { origenVlan: 50, destinoVlan: 30, puerto: 'ANY', protocolo: 'TCP' },
      { origenVlan: 50, destinoVlan: 10, puerto: '443', protocolo: 'TCP' },
      { origenVlan: 50, destinoVlan: 20, puerto: '443', protocolo: 'TCP' },
    ]) {
      const res = await handleApiRequest({
        method: 'POST',
        path: '/api/network/simulate',
        query: {},
        headers: { authorization: `Bearer ${techToken}` },
        body: blocked,
      });
      expect(res.status).toBe(200);
      expect((res.body as { result: { permitido: boolean } }).result.permitido).toBe(false);
    }

    // 5. ABAC-02 bloquea recurso CRITICO para PROFESOR
    const profCrit = await handleApiRequest({
      method: 'POST',
      path: '/api/evaluate',
      query: {},
      headers: { authorization: `Bearer ${profToken}` },
      body: { recursoId: 'RES-SRV-ADMIN', operacion: 'CONSULTAR_RECURSOS' },
    });
    expect(profCrit.status).toBe(200);
    expect((profCrit.body as { decision: { decision: string; reglaId: string } }).decision.decision).toBe('DENEGADO');
    expect((profCrit.body as { decision: { reglaId: string } }).decision.reglaId).toBe('ABAC-02-CLASS');

    // 6. Operación desconocida o propiedad de prototipo -> denegar por defecto (RBAC-DENY)
    const protoOp = await handleApiRequest({
      method: 'POST',
      path: '/api/evaluate',
      query: {},
      headers: { authorization: `Bearer ${profToken}` },
      body: { recursoId: 'RES-SRV-ACAD', operacion: 'toString' },
    });
    expect(protoOp.status).toBe(200);
    expect((protoOp.body as { decision: { decision: string; reglaId: string } }).decision.decision).toBe('DENEGADO');
    expect((protoOp.body as { decision: { reglaId: string } }).decision.reglaId).toBe('RBAC-DENY');
  });
});

describe('Gestión de secretos (.env, .gitignore y validación estricta)', () => {
  it('parseEnvContent y loadLocalEnv cargan variables locales sin sobrescribir process.env ni actuar en producción', () => {
    const parsed = parseEnvContent(
      [
        '# comentario',
        'PORT=7075 # inline comment',
        'export CORS_ORIGIN="http://localhost:5173"',
        "SINGLE_QUOTED='valor con espacios'",
        'EMPTY_VAR=',
      ].join('\n')
    );
    expect(parsed.PORT).toBe('7075');
    expect(parsed.CORS_ORIGIN).toBe('http://localhost:5173');
    expect(parsed.SINGLE_QUOTED).toBe('valor con espacios');
    expect(parsed.EMPTY_VAR).toBe('');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cyas-env-'));
    const envFile = path.join(tmpDir, '.env');
    const prevFoo = process.env.CYAS_TEST_VAR_A;
    const prevExisting = process.env.CYAS_TEST_VAR_EXISTING;
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Ruta temporal controlada por os.mkdtempSync en pruebas
      fs.writeFileSync(
        envFile,
        'CYAS_TEST_VAR_A=desde_env\nCYAS_TEST_VAR_EXISTING=no_sobrescribir\n',
        'utf8'
      );
      process.env.CYAS_TEST_VAR_EXISTING = 'valor_azure';
      delete process.env.CYAS_TEST_VAR_A;

      const loaded = loadLocalEnv({ envPath: envFile, force: true });
      expect(loaded).toContain('CYAS_TEST_VAR_A');
      expect(loaded).not.toContain('CYAS_TEST_VAR_EXISTING');
      expect(process.env.CYAS_TEST_VAR_A).toBe('desde_env');
      expect(process.env.CYAS_TEST_VAR_EXISTING).toBe('valor_azure');

      // En producción no debe cargar archivos .env automáticamente
      delete process.env.CYAS_TEST_VAR_A;
      process.env.NODE_ENV = 'production';
      expect(loadLocalEnv({ envPath: envFile })).toEqual([]);
      expect(process.env.CYAS_TEST_VAR_A).toBeUndefined();
    } finally {
      if (prevFoo === undefined) delete process.env.CYAS_TEST_VAR_A;
      else process.env.CYAS_TEST_VAR_A = prevFoo;
      if (prevExisting === undefined) delete process.env.CYAS_TEST_VAR_EXISTING;
      else process.env.CYAS_TEST_VAR_EXISTING = prevExisting;
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('resolveRuntimeSecret rechaza secretos faltantes o marcadores débiles cuando STRICT_SECRETS=true', () => {
    const prevStrict = process.env.STRICT_SECRETS;
    const prevSecret = process.env.SESSION_SIGNING_SECRET;
    try {
      process.env.STRICT_SECRETS = 'true';
      delete process.env.SESSION_SIGNING_SECRET;
      expect(() => resolveRuntimeSecret('SESSION_SIGNING_SECRET', 32)).toThrow();

      process.env.SESSION_SIGNING_SECRET = 'changeme';
      expect(() => resolveRuntimeSecret('SESSION_SIGNING_SECRET', 32)).toThrow();

      process.env.SESSION_SIGNING_SECRET = 'corta';
      expect(() => resolveRuntimeSecret('SESSION_SIGNING_SECRET', 32)).toThrow();

      const validSecret = randomBytes(16).toString('hex');
      process.env.SESSION_SIGNING_SECRET = validSecret;
      expect(resolveRuntimeSecret('SESSION_SIGNING_SECRET', 32)).toBe(validSecret);

      process.env.STRICT_SECRETS = 'false';
      delete process.env.SESSION_SIGNING_SECRET;
      const ephemeral = resolveRuntimeSecret('SESSION_SIGNING_SECRET', 32);
      expect(ephemeral).toMatch(/^[a-f0-9]{64}$/);
    } finally {
      if (prevStrict === undefined) delete process.env.STRICT_SECRETS;
      else process.env.STRICT_SECRETS = prevStrict;
      if (prevSecret === undefined) delete process.env.SESSION_SIGNING_SECRET;
      else process.env.SESSION_SIGNING_SECRET = prevSecret;
    }
  });

  it('.gitignore y plantillas .env.example protegen archivos sensibles sin contener secretos reales', () => {
    const repoRoot = path.resolve(__dirname, '../../..');
    const gitignore = fs.readFileSync(path.join(repoRoot, '.gitignore'), 'utf8');
    for (const requiredPattern of [
      '.env',
      '.env.*',
      '*.env',
      '!.env.example',
      '*.PublishSettings',
      '*.publishsettings',
      'local.settings.json',
      '*.pem',
      '*.key',
    ]) {
      expect(gitignore).toContain(requiredPattern);
    }

    const apiEnvExample = parseEnvContent(
      fs.readFileSync(path.join(repoRoot, 'api/.env.example'), 'utf8')
    );
    expect(apiEnvExample.SESSION_SIGNING_SECRET).toBe('');
    expect(apiEnvExample.PASSWORD_HASH_SALT).toBe('');

    const appEnvExample = fs.readFileSync(path.join(repoRoot, 'app/.env.example'), 'utf8');
    expect(appEnvExample).toContain('VITE_');
  });
});

describe('Endurecimiento contra descubrimiento interno, recursos docentes y TOTP en perfil', () => {
  beforeEach(() => {
    resetStore();
  });

  it('/api/auth/session evita 401 en carga inicial y /api/auth/profiles está bloqueado por defecto (anti-enumeración)', async () => {
    const anonSession = await handleApiRequest({
      method: 'GET',
      path: '/api/auth/session',
      query: {},
      headers: {},
      body: null,
    });
    expect(anonSession.status).toBe(200);
    expect((anonSession.body as { authenticated: boolean }).authenticated).toBe(false);

    const publicProfiles = await handleApiRequest({
      method: 'GET',
      path: '/api/auth/profiles',
      query: {},
      headers: {},
      body: null,
    });
    expect(publicProfiles.status).toBe(404);

    const profToken = await loginAs('profesor.cyas@demo.buap.edu', true);
    const authSession = await handleApiRequest({
      method: 'GET',
      path: '/api/auth/session',
      query: {},
      headers: { authorization: `Bearer ${profToken}` },
      body: null,
    });
    expect(authSession.status).toBe(200);
    const body = authSession.body as {
      authenticated: boolean;
      user: { id: string; gruposAcademicos: string[] };
      permissions: Array<{ operacion: string; permiso: string }>;
    };
    expect(body.authenticated).toBe(true);
    expect(body.user.id).toBe('usr-prof-01');
    expect(body.user.gruposAcademicos).toContain('GRP-CYAS-101');
    expect(body.permissions.length).toBe(10);
  });

  it('Recursos docentes (ReBAC-01 + ACL-04): permite al docente gestionar su propia plataforma académica y bloquea grupos ajenos y servidores críticos', async () => {
    const profCyasToken = await loginAs('profesor.cyas@demo.buap.edu', true);
    const profRedesToken = await loginAs('profesor.redes@demo.buap.edu', true);

    // Dr. Carlos Méndez (GRP-CYAS-101) modifica RES-SRV-ACAD en horario permitido -> 200 PERMITIDO
    const ownOk = await handleApiRequest({
      method: 'PATCH',
      path: '/api/resources/RES-SRV-ACAD',
      query: {},
      headers: { authorization: `Bearer ${profCyasToken}` },
      body: { estado: 'MANTENIMIENTO', horaActual: 12 },
    });
    expect(ownOk.status).toBe(200);
    expect((ownOk.body as { decision: { reglaId: string } }).decision.reglaId).toBe('PDP-ALLOW');

    // Dra. Sofía Herrera (GRP-REDES-202) modifica RES-LAB-REDES en horario permitido -> 200 PERMITIDO
    const ownRedesOk = await handleApiRequest({
      method: 'PATCH',
      path: '/api/resources/RES-LAB-REDES',
      query: {},
      headers: { authorization: `Bearer ${profRedesToken}` },
      body: { estado: 'MANTENIMIENTO', horaActual: 14 },
    });
    expect(ownRedesOk.status).toBe(200);

    // Dr. Carlos Méndez intenta modificar recurso del grupo ajeno (RES-LAB-REDES) -> 403 ReBAC-01-GROUP
    const otherGroup = await handleApiRequest({
      method: 'PATCH',
      path: '/api/resources/RES-LAB-REDES',
      query: {},
      headers: { authorization: `Bearer ${profCyasToken}` },
      body: { estado: 'ACTIVO', horaActual: 12 },
    });
    expect(otherGroup.status).toBe(403);
    expect((otherGroup.body as { decision: { reglaId: string } }).decision.reglaId).toBe('ReBAC-01-GROUP');

    // Dr. Carlos Méndez intenta modificar servidor crítico (RES-SRV-ADMIN) -> 403 ABAC-02-CLASS
    const criticalSrv = await handleApiRequest({
      method: 'PATCH',
      path: '/api/resources/RES-SRV-ADMIN',
      query: {},
      headers: { authorization: `Bearer ${profCyasToken}` },
      body: { estado: 'MANTENIMIENTO', horaActual: 12 },
    });
    expect(criticalSrv.status).toBe(403);
    expect((criticalSrv.body as { decision: { reglaId: string } }).decision.reglaId).toBe('ABAC-02-CLASS');
  });

  it('Prevención de descubrimiento interno (insiders): acota recursos, políticas, red, IoT, usuarios, pruebas y dashboard según privilegio', async () => {
    const profToken = await loginAs('profesor.cyas@demo.buap.edu', true);
    const studToken = await loginAs('estudiante.cyas@demo.buap.edu', false);
    const techToken = await loginAs('tecnico.lab@demo.buap.edu', true);

    // 1. /api/resources jamás expone servidores críticos (RES-SRV-ADMIN, RES-SW-CORE) ni grupos ajenos a perfiles menores
    const profResources = await handleApiRequest({
      method: 'GET',
      path: '/api/resources',
      query: {},
      headers: { authorization: `Bearer ${profToken}` },
      body: null,
    });
    expect(profResources.status).toBe(200);
    const profResList = (profResources.body as { resources: Array<{ id: string; puedeModificar: boolean; tecnicoAsignadoId?: string }> }).resources;
    const profIds = profResList.map((r) => r.id);
    expect(profIds).toContain('RES-SRV-ACAD');
    expect(profIds).not.toContain('RES-SRV-ADMIN');
    expect(profIds).not.toContain('RES-SW-CORE');
    expect(profIds).not.toContain('RES-LAB-REDES');
    expect(profResList.every((r) => r.tecnicoAsignadoId === undefined)).toBe(true);
    expect(profResList.find((r) => r.id === 'RES-SRV-ACAD')?.puedeModificar).toBe(true);

    const studResources = await handleApiRequest({
      method: 'GET',
      path: '/api/resources',
      query: {},
      headers: { authorization: `Bearer ${studToken}` },
      body: null,
    });
    const studResList = (studResources.body as { resources: Array<{ id: string; puedeModificar: boolean }> }).resources;
    expect(studResList.map((r) => r.id)).not.toContain('RES-SRV-ADMIN');
    expect(studResList.every((r) => r.puedeModificar === false)).toBe(true);

    // 2. /api/policies y /api/tests -> 403 para PROFESOR, ESTUDIANTE y TECNICO
    for (const token of [profToken, studToken, techToken]) {
      const polRes = await handleApiRequest({
        method: 'GET',
        path: '/api/policies',
        query: {},
        headers: { authorization: `Bearer ${token}` },
        body: null,
      });
      expect(polRes.status).toBe(403);

      const testRes = await handleApiRequest({
        method: 'GET',
        path: '/api/tests',
        query: {},
        headers: { authorization: `Bearer ${token}` },
        body: null,
      });
      expect(testRes.status).toBe(403);
    }

    // 3. /api/network -> 403 para PROFESOR y ESTUDIANTE; TECNICO no ve VLAN 10 Administración
    for (const token of [profToken, studToken]) {
      const netRes = await handleApiRequest({
        method: 'GET',
        path: '/api/network',
        query: {},
        headers: { authorization: `Bearer ${token}` },
        body: null,
      });
      expect(netRes.status).toBe(403);
    }
    const techNet = await handleApiRequest({
      method: 'GET',
      path: '/api/network',
      query: {},
      headers: { authorization: `Bearer ${techToken}` },
      body: null,
    });
    expect(techNet.status).toBe(200);
    expect(
      (techNet.body as { vlans: Array<{ vlanId: number }> }).vlans.some((v) => v.vlanId === 10)
    ).toBe(false);

    // 4. /api/iot -> 403 para ESTUDIANTE; PROFESOR no ve sensor de rack (IOT-SENS-01)
    const studIot = await handleApiRequest({
      method: 'GET',
      path: '/api/iot',
      query: {},
      headers: { authorization: `Bearer ${studToken}` },
      body: null,
    });
    expect(studIot.status).toBe(403);

    const profIot = await handleApiRequest({
      method: 'GET',
      path: '/api/iot',
      query: {},
      headers: { authorization: `Bearer ${profToken}` },
      body: null,
    });
    expect(profIot.status).toBe(200);
    const profIotIds = (profIot.body as { devices: Array<{ id: string }> }).devices.map((d) => d.id);
    expect(profIotIds).toContain('IOT-LOCK-01');
    expect(profIotIds).not.toContain('IOT-SENS-01');

    // 5. /api/users para PROFESOR no expone matriz RBAC global ni metadatos MFA/VLAN de sus estudiantes
    const profUsers = await handleApiRequest({
      method: 'GET',
      path: '/api/users',
      query: {},
      headers: { authorization: `Bearer ${profToken}` },
      body: null,
    });
    expect(profUsers.status).toBe(200);
    const profUsersBody = profUsers.body as {
      users: Array<Record<string, unknown>>;
      rbacMatrix?: unknown;
    };
    expect(profUsersBody.rbacMatrix).toBeUndefined();
    const studentEntry = profUsersBody.users.find((u) => u.id === 'usr-stud-01');
    expect(studentEntry).toBeDefined();
    expect(studentEntry?.mfaHabilitado).toBeUndefined();
    expect(studentEntry?.vlanAsignada).toBeUndefined();

    // 6. /api/dashboard para roles no administrativos usa alcance PERSONAL (sin conteos globales)
    const profDash = await handleApiRequest({
      method: 'GET',
      path: '/api/dashboard',
      query: {},
      headers: { authorization: `Bearer ${profToken}` },
      body: null,
    });
    expect(profDash.status).toBe(200);
    const dashBody = profDash.body as { scope: string; summary: Record<string, unknown> };
    expect(dashBody.scope).toBe('PERSONAL');
    expect(dashBody.summary.totalUsers).toBeUndefined();
    expect(dashBody.summary.totalVlans).toBeUndefined();
  });

  it('Perfil propio: permite configurar TOTP (RFC 6238) con QR y verificación en vivo', async () => {
    const studToken = await loginAs('estudiante.cyas@demo.buap.edu', false);

    const setupRes = await handleApiRequest({
      method: 'POST',
      path: '/api/profile/mfa/setup',
      query: {},
      headers: { authorization: `Bearer ${studToken}` },
      body: {},
    });
    expect(setupRes.status).toBe(200);
    const setupBody = setupRes.body as { otpauthUri: string; manualKey: string };
    expect(setupBody.otpauthUri).toMatch(/^otpauth:\/\/totp\//);

    const student = getStore().users.find((u) => u.id === 'usr-stud-01')!;
    const liveCode = generateTotp(student.pendingMfaSecret!);

    const confirmRes = await handleApiRequest({
      method: 'POST',
      path: '/api/profile/mfa/confirm',
      query: {},
      headers: { authorization: `Bearer ${studToken}` },
      body: { code: liveCode },
    });
    expect(confirmRes.status).toBe(200);
    expect((confirmRes.body as { user: { mfaHabilitado: boolean; mfaConfigurado: boolean } }).user.mfaHabilitado).toBe(true);
    expect((confirmRes.body as { user: { mfaConfigurado: boolean } }).user.mfaConfigurado).toBe(true);
  });
});


