# Documentación Técnica y de Uso — Plataforma Integral de Control de Acceso (CyAS)

**Institución:** Benemérita Universidad Autónoma de Puebla (BUAP) · Facultad de Ciencias de la Computación  
**Asignatura:** Control y Acceso de Sistemas · Prof. Enrique Morales Aguilar  
**URL en producción (Azure App Service Basic `B1`):** [https://app-cyas-plataforma-buap26.azurewebsites.net](https://app-cyas-plataforma-buap26.azurewebsites.net)

---

## 1. Propósito y escenario del sistema

La plataforma resuelve el control de acceso de un laboratorio universitario con equipos de cómputo, servidores académicos y administrativos, infraestructura de red segmentada (VLAN 10–50) y dispositivos IoT (VLAN 40). Ante cualquier operación protegida, el servidor responde y audita si la solicitud debe ser **PERMITIDA** o **DENEGADA** combinando:

- **RBAC (*Role-Based Access Control*):** Matriz base de `10 operaciones × 5 roles`.
- **ABAC (*Attribute-Based Access Control*):** 4 reglas contextuales (`ABAC-01` a `ABAC-04`).
- **ReBAC (*Relationship-Based Access Control*):** 2 reglas relacionales sujeto–recurso (`ReBAC-01`, `ReBAC-02`).
- **ACL de red inter-VLAN:** 9 reglas ordenadas por prioridad (`ACL-01` a `ACL-08` + `ACL-DEFAULT` *fail-closed*).

> **Nota académica sobre credenciales:** Todas las cuentas de prueba utilizan el dominio ficticio `*.demo.buap.edu` y la contraseña común de laboratorio `LabDemo#2026` (almacenada como hash HMAC-SHA-256 con sal, nunca en texto plano). No se utilizan credenciales personales ni institucionales reales.

---

## 2. Arquitectura de 7 componentes y ciclo de una solicitud

```text
Navegador (React 19 SPA - 8 vistas)
   │  Authorization: Bearer <token HMAC-SHA256>
   ▼
Servidor unificado Node.js 22 (api/src/server.ts)
   ├── Sirve el bundle estático SPA (/app/dist -> /public) + cabeceras CSP/HSTS/X-Frame-Options
   └── Enruta /api/* -> api/src/router.ts
                          │
                          ▼
               PEP: api/src/middleware/pep.ts
               (resolveIdentityFromHeaders + enforcePolicy)
                          │
                          ▼
               PDP 5 capas: api/src/engine/pdpEngine.ts
                 ├─ Capa 1: Autenticación y cuenta ACTIVA (ABAC-01)
                 ├─ Capa 2: Existencia real del recurso (RES-NOT-FOUND / P15)
                 ├─ Capa 3: Matriz RBAC (deny-by-default)
                 ├─ Capa 4: ABAC contextual (depto, horario, IoT trust) + ACL (aclEngine.ts)
                 └─ Capa 5: ReBAC (profesor-grupo y técnico-equipo)
                          │
                          ▼
               Bitácora inmutable: api/src/store/memoryStore.ts (solo-anexar)
```

### Componentes principales en el código fuente

| Componente | Responsabilidad | Archivos clave |
| :--- | :--- | :--- |
| **1. Interfaz de usuario** | 8 vistas + Login + banner visual `DecisionBanner` | `app/src/App.tsx`, `app/src/pages/*.tsx`, `app/src/components/DecisionBanner.tsx` |
| **2. Módulo de identidades** | Alta, consulta acotada por rol, edición, estado, rol y consulta de permisos | `api/src/router.ts` (`/users`), `app/src/pages/UsersPage.tsx` |
| **3. Motor PDP y PEP** | Interceptación en servidor (`enforcePolicy`) y evaluación en 5 capas | `api/src/middleware/pep.ts`, `api/src/engine/pdpEngine.ts` |
| **4. Módulo de recursos** | Catálogo de activos protegidos, clasificación y propietario | `api/src/router.ts` (`/resources`), `app/src/pages/ResourcesPage.tsx` |
| **5. Módulo de auditoría** | Bitácora solo-anexar con filtros, exportación y bloqueo `403` ante borrado | `api/src/store/memoryStore.ts`, `app/src/pages/AuditPage.tsx` |
| **6. Módulo de red e IoT** | VLAN 10–50, ACLs ordenadas y 3 dispositivos IoT en VLAN 40 | `api/src/engine/aclEngine.ts`, `app/src/pages/NetworkPage.tsx`, `app/src/pages/IotPage.tsx` |
| **7. Entorno de despliegue** | Proceso único Node.js 22 (`server.ts`) en Azure App Service Basic `B1` | `api/src/server.ts`, `.github/workflows/azure-app-service.yml` |

*(Nota de compatibilidad: [`api/src/index.ts`](../api/src/index.ts) mantiene el adaptador Azure Functions v4 consumiendo el mismo [`handleApiRequest`](../api/src/router.ts).)*

---

## 3. Cuentas de prueba y perfiles RBAC

| ID | Nombre | Correo de prueba | Rol | Depto | VLAN | Horario | MFA (`482910`) | Estado |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| `usr-admin-01` | Elena Morales | `admin.lab@demo.buap.edu` | `ADMINISTRADOR` | Sistemas | 10 | 00–23 | Sí | `ACTIVO` |
| `usr-prof-01` | Dr. Carlos Méndez | `profesor.cyas@demo.buap.edu` | `PROFESOR` | Ciberseguridad | 20 | 07–21 | Sí | `ACTIVO` |
| `usr-prof-02` | Dra. Sofía Herrera | `profesor.redes@demo.buap.edu` | `PROFESOR` | Redes | 20 | 07–21 | Sí | `ACTIVO` |
| `usr-tech-01` | Marcos Ríos | `tecnico.lab@demo.buap.edu` | `TECNICO` | Infraestructura | 50 | 08–18 | Sí | `ACTIVO` |
| `usr-stud-01` | Andrea López | `estudiante.cyas@demo.buap.edu` | `ESTUDIANTE` | Ciberseguridad | 30 | 07–21 | No | `ACTIVO` |
| `usr-aud-01` | Lucía Vega | `auditor.fcc@demo.buap.edu` | `AUDITOR` | Cumplimiento | 10 | 08–20 | Sí | `ACTIVO` |
| `usr-stud-02` | Diego Torres | `estudiante.inactivo@demo.buap.edu` | `ESTUDIANTE` | Ciberseguridad | 30 | 07–21 | No | `DESHABILITADO` |

---

## 4. Guía de uso y funcionalidades por vista

### 4.0 Inicio de sesión y verificación MFA TOTP RFC 6238 (`LoginPage.tsx`)
1. El formulario inicia vacío (sin contraseñas prellenadas en el DOM ni lista pública de cuentas, evitando enumeración de usuarios OWASP A07).
2. Si el perfil tiene `mfaHabilitado = true` (`ADMINISTRADOR`, `PROFESOR`, `TECNICO`, `AUDITOR`), el servidor emite un `challengeToken` temporal y solicita un código **TOTP real (RFC 6238, 6 dígitos, ventana de 30 s, protección anti-replay)**:
   - En el primer acceso (`mfaConfigurado = false`), despliega un código QR (`otpauth://totp/...`) y clave manual Base32 una sola vez para vincular Microsoft Authenticator, Google Authenticator o Authy.
   - En accesos posteriores (`mfaConfigurado = true`), el secreto jamás vuelve a exponerse y solo se solicita el código dinámico de 6 dígitos.
   - Código erróneo o reutilizado → `HTTP 401` (`AUTH-MFA-FAILED` / `AUTH-MFA-REPLAY`); cuenta `DESHABILITADO` → `HTTP 403` (`ABAC-01-DISABLED`).
3. También incluye el botón **"Iniciar con Microsoft Entra ID"** (`/.auth/login/aad`).
4. El token emitido (`payloadBase64Url.firmaBase64Url` HMAC-SHA-256) se guarda en `sessionStorage` (`cyas_session_token`). La carga inicial consulta `GET /api/auth/session` (`200 OK`) evitando errores `401` espurios en consola.

### 4.1 Panel principal (`DashboardPage.tsx`) y Mi perfil (`ProfilePage.tsx`)
- **Panel principal:** Muestra una tarjeta explícita de identidad del usuario activo y métricas/actividad acotadas por rol (`scope: GLOBAL` + suite `P01–P15` únicamente para `ADMINISTRADOR` y `AUDITOR`; `scope: PERSONAL` sin conteos globales de infraestructura ni usuarios para el resto).
- **Mi perfil (`ProfilePage.tsx`):** Pantalla dedicada donde cada usuario constata su ID (`usr-...`), nombre, correo, rol, estado, departamento, VLAN asignada, ventana horaria (`ABAC-03`), **grupos académicos (`ReBAC-01`)**, **equipos asignados (`ReBAC-02`)**, metadatos de sesión, configuración/rotación de autenticador **TOTP RFC 6238** y únicamente sus propios permisos efectivos.

### 4.2 Usuarios e identidades (`UsersPage.tsx`)
- **Visibilidad acotada en servidor (`GET /api/users`):**
  - `ADMINISTRADOR` y `AUDITOR`: visualizan todas las identidades y la matriz RBAC global.
  - `PROFESOR` (vista **Mis grupos**): visualiza su perfil y datos académicos mínimos del alumnado de sus grupos (`ReBAC-01`), sin matriz global ni atributos MFA/VLAN ajenos.
  - `ESTUDIANTE` y `TECNICO`: no ven este módulo en navegación (`ESTUDIANTE` consulta su identidad en **Mi perfil**; `TECNICO` recibe `HTTP 403 RBAC-DENY` en API).

### 4.3 Recursos protegidos (`ResourcesPage.tsx`)
- Clasificación explícita por nivel de defensa: **Plataforma académica** (`RES-SRV-ACAD`, `RES-LAB-REDES` en VLAN 50), **Equipo de laboratorio** (`RES-PC-LAB01`, `RES-PC-LAB02`) e **Infraestructura crítica** (`RES-SRV-ADMIN`, `RES-SW-CORE` en VLAN 10).
- **Visibilidad acotada por rol (`GET /api/resources`):** Los perfiles no administrativos jamás reciben inventario ni metadatos de servidores críticos ni de grupos o técnicos ajenos.
- El docente (`PROFESOR`) gestiona su propia plataforma académica vía HTTPS (`VLAN 20 → VLAN 50`, `ACL-04` + `ReBAC-01`), mientras que grupos ajenos (`ReBAC-01-GROUP`) y servidores críticos (`ABAC-02-CLASS`) siguen estrictamente bloqueados en servidor.

### 4.4 Políticas, Solicitudes (PDP), Auditoría, Red/ACL e IoT
- **Políticas (`PoliciesPage.tsx`), Solicitudes (`RequestsPage.tsx`) y Auditoría (`AuditPage.tsx`):** Restringidos en servidor (`403`) y navegación exclusivamente a `ADMINISTRADOR` y `AUDITOR` para prevenir descubrimiento interno (*insider reconnaissance*).
- **Red y ACL (`NetworkPage.tsx`):** Accesible a `ADMINISTRADOR` y `AUDITOR` (VLAN 10–50 completa) y a `TECNICO` únicamente en segmentos operativos (ocultando VLAN 10 Administración); bloqueado (`403`) para `PROFESOR` y `ESTUDIANTE`.
- **Dispositivos IoT (`IotPage.tsx`):** Cada rol solo recibe y opera los dispositivos autorizados para su perfil (`ESTUDIANTE` recibe `403` y no ve el módulo; `PROFESOR` no ve el sensor del rack de servidores `IOT-SENS-01`).

---

## 5. Referencia completa de la API REST (`/api/*`)

Todas las respuestas JSON incluyen cabeceras de seguridad (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security`, `Permissions-Policy`, `Cache-Control: no-store`). El tamaño máximo de cuerpo es `1 MB` (`413` si se excede).

| Método | Ruta | Autenticación / Operación RBAC | Descripción y códigos relevantes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Pública | Estado de salud del servicio (`200 OK`, `totpStandard: "RFC-6238"`). |
| `GET` | `/api/auth/session` | Pública (no intrusiva) | Verifica sesión activa sin emitir `401` en carga inicial (`200 { authenticated }`). |
| `POST` | `/api/auth/login` | Pública (con rate limit) | Valida credenciales + reto **TOTP RFC 6238** con enrolamiento QR en primer acceso y anti-replay (`200` / `401` / `403` / `429`). |
| `POST` | `/api/auth/logout` | Opcional | Registra evento `CIERRE_SESION` si existe sesión válida (`200`). |
| `GET` | `/api/auth/me` | Sesión activa | Devuelve usuario público, metadata de sesión y permisos propios (`200` / `401`). |
| `POST` | `/api/profile/mfa/setup` | Sesión activa | Inicia enrolamiento o rotación de secreto TOTP RFC 6238 (`200` / `401`). |
| `POST` | `/api/profile/mfa/confirm` | Sesión activa | Valida código TOTP de 6 dígitos y confirma el nuevo autenticador (`200` / `400` / `401`). |
| `GET` | `/api/dashboard` | Sesión activa | Métricas globales (`Admin`/`Auditor`) o personales acotadas (`Profesor`/`Técnico`/`Estudiante`) (`200` / `401`). |
| `GET` | `/api/users` | `CONSULTAR_USUARIOS` | Lista usuarios acotados y minimizados según rol (`200` / `403`). |
| `POST` | `/api/users` | `CREAR_USUARIOS` (Admin) | Crea nueva identidad (`201` / `400` / `403` / `409`). |
| `PATCH` | `/api/users/:id` | `MODIFICAR_USUARIOS` (Admin) | Actualiza `nombre`, `departamento`, `estado`, `rol`, `mfaHabilitado` (`200` / `403` / `404`). |
| `DELETE` | `/api/users/:id` | `ELIMINAR_USUARIOS` (Admin) | Elimina otra identidad distinta a la propia (`200` / `400` / `403` / `404`). |
| `GET` | `/api/resources` | Sesión activa | Lista únicamente los recursos autorizados para el rol/grupo/técnico (`200` / `401`). |
| `POST` | `/api/resources` | `MODIFICAR_RECURSOS` (Admin) | Registra nuevo recurso protegido con nivel de defensa (`201` / `400` / `403`). |
| `PATCH` | `/api/resources/:id` | `MODIFICAR_RECURSOS` (Admin/Prof/Téc) | Modifica `estado`/`descripcion` pasando por PEP+PDP (`ACL-04/08`, `ABAC-02/03`, `ReBAC-01/02`) (`200` / `403` / `404`). |
| `GET` | `/api/policies` | Admin / Auditor | Devuelve `rbacMatrix`, `abacPolicies` y `rebacPolicies` (`200` / `403`). |
| `PATCH` | `/api/policies` | `MODIFICAR_POLITICAS` (Admin) | Activa/desactiva ABAC/ReBAC o edita celda RBAC validando `Object.hasOwn` (`200` / `400` / `403` / `404`). |
| `POST` | `/api/evaluate` | Sesión o anónimo simulado | Evalúa solicitud completa en el PDP y registra evento en auditoría (`200` / `400`). |
| `GET` | `/api/iot` | Admin/Auditor/Prof/Téc | Lista dispositivos IoT visibles para el perfil (`403` para `ESTUDIANTE`). |
| `POST` | `/api/iot/:id/action` | Sesión o simulación Admin | Ejecuta operación IoT evaluada en `evaluateIotOperation` (`200` permitido / `403` denegado). |
| `PATCH` | `/api/iot/:id` | `ADMINISTRAR_DISPOSITIVOS` | Cambia `estado`/`confiable` (Admin/Técnico asignado en horario) o `rolesPermitidos` (solo Admin) (`200` / `403` / `404`). |
| `GET` | `/api/network` | Admin / Auditor / Técnico | Devuelve segmentos VLAN y reglas ACL (ocultando VLAN 10 a `TECNICO`; `403` a `PROFESOR`/`ESTUDIANTE`). |
| `POST` | `/api/network/simulate` | Admin / Auditor / Técnico | Evalúa comunicación inter-VLAN contra ACL y registra en auditoría (`200` / `400` / `403`). |
| `GET` | `/api/audit` | `CONSULTAR_AUDITORIA` (Admin/Auditor) | Consulta bitácora con filtros combinables (`200` / `403`). |
| `DELETE/PUT/PATCH` | `/api/audit*` | Bloqueado para todos | Siempre devuelve `403 AUDIT-IMMUTABLE` y registra el intento (`200` nunca). |
| `GET` | `/api/tests` | Admin / Auditor | Ejecuta y devuelve la suite `P01–P15` (`200` / `403`). |
| `POST` | `/api/reset` | `ADMINISTRADOR` | Restaura el estado inicial de demostración (`200` / `403`). |

---

## 6. Resumen de implementación real vs. simulación académica

| Aspecto | Implementación real en servidor | Simulación académica | Propuesta en producción |
| :--- | :--- | :--- | :--- |
| **Autorización** | PEP (`pep.ts`) + PDP 5 capas (`pdpEngine.ts`) + minimización de datos anti-insider | — | Mantener PEP/PDP y desacoplar políticas en OPA / Azure API Management |
| **Autenticación / MFA** | Tokens firmados HMAC-SHA256 + hash SHA-256 con sal + **TOTP real RFC 6238** con QR y anti-replay | Contraseñas de laboratorio sembradas en memoria | Entra ID P1 + Conditional Access + Microsoft Authenticator / FIDO2 |
| **Persistencia y Auditoría** | Inmutabilidad HTTP (`403 AUDIT-IMMUTABLE`) + export JSON/CSV | Almacén en memoria (`memoryStore.ts`) | Azure PostgreSQL + Azure Monitor / Storage WORM |
| **Red e IoT** | Motor ACL ordenado (`aclEngine.ts`) + validación en servidor | Topología VLAN 10–50 y 3 dispositivos IoT en memoria | Switches administrables 802.1X, Azure NSGs/Firewall y Azure IoT Hub |

---

## 7. Guion paso a paso para la demostración final (10 puntos de Sec. 11.2)

1. **Inicio de sesión y MFA:** Abrir `https://app-cyas-plataforma-buap26.azurewebsites.net`, iniciar con `admin.lab@demo.buap.edu` (`LabDemo#2026`), mostrar el reto MFA (`482910`) y explicar el rechazo `401` ante código incorrecto y `403` con `estudiante.inactivo@demo.buap.edu`.
2. **Administración de usuarios y roles:** Ir a **Usuarios**, registrar una cuenta de prueba, editar su departamento con el botón lápiz, cambiar su estado/rol y mostrar la tabla inferior de permisos por rol.
3. **Configuración de políticas:** Ir a **Políticas**, mostrar la matriz `10×5`, reglas `ABAC-01..04` y `ReBAC-01..02`, y alternar una política como administrador.
4. **Solicitud permitida:** Ir a **Solicitudes**, cargar preset `P01` (o `P03`) y ejecutar **Evaluar solicitud en PDP** mostrando la traza aprobada en todas las capas.
5. **Solicitud denegada:** En **Solicitudes**, cargar `P12` (profesor en grupo ajeno) y `P13` (técnico a las 23:00), luego `P15` (`RES-INEXISTENTE-999`) demostrando *deny-by-default*.
6. **Intento de escalamiento de privilegios:** Cerrar sesión e iniciar como `estudiante.cyas@demo.buap.edu`. En **Usuarios**, pulsar **Probar escalamiento de privilegios (P14)** (`403`), y en **Políticas**, pulsar **Probar modificación no autorizada (P02)** (`403`).
7. **Módulo de auditoría:** Iniciar como `auditor.fcc@demo.buap.edu` (MFA `482910`), ir a **Auditoría**, filtrar por resultado `DENEGADO` o fecha, exportar CSV/JSON y pulsar **Probar borrado de bitácora (P06)** mostrando `HTTP 403 AUDIT-IMMUTABLE`.
8. **Simulación de dispositivos IoT:** Iniciar como `admin.lab@demo.buap.edu`, ir a **Dispositivos IoT**, ejecutar la prueba 1 (`P09` permitido), prueba 2 (estudiante denegado), deshabilitar `IOT-LOCK-01` para probar bloqueo (`ABAC-04-DEV-DISABLED`), reactivarlo y modificar sus roles permitidos (Prueba 4).
9. **Reglas ACL y segmentación:** Ir a **Red y ACL**, ejecutar los presets `P08` (VLAN 30 → VLAN 10 bloqueado por `ACL-01`), `P10` (VLAN 40 → VLAN 10 bloqueado por `ACL-02`) y `VLAN 20 → VLAN 50:443` permitido (`ACL-04`).
10. **Aplicación desplegada en Azure:** Mostrar la URL `https://app-cyas-plataforma-buap26.azurewebsites.net`, el endpoint `/api/health` y la suite `15/15` en el **Panel principal**.
