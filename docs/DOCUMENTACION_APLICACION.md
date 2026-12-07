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

### 4.0 Inicio de sesión y verificación MFA (`LoginPage.tsx`)
1. Selecciona cualquiera de las cuentas ficticias en el panel derecho o escribe su correo y contraseña (`LabDemo#2026`).
2. Si el perfil tiene `mfaHabilitado = true` (Administrador, Profesor, Técnico, Auditor), el servidor responde `mfaRequired: true` y solicita el código TOTP simulado **`482910`**.
   - Código erróneo → `HTTP 401` (`AUTH-MFA-FAILED`), no se emite token y el intento queda en auditoría.
   - Cuenta `DESHABILITADO` (`usr-stud-02`) → `HTTP 403` (`ABAC-01-DISABLED`).
3. También incluye el botón **"Iniciar con Microsoft Entra ID"** (`/.auth/login/aad`), documentando la limitación de tenant institucional en *Azure for Students*.
4. El token emitido (`payloadBase64Url.firmaBase64Url` HMAC-SHA-256) se guarda en `sessionStorage` (`cyas_session_token`).

### 4.1 Panel principal (`DashboardPage.tsx`)
- Muestra 6 tarjetas de resumen en tiempo real: identidades activas, recursos protegidos, dispositivos IoT activos, segmentos VLAN/ACL, eventos permitidos y eventos denegados.
- Lista los 6 eventos más recientes de auditoría.
- Ejecuta y visualiza la suite automatizada de **15 casos de prueba (`P01–P15`)** en el servidor (`GET /api/tests`, `RF11`), con botón **Re-ejecutar P01–P15** y exportación directa en **JSON** y **CSV** (`RF12`).

### 4.2 Usuarios e identidades (`UsersPage.tsx`)
- **Visibilidad acotada en servidor (`GET /api/users`):**
  - `ADMINISTRADOR` y `AUDITOR`: visualizan todas las identidades.
  - `PROFESOR`: visualiza su propia cuenta y alumnos de sus grupos académicos (`ReBAC-01`).
  - `ESTUDIANTE`: visualiza únicamente su propio perfil.
  - `TECNICO`: recibe `HTTP 403` (`RBAC-DENY`), verificando mínimo privilegio.
- **Atributos mostrados:** ID, nombre, correo, rol, departamento, VLAN, horario permitido, fecha de registro (`fechaRegistro`), estado de MFA y estado de la cuenta (`ACTIVO`/`DESHABILITADO`).
- **Funciones administrativas (solo `ADMINISTRADOR`):**
  - Registrar nuevas identidades (`POST /api/users`).
  - Editar información existente inline (`nombre`, `departamento`, `mfaHabilitado`) mediante el icono de lápiz (`PATCH /api/users/:id`).
  - Cambiar rol inline, activar/desactivar cuenta (`Power`) o eliminar cuentas distintas a la propia (`DELETE /api/users/:id`).
- **Consulta de permisos por rol:** Tarjeta inferior que permite inspeccionar las 10 operaciones y justificaciones RBAC para cualquiera de los 5 perfiles.
- **Prueba negativa integrada (`P14`):** Para perfiles no administradores aparece el botón **"Probar escalamiento de privilegios (P14)"**, que intenta enviar `PATCH /api/users/:id` con `{ rol: "ADMINISTRADOR" }` y muestra el bloqueo real `HTTP 403` del servidor.

### 4.3 Recursos protegidos (`ResourcesPage.tsx`)
- Lista los 6 recursos base (`RES-SRV-ACAD`, `RES-LAB-REDES`, `RES-PC-LAB01`, `RES-PC-LAB02`, `RES-SRV-ADMIN`, `RES-SW-CORE`) con su tipo, VLAN, clasificación (`PUBLICO`, `ACADEMICO`, `RESTRINGIDO`, `CRITICO`), grupo académico y técnico asignado.
- Solo el `ADMINISTRADOR` ve el formulario de alta de nuevos recursos (`POST /api/resources`).
- Incluye selector de **"Hora simulada (ABAC-03)"** (`0–23`) para demostrar cómo un técnico puede modificar `RES-PC-LAB01` a las `11:00` (`P03` permitido), pero es bloqueado a las `23:00` (`P13` denegado por `ABAC-03-SCHEDULE`) o al intentar modificar `RES-PC-LAB02` (`P04` denegado por `ReBAC-02-UNASSIGNED`).

### 4.4 Políticas RBAC, ABAC y ReBAC (`PoliciesPage.tsx`)
- Presenta la matriz RBAC completa (`10 × 5`) indicando permisos `SI`, `NO` y `CONDICIONAL` con tooltip de justificación.
- Muestra las 4 políticas ABAC (`ABAC-01` a `ABAC-04`) y las 2 políticas ReBAC (`ReBAC-01`, `ReBAC-02`).
- Solo el `ADMINISTRADOR` puede activar o desactivar políticas (`PATCH /api/policies`).
- Para perfiles sin privilegios incluye el botón **"Probar modificación no autorizada (P02)"**, que demuestra el rechazo `HTTP 403` desde el servidor.

### 4.5 Simulador de solicitudes — Motor PDP (`RequestsPage.tsx`)
- Permite evaluar cualquier combinación de identidad (administrador puede impersonar cuentas de prueba o activar **"Simular usuario sin sesión (P11)"**), recurso (incluyendo `RES-INEXISTENTE-999`), operación, hora (`0–23`), VLAN origen/destino, puerto y bandera `dispositivoConfiable`.
- Incluye botones de carga rápida para los escenarios `P01`, `P03`, `P04`, `P07`, `P11`, `P12`, `P13` y `P15`.
- Muestra el componente `DecisionBanner` con decisión (`PERMITIDO` / `DENEGADO`), `reglaId` detonante y el desglose capa por capa (`AUTENTICACION`, `RECURSO`, `RBAC`, `ABAC`, `ACL`, `ReBAC`).

### 4.6 Auditoría inmutable (`AuditPage.tsx`)
- Registra automáticamente los **8 tipos de evento**: `INICIO_SESION`, `CIERRE_SESION`, `ACCESO_PERMITIDO`, `ACCESO_DENEGADO`, `MODIFICACION_ROLES`, `MODIFICACION_POLITICAS`, `MODIFICACION_DISPOSITIVOS` e `INTENTO_ADMIN_NO_AUTORIZADO`.
- **Filtros combinables (`GET /api/audit`):** usuario, rol (`ADMINISTRADOR`..`ANONIMO`), recurso, resultado (`PERMITIDO`/`DENEGADO`), tipo de evento, búsqueda por regla/operación/motivo (`busqueda`), rango de fechas (`Desde` / `Hasta` con zona horaria local), chips rápidos (`Todos`, `Solo denegados`, `Intentos admin no autorizados`, `Eventos de hoy`), contador de registros y botón `Limpiar`.
- **Exportación (`RF12`):** Descarga de los eventos filtrados en **JSON** o **CSV** (con protección contra *CSV formula injection*).
- **Protección de inmutabilidad (`P06`):** El botón **"Probar borrado de bitácora (P06)"** ejecuta `DELETE /api/audit`; el servidor responde `HTTP 403 (AUDIT-IMMUTABLE)` incluso para `AUDITOR` y `ADMINISTRADOR`, y anexa el intento fallido a la propia bitácora.

### 4.7 Red y políticas ACL (`NetworkPage.tsx`)
- Muestra los 5 segmentos lógicos: **VLAN 10** (Administración `10.10.0.0/24`), **VLAN 20** (Profesores `10.20.0.0/24`), **VLAN 30** (Estudiantes `10.30.0.0/24`), **VLAN 40** (IoT `10.40.0.0/24`) y **VLAN 50** (Servidores `10.50.0.0/24`).
- Tabla de las 8 reglas ACL ordenadas por prioridad (`ACL-01` a `ACL-07` y `ACL-DEFAULT`).
- Simulador de comunicación inter-VLAN (`POST /api/network/simulate`) con protocolo (`TCP`, `UDP`, `ICMP`), puerto y 4 accesos rápidos (`P08`, `P10`, Profesores→Servidores `443`, Estudiantes→Servidores SSH `22`).

### 4.8 Dispositivos IoT (`IotPage.tsx`)
- Representa los 3 dispositivos en VLAN 40:
  - `IOT-LOCK-01` — Cerradura Electrónica Lab CC03 (nivel `ALTO`).
  - `IOT-SENS-01` — Sensor de Acceso Biométrico/RFID (nivel `MEDIO`).
  - `IOT-MON-01` — Equipo de Monitoreo Ambiental y Red (nivel `MEDIO`).
- Permite ejecutar acciones (`ABRIR_CERRADURA`, `LEER_SENSOR`, `CONSULTAR_MONITOREO`, `ACTIVAR_DISPOSITIVO`).
- Solo el `ADMINISTRADOR` puede:
  - Ejecutar accesos rápidos de demostración de la Parte 7 (`P09`, estudiante intentando activar, modificación de permisos).
  - Habilitar/deshabilitar dispositivos (`estado`) y alternar su bandera `confiable` (`ABAC-04`).
  - Modificar los **roles permitidos** (`rolesPermitidos`) de cada dispositivo mediante botones toggle (`PATCH /api/iot/:id`, Prueba 4 de la Parte 7).

---

## 5. Referencia completa de la API REST (`/api/*`)

Todas las respuestas JSON incluyen cabeceras de seguridad (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security`, `Permissions-Policy`, `Cache-Control: no-store`). El tamaño máximo de cuerpo es `1 MB` (`413` si se excede).

| Método | Ruta | Autenticación / Operación RBAC | Descripción y códigos relevantes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Pública | Estado de salud del servicio (`200 OK`, `{"ok":true,...}`). |
| `GET` | `/api/auth/profiles` | Pública | Lista cuentas ficticias de demo sin `passwordHash`. |
| `POST` | `/api/auth/login` | Pública | Valida correo/contraseña y MFA (`482910`). Devuelve token HMAC-SHA256 (`200`), `mfaRequired` (`200`), `401` o `403` (`ABAC-01-DISABLED`). |
| `POST` | `/api/auth/logout` | Opcional | Registra evento `CIERRE_SESION` si existe sesión válida (`200`). |
| `GET` | `/api/auth/me` | Sesión activa | Devuelve usuario público y metadata de sesión (`200` / `401`). |
| `GET` | `/api/dashboard` | Sesión activa | Métricas agregadas y 6 eventos recientes (`200` / `401`). |
| `GET` | `/api/users` | `CONSULTAR_USUARIOS` | Lista usuarios acotados según rol (`ReBAC-01` / `Self`) y matriz RBAC (`200` / `403`). |
| `POST` | `/api/users` | `CREAR_USUARIOS` (Admin) | Crea nueva identidad (`201` / `400` / `403` / `409`). |
| `PATCH` | `/api/users/:id` | `MODIFICAR_USUARIOS` (Admin) | Actualiza `nombre`, `departamento`, `estado`, `rol`, `mfaHabilitado` (`200` / `403` / `404`). |
| `DELETE` | `/api/users/:id` | `ELIMINAR_USUARIOS` (Admin) | Elimina otra identidad distinta a la propia (`200` / `400` / `403` / `404`). |
| `GET` | `/api/resources` | Sesión activa | Lista los recursos protegidos registrados (`200` / `401`). |
| `POST` | `/api/resources` | `MODIFICAR_RECURSOS` (Admin) | Registra nuevo recurso protegido validando tipo, clasificación y VLAN (`201` / `400` / `403`). |
| `PATCH` | `/api/resources/:id` | `MODIFICAR_RECURSOS` (Admin/Prof/Téc) | Modifica `estado`/`descripcion` pasando por PEP+PDP (`ABAC-03`, `ReBAC-01/02`) (`200` / `403` / `404`). |
| `GET` | `/api/policies` | Sesión activa | Devuelve `rbacMatrix`, `abacPolicies` y `rebacPolicies` (`200` / `401`). |
| `PATCH` | `/api/policies` | `MODIFICAR_POLITICAS` (Admin) | Activa/desactiva ABAC/ReBAC o edita celda RBAC validando `Object.hasOwn` (`200` / `400` / `403` / `404`). |
| `POST` | `/api/evaluate` | Sesión o anónimo simulado | Evalúa solicitud completa en el PDP y registra evento en auditoría (`200` / `400`). |
| `GET` | `/api/iot` | Sesión activa | Lista dispositivos IoT simulados en VLAN 40 (`200` / `401`). |
| `POST` | `/api/iot/:id/action` | Sesión o simulación Admin | Ejecuta operación IoT evaluada en `evaluateIotOperation` (`200` permitido / `403` denegado). |
| `PATCH` | `/api/iot/:id` | `ADMINISTRAR_DISPOSITIVOS` | Cambia `estado`/`confiable` (Admin/Técnico asignado en horario) o `rolesPermitidos` (solo Admin) (`200` / `403` / `404`). |
| `GET` | `/api/network` | Sesión activa | Devuelve segmentos VLAN 10–50 y reglas ACL (`200` / `401`). |
| `POST` | `/api/network/simulate` | Sesión activa | Evalúa comunicación inter-VLAN contra ACL y registra en auditoría (`200` / `400` / `401`). |
| `GET` | `/api/audit` | `CONSULTAR_AUDITORIA` (Admin/Auditor) | Consulta bitácora con filtros `usuario`, `rol`, `recurso`, `resultado`, `tipoEvento`, `busqueda`, `fechaDesde`, `fechaHasta` (`200` / `403`). |
| `DELETE/PUT/PATCH` | `/api/audit*` | Bloqueado para todos | Siempre devuelve `403 AUDIT-IMMUTABLE` y registra el intento (`200` nunca). |
| `GET` | `/api/tests` | Sesión activa | Ejecuta y devuelve la suite `P01–P15` (`200` / `401`). |
| `POST` | `/api/reset` | `ADMINISTRADOR` | Restaura el estado inicial de demostración (`200` / `403`). |

---

## 6. Resumen de implementación real vs. simulación académica

| Aspecto | Implementación real en servidor | Simulación académica | Propuesta en producción |
| :--- | :--- | :--- | :--- |
| **Autorización** | PEP (`pep.ts`) + PDP 5 capas (`pdpEngine.ts`) en Node.js | — | Mantener PEP/PDP y desacoplar políticas en OPA / Azure API Management |
| **Autenticación / MFA** | Tokens firmados HMAC-SHA256 + hash SHA-256 con sal | Código MFA TOTP fijo (`482910`) y Easy Auth opcional | Entra ID P1 + Conditional Access + Microsoft Authenticator / FIDO2 |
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
