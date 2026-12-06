# Checklist de Avances, Pendientes y Milestones — Proyecto Final CyAS

**Referencia normativa:** [`Proyecto Final CAS.pdf`](../Proyecto%20Final%20CAS.pdf)  
**Materia:** Control y Acceso de Sistemas · Facultad de Ciencias de la Computación (BUAP) · Prof. Enrique Morales Aguilar  
**Instancia desplegada en vivo:** [https://app-cyas-plataforma-buap26.azurewebsites.net](https://app-cyas-plataforma-buap26.azurewebsites.net)

---

## 1. Estado de la checklist operativa solicitada (sin duplicar trabajo)

Antes de ejecutar nuevas tareas, se auditó el estado real del repositorio, los flujos de GitHub Actions y la instancia desplegada en Microsoft Azure:

| Tarea solicitada | Estado actual | Qué ya existe (NO rehacer) | Qué se complementó / falta |
| :--- | :---: | :--- | :--- |
| **Documentación del proyecto (app, uso, funcionalidades, etc.)** | ✅ Completado en docs / ⏳ Reporte PDF | [`README.md`](../README.md), [`main.tex`](../main.tex) (21 secciones base), [`Analisis_de_amenazas.pdf`](../Analisis_de_amenazas.pdf), [`diseño_de_roles.pdf`](../diseño_de_roles.pdf), [`Matriz_de_accesom_RBAC.pdf`](../Matriz_de_accesom_RBAC.pdf) | Se añadieron [`DOCUMENTACION_APLICACION.md`](./DOCUMENTACION_APLICACION.md), [`CHECKLIST_MILESTONES.md`](./CHECKLIST_MILESTONES.md) y [`GUIA_AZURE_DESPLIEGUE_Y_CONFIGURACION.md`](./GUIA_AZURE_DESPLIEGUE_Y_CONFIGURACION.md). Falta insertar capturas y 4 conclusiones individuales en [`main.tex`](../main.tex) para compilar el PDF final. |
| **Generar el Resource Group en Azure** | ✅ **Ya completado** | Grupo de recursos `rg-cyas-buap` creado en región permitida `eastus` (respetando la política `sys.regionrestriction` de *Azure for Students*). | **No volver a crear.** Solo tomar captura de propiedades y asignar/revisar IAM (Parte 12). |
| **Realizar despliegue de recursos** | ✅ **Ya completado y en vivo** | App Service Plan `asp-cyas-free` (Linux Free `F1`, `$0/mes`), Web App `app-cyas-plataforma-buap26` (`NODE:22-lts`) y pipeline CI/CD en verde (run `#47599092660`). | **No redesplegar infraestructura.** Al hacer merge de esta rama a `main`, GitHub Actions actualizará automáticamente el código en la Web App existente. |
| **Configurar recursos** | ✅ **Configuración técnica lista** / ⏳ Auditoría IAM | `httpsOnly=true`, `minTlsVersion=1.3`, `scmMinTlsVersion=1.3`, `ftpsState=Disabled`, cabeceras CSP/HSTS/`X-Frame-Options: DENY`, variables `SESSION_SIGNING_SECRET`, `PASSWORD_HASH_SALT`, `STRICT_SECRETS=true`, `AZURE_WEBAPP_PUBLISH_PROFILE` y `AZURE_WEBAPP_NAME`. Verificado en vivo (`301` HTTP→HTTPS, TLS 1.2 rechazado, `/api/health` → `200 OK`). | Pendiente únicamente la **auditoría y captura** de IAM y Costos `$0` (Parte 12) y la **limpieza post-presentación** previa autorización del profesor (Parte 13). |
| **Gestión de repositorio (rama `main`, `.gitignore` y secretos)** | ✅ **Completado** | Flujo directo en `main` documentado en [`CONTRIBUTING.md`](../CONTRIBUTING.md), [`.gitignore`](../.gitignore) endurecido (`.env`, `.PublishSettings`, llaves, certificados, builds), carga segura en [`api/src/utils/env.ts`](../api/src/utils/env.ts), plantillas `api/.env.example` y `app/.env.example`, hook local [`.githooks/pre-commit`](../.githooks/pre-commit) y Gitleaks en CI. | Activar `./scripts/setup-git-hooks.sh` (o `.ps1`) en cada copia local del equipo. |

---

## 2. Tablero de Milestones (M1–M7)

| Milestone | Alcance según `Proyecto Final CAS.pdf` | Avance | % | Estado | Siguiente acción concreta |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **M1** | Análisis, arquitectura, roles, matriz RBAC y amenazas (Partes 1–2) | 7 / 7 | 100% | ✅ Completo | — |
| **M2** | Identidades, motor PDP/PEP, políticas RBAC/ABAC/ReBAC y Auth/MFA (Partes 3–6, `RF01–RF06`) | 6 / 6 | 100% | ✅ Completo | — |
| **M3** | Simulación IoT, red VLAN/ACL, auditoría inmutable y pruebas `P01–P15` (Partes 7–10, `RF07–RF12`) | 5 / 5 | 100% | ✅ Completo | — |
| **M4** | Despliegue, endurecimiento TLS 1.3 y CI/CD en Azure Free `F1` (Parte 11) | 5 / 6 | 83% | 🟡 Casi listo | Re-verificar `P01–P15` y vistas nuevas en navegador tras merge a `main` |
| **M5** | Documentación técnica de la app, uso, API, buenas prácticas nube y scripts | 5 / 5 | 100% | ✅ Completo | — |
| **M6** | Reporte técnico PDF (`main.tex`), 19 evidencias (`figuras/`) y 5 conclusiones (Sec. 10–12) | 6 / 9 | 67% | 🟡 Faltan capturas | Capturar pantallas en `figuras/` y compilar PDF final |
| **M7** | Gobernanza IAM, costos `$0`, demostración final (10 puntos) y limpieza (Partes 12–13, Sec. 11.2) | 0 / 4 | 0% | ⏳ Pendiente equipo | Auditar IAM/Costos en Portal/CLI, presentar demo y limpiar tras evaluación |
| **TOTAL** | **Proyecto integral completo** | **34 / 40** | **85%** | 🟡 **En recta final** | Completar M4 (1), M6 (3) y M7 (4) |

---

## 3. Desglose de Milestones (M1–M7)

### Milestone 1 — Análisis, Arquitectura, Roles, Matriz RBAC y Amenazas (7 / 7)
- [x] Descripción del problema, actores y recursos del laboratorio universitario (`main.tex` §1.1, §3.1).
- [x] Diagrama general de arquitectura de 7 componentes y flujo de solicitud (`Diagrama de arquitectura.jpg`, `figuras/arquitectura.jpg`, `main.tex` §3.1).
- [x] Definición y justificación de la selección tecnológica (`README.md`, `main.tex` §3.1).
- [x] Tabla de análisis de amenazas cubriendo los 6 escenarios mínimos y ampliada a 13 amenazas (`A01–A12` en `Analisis_de_amenazas.pdf`, `A01–A13` con TLS 1.3 en `main.tex` §3.5).
- [x] Definición de los 5 perfiles mínimos (`ADMINISTRADOR`, `PROFESOR`, `TECNICO`, `ESTUDIANTE`, `AUDITOR`) con justificación (`diseño_de_roles.pdf`, `main.tex` §3.2).
- [x] Matriz de acceso RBAC sobre las 10 operaciones obligatorias (`Matriz_de_accesom_RBAC.pdf`, `api/src/store/seedData.ts`, `main.tex` §3.3).
- [x] Propuesta de reglas contextuales ABAC (`ABAC-01` a `ABAC-04`) y escenarios ReBAC (`ReBAC-01`, `ReBAC-02`) (`main.tex` §3.4).

### Milestone 2 — Módulo de Identidades, Motor PDP/PEP, Políticas y Auth/MFA (6 / 6)
- [x] Módulo de identidades con los 6+ atributos obligatorios (`id`, `nombre`, `rol`, `departamento`, `estado`, `fechaRegistro`, etc.) y las 6 funciones: alta, consulta, edición, activar/desactivar, asignar roles y consulta de permisos por rol (`api/src/router.ts`, `app/src/pages/UsersPage.tsx`).
- [x] Módulo de recursos protegidos con registro, consulta y edición validada en servidor (`api/src/router.ts`, `app/src/pages/ResourcesPage.tsx`).
- [x] Motor PDP en 5 capas y PEP en servidor con denegación por defecto, verificación de existencia de recurso (`P15`), verificación de cuenta activa (`P07`) y trazabilidad regla por regla (`api/src/engine/pdpEngine.ts`, `api/src/middleware/pep.ts`).
- [x] Protección de rutas administrativas con `HTTP 403` en servidor sin depender de ocultamiento en UI, y contraseñas almacenadas solo como hash HMAC-SHA-256 con sal (`api/src/utils/security.ts`, `api/src/tests/security.test.ts`).
- [x] Implementación de 4 políticas ABAC + 2 políticas ReBAC administrables y evaluables de forma combinada (`app/src/pages/PoliciesPage.tsx`, `app/src/pages/RequestsPage.tsx`).
- [x] Mecanismo de autenticación híbrido (sesiones firmadas HMAC-SHA256 + MFA simulado `482910` + soporte Entra ID `/.auth/login/aad` y `x-ms-client-principal`) con documentación de limitaciones en *Azure for Students* y propuesta MFA de producción (`app/src/pages/LoginPage.tsx`, `main.tex` §4.3).

### Milestone 3 — Simulación IoT, Segmentación VLAN/ACL, Auditoría y Pruebas `P01–P15` (5 / 5)
- [x] Simulación de los 3 dispositivos IoT en VLAN 40 (`IOT-LOCK-01`, `IOT-SENS-01`, `IOT-MON-01`) con estado, nivel de acceso, confiabilidad, roles permitidos modificables por admin y registro automático de eventos (`app/src/pages/IotPage.tsx`, `api/src/engine/pdpEngine.ts`).
- [x] Las 5 pruebas obligatorias de la Parte 7 automatizadas en Vitest y ejecutables desde `IotPage.tsx` (`api/src/tests/security.test.ts`).
- [x] Segmentación lógica VLAN 10–50 y 8 reglas ACL priorizadas con `ACL-DEFAULT` deny y simulador inter-VLAN (`api/src/engine/aclEngine.ts`, `app/src/pages/NetworkPage.tsx`).
- [x] Módulo de auditoría inmutable solo-anexar con los 8 tipos de evento, filtros por usuario/recurso/resultado/tipo/fecha (`fechaDesde`–`fechaHasta`), exportación JSON/CSV y bloqueo `403 AUDIT-IMMUTABLE` (`api/src/store/memoryStore.ts`, `api/src/router.ts`, `app/src/pages/AuditPage.tsx`).
- [x] Suite automatizada de 15 casos de prueba (`P01–P15`) en `api/src/engine/securityTests.ts` y Vitest, consultable y exportable desde `DashboardPage.tsx`.

### Milestone 4 — Despliegue y Endurecimiento en Microsoft Azure (5 / 6)
- [x] Resource Group `rg-cyas-buap` creado en `eastus` cumpliendo la política del sistema `sys.regionrestriction` (hallazgo documentado en `README.md` y `main.tex` §6).
- [x] App Service Plan `asp-cyas-free` (Linux Free `F1`, `$0/mes`) y Web App `app-cyas-plataforma-buap26` (`NODE:22-lts`) creados.
- [x] Endurecimiento aplicado: `httpsOnly=true`, `minTlsVersion=1.3`, `scmMinTlsVersion=1.3`, `ftpsState=Disabled`, cabeceras CSP/HSTS/`X-Frame-Options: DENY`/`nosniff`/`COOP`/`CORP`/`Cache-Control`, y secretos `SESSION_SIGNING_SECRET`, `PASSWORD_HASH_SALT`, `STRICT_SECRETS=true` en App Settings.
- [x] Pipeline CI/CD y DevSecOps en GitHub Actions (`.github/workflows/azure-app-service.yml`) con compilación, `vitest`, ESLint SAST, Trivy, `npm audit`, Gitleaks y despliegue por `AZURE_WEBAPP_PUBLISH_PROFILE`.
- [x] Verificación técnica en vivo de `https://app-cyas-plataforma-buap26.azurewebsites.net`, `/api/health`, redirección `301`, bloqueo de endpoints sin sesión (`401`/`403`) y rechazo de TLS 1.2 tanto en app como en `.scm`.
- [ ] Verificar manualmente en navegador externo las 8 vistas y las pruebas `P01–P15` sobre la versión desplegada.

### Milestone 5 — Documentación del Proyecto y Scripts Reproducibles (5 / 5)
- [x] `README.md` con visión general, stack, instalación, ejecución local, cuentas ficticias, pruebas y comandos de aprovisionamiento.
- [x] [`docs/DOCUMENTACION_APLICACION.md`](./DOCUMENTACION_APLICACION.md) con manual funcional por vista, arquitectura, referencia de API REST (`/api/*`), matriz de amenazas y guion de demostración.
- [x] [`docs/CHECKLIST_MILESTONES.md`](./CHECKLIST_MILESTONES.md) con seguimiento detallado por milestones, partes, requisitos, evidencias y entregables.
- [x] [`docs/GUIA_AZURE_DESPLIEGUE_Y_CONFIGURACION.md`](./GUIA_AZURE_DESPLIEGUE_Y_CONFIGURACION.md) y [`docs/BUENAS_PRACTICAS_NUBE_AZURE.md`](./BUENAS_PRACTICAS_NUBE_AZURE.md) con estado en Azure, convenciones CAF, selección de regiones, etiquetado, control de costos `$0`, endurecimiento y limpieza segura.
- [x] Scripts multiplataforma Bash y PowerShell en `scripts/` (`azure-provision-and-deploy.sh`, `azure-provision-and-deploy.ps1`, `local-deploy.sh`, `local-deploy.ps1`) para aprovisionamiento/endurecimiento en el tenant del cliente y despliegue local.

### Milestone 6 — Reporte Técnico PDF, Evidencias y Conclusiones (6 / 9)
- [x] Estructura completa en [`main.tex`](../main.tex) con los 21 apartados del enunciado, diagrama `figuras/arquitectura.jpg`, TikZ, tablas y `references.bib`.
- [ ] Capturas del módulo de identidades (registro, asignación de roles, activar/desactivar, consulta de permisos, intento `P14`) e inserción en `main.tex` §4.1 (`\evidenciaPendiente`, línea 433).
- [ ] Capturas del motor PDP (`RequestsPage`: decisiones `PERMITIDO` y `DENEGADO` con traza por capas) e inserción en `main.tex` §4.2 (`\evidenciaPendiente`, línea 440).
- [ ] Capturas de módulo de recursos (`ResourcesPage`), simulación IoT (`IotPage`) y red/ACL (`NetworkPage`) para completar evidencias 6, 10 y 12 de la Sec. 10 en `main.tex`.
- [ ] Capturas del módulo de auditoría (`AuditPage`: filtros, exportación y prueba `P06` bloqueada `403`) e inserción en `main.tex` §4.6 (`\evidenciaPendiente`, línea 531).
- [ ] Capturas de Azure (salida `sys.regionrestriction`, recurso App Service `F1`, URL pública en navegador externo, IAM, costos `$0` y confirmación de limpieza) e inserción en `main.tex` §6 (`\evidenciaPendiente`, línea 585).
- [x] Conclusión individual redactada: **Jezreel Pérez Romero** (`main.tex` §8).
- [x] Conclusiones individuales redactadas en `main.tex` §8 para **Ubaldo Edgar González Flores**, **Jesús Anthony Sánchez Morales**, **Samuel Pérez Rodríguez** y **Froylan Wenceslao Pérez García** (respondiendo las 7 preguntas de la Sec. 12).
- [ ] Compilar PDF final (`pdflatex` + `bibtex`) tras insertar las capturas pendientes, verificando que no quede ningún marcador `\evidenciaPendiente`.

### Milestone 7 — Gobernanza IAM, Costos, Demo Final y Limpieza (0 / 4)
- [ ] Consultar IAM de la suscripción y de `rg-cyas-buap`, documentar la tabla de roles por integrante bajo mínimo privilegio y tomar capturas (Parte 12).
- [ ] Consultar Cost Management en Azure Portal confirmando consumo `$0.00` y tomar captura (Parte 12).
- [ ] Realizar demostración funcional frente al profesor cubriendo los 10 puntos de la Sec. 11.2.
- [ ] Ejecutar limpieza controlada de recursos temporales tras la evaluación (conservando previamente evidencias/código y **sin cancelar la suscripción**, Parte 13).

---

## 4. Trazabilidad completa contra `Proyecto Final CAS.pdf`

### 4.1 Partes de desarrollo (Sección 7.1 a 7.13)

| Parte | Título en PDF | Estado | Evidencia / Implementación en repositorio |
| :--- | :--- | :---: | :--- |
| **7.1** | Análisis y diseño del sistema | ✅ | `Diagrama de arquitectura.jpg`, `Analisis_de_amenazas.pdf`, `main.tex` §1.1, §3.1, §3.5 |
| **7.2** | Diseño del modelo de control de acceso | ✅ | `diseño_de_roles.pdf`, `Matriz_de_accesom_RBAC.pdf`, `main.tex` §3.2–3.4 |
| **7.3** | Implementación del módulo de identidades | ✅ | `api/src/router.ts`, `app/src/pages/UsersPage.tsx` (falta captura en `main.tex` §4.1) |
| **7.4** | Implementación del motor de autorización | ✅ | `api/src/engine/pdpEngine.ts`, `api/src/middleware/pep.ts`, `app/src/pages/RequestsPage.tsx` (falta captura en `main.tex` §4.2) |
| **7.5** | Implementación de políticas ABAC y ReBAC | ✅ | `api/src/engine/pdpEngine.ts`, `api/src/store/seedData.ts`, `app/src/pages/PoliciesPage.tsx` |
| **7.6** | Autenticación y autenticación multifactor | ✅ | `api/src/router.ts`, `api/src/utils/security.ts`, `app/src/pages/LoginPage.tsx`, diagrama TikZ `fig:auth-flow` en `main.tex` §4.3 |
| **7.7** | Simulación de dispositivos IoT | ✅ | `api/src/engine/pdpEngine.ts` (`evaluateIotOperation`), `app/src/pages/IotPage.tsx`, `api/src/tests/security.test.ts` |
| **7.8** | Segmentación de red y políticas ACL | ✅ | `api/src/engine/aclEngine.ts`, `app/src/pages/NetworkPage.tsx`, diagrama TikZ `fig:network` en `main.tex` §4.5 |
| **7.9** | Módulo de auditoría | ✅ | `api/src/store/memoryStore.ts`, `api/src/router.ts`, `app/src/pages/AuditPage.tsx` (falta captura en `main.tex` §4.6) |
| **7.10** | Pruebas de seguridad (`P01–P15`) | ✅ | `api/src/engine/securityTests.ts`, `api/src/tests/security.test.ts`, `app/src/pages/DashboardPage.tsx`, Tabla `tab:tests` en `main.tex` §5 |
| **7.11** | Despliegue en Microsoft Azure | ✅ | `rg-cyas-buap`, `app-cyas-plataforma-buap26`, `.github/workflows/azure-app-service.yml`, `main.tex` §6 (faltan capturas de recurso/navegador) |
| **7.12** | Administración de permisos y recursos en Azure | 🟡 | Análisis conceptual en `main.tex` §6; **faltan capturas IAM, tabla de integrantes y captura de costos `$0`** |
| **7.13** | Evaluación y limpieza del entorno | ⏳ | Guía preparada en `docs/GUIA_AZURE_DESPLIEGUE_Y_CONFIGURACION.md`; **ejecutar y capturar solo después de evaluar** |

### 4.2 Requerimientos funcionales (`RF01–RF12`)

- [x] **RF01:** Registrar y consultar usuarios (`POST /api/users`, `GET /api/users`, `UsersPage.tsx`).
- [x] **RF02:** Administrar perfiles y roles (`PATCH /api/users/:id`, `DELETE /api/users/:id`, consulta de permisos por rol en `UsersPage.tsx`).
- [x] **RF03:** Registrar recursos protegidos (`POST /api/resources`, `GET /api/resources`, `PATCH /api/resources/:id`, `ResourcesPage.tsx`).
- [x] **RF04:** Definir políticas de autorización (`GET /api/policies`, `PATCH /api/policies`, `PoliciesPage.tsx`).
- [x] **RF05:** Evaluar solicitudes de acceso (`POST /api/evaluate`, `evaluateAccessRequest`, `RequestsPage.tsx`).
- [x] **RF06:** Denegar operaciones no autorizadas (`enforcePolicy` + `pdpEngine` + `401/403` + `DecisionBanner.tsx`).
- [x] **RF07:** Registrar eventos de acceso (`appendAuditEvent` en auth, PDP, PEP, IoT, ACL y mutaciones admin).
- [x] **RF08:** Consultar el historial de auditoría (`GET /api/audit` con filtros por usuario, recurso, resultado, tipo y fechas en `AuditPage.tsx`).
- [x] **RF09:** Representar dispositivos IoT (`GET /api/iot`, `POST /api/iot/:id/action`, `PATCH /api/iot/:id`, `IotPage.tsx`).
- [x] **RF10:** Representar segmentos de red y ACL (`GET /api/network`, `POST /api/network/simulate`, `NetworkPage.tsx`).
- [x] **RF11:** Consultar los resultados de las pruebas (`GET /api/tests`, `DashboardPage.tsx`).
- [x] **RF12:** Exportar los registros o reportes (exportación JSON/CSV en `DashboardPage.tsx` y `AuditPage.tsx`).

### 4.3 Requerimientos de interfaz (8 vistas mínimas, Sec. 8)

- [x] **Panel principal** (`app/src/pages/DashboardPage.tsx`)
- [x] **Usuarios** (`app/src/pages/UsersPage.tsx`)
- [x] **Recursos** (`app/src/pages/ResourcesPage.tsx`)
- [x] **Políticas** (`app/src/pages/PoliciesPage.tsx`)
- [x] **Solicitudes** (`app/src/pages/RequestsPage.tsx`)
- [x] **Auditoría** (`app/src/pages/AuditPage.tsx`)
- [x] **Red** (`app/src/pages/NetworkPage.tsx`)
- [x] **Dispositivos** (`app/src/pages/IotPage.tsx`)
- [x] Indicadores visuales claros de `PERMITIDO` / `DENEGADO` (`DecisionBanner.tsx`) y protección real en servidor (la ocultación de botones en UI no sustituye a `pep.ts`).

### 4.4 Requerimientos de seguridad (10 principios, Sec. 9)

- [x] Denegar por defecto (`pdpEngine.ts`, `aclEngine.ts`)
- [x] Mínimo privilegio (matriz RBAC `seedData.ts`, roles Azure IAM)
- [x] Separación de responsabilidades (Admin vs. Auditor solo lectura)
- [x] Validación de identidad (tokens firmados HMAC-SHA-256 + estado `ACTIVO` + Entra ID opcional)
- [x] Autorización en cada operación protegida (`enforcePolicy` en `router.ts`)
- [x] Registro de eventos relevantes (8 categorías en `memoryStore.ts`, `appendAuditEvent`)
- [x] Protección de credenciales (HMAC-SHA-256 con sal, `toPublicUser`, secretos en App Settings, Gitleaks)
- [x] Protección contra escalamiento de privilegios (`P02`, `P14`, `HTTP 403`)
- [x] Validación de entradas (`sanitizeText`, validación de email/enteros/protocolos/`Object.hasOwn`, límite 1 MB)
- [x] Separación entre autenticación y autorización (`LoginPage`/`/api/auth/*` vs. `pep.ts`/`pdpEngine.ts`)

### 4.5 Evidencias obligatorias para el reporte PDF (19 ítems, Sec. 10)

| # | Evidencia requerida por PDF | Estado en `main.tex` | Acción / Archivo en `figuras/` |
| :---: | :--- | :---: | :--- |
| 1 | Diagrama general de arquitectura | ✅ Incluida | `figuras/arquitectura.jpg` (`fig:architecture`) |
| 2 | Tabla de amenazas y riesgos | ✅ Incluida | Tabla `tab:threats` (`A01–A13`) |
| 3 | Matriz de acceso RBAC | ✅ Incluida | Tabla `tab:matrix` (`10×5`) |
| 4 | Políticas ABAC y escenario ReBAC | ✅ Incluida | Texto estructurado en `main.tex` §3.4 |
| 5 | Capturas del módulo de identidades | ⏳ Pendiente | Agregar captura en `figuras/` y reemplazar `\evidenciaPendiente` (línea 433) |
| 6 | Capturas del módulo de recursos | ⏳ Pendiente | Agregar captura de `ResourcesPage` en `figuras/` (p. ej. modificación permitida/denegada) |
| 7 | Evidencias del motor de autorización | ⏳ Pendiente | Agregar captura de `RequestsPage` (`PERMITIDO`/`DENEGADO` + traza) y reemplazar línea 440 |
| 8 | Diagrama del flujo de autenticación | ✅ Incluida | Diagrama TikZ `fig:auth-flow` |
| 9 | Evidencia de configuración MFA o alternativa | ✅ / ⏳ | Flujo y propuesta en `main.tex` §4.3; recomendable añadir captura de pantalla MFA en `LoginPage` |
| 10 | Capturas de la simulación IoT | ⏳ Pendiente | Agregar captura de `IotPage` mostrando las 5 pruebas en `figuras/` |
| 11 | Diagrama de segmentación de red | ✅ Incluida | Diagrama TikZ `fig:network` |
| 12 | Reglas ACL y pruebas | ⏳ Pendiente | Agregar captura de `NetworkPage` (tabla ACL + simulación `P08`/`P10`) en `figuras/` |
| 13 | Capturas del módulo de auditoría | ⏳ Pendiente | Agregar captura de `AuditPage` (filtros + prueba `P06` `403`) y reemplazar línea 531 |
| 14 | Tabla de los quince casos de prueba | ✅ / ⏳ | Tabla `tab:tests` incluida; opcional añadir captura de `DashboardPage` con `15/15` |
| 15 | Capturas del despliegue en Azure | ⏳ Pendiente | Capturar App Service `F1`, salida `sys.regionrestriction` y GitHub Actions en verde (línea 585) |
| 16 | URL pública de la aplicación | ✅ / ⏳ | URL ya registrada en `main.tex` §6; capturar navegador externo cargando la URL (línea 585) |
| 17 | Capturas de administración de permisos en Azure | ⏳ Pendiente | Capturar Azure IAM + tabla de integrantes (Parte 12, línea 585) |
| 18 | Evidencias de administración de costos | ⏳ Pendiente | Capturar Cost Management `$0.00` (Parte 12, línea 585) |
| 19 | Evidencia de limpieza del entorno | ⏳ Pendiente | Capturar tras la evaluación final sin cancelar la suscripción (Parte 13, línea 585) |

### 4.6 Conclusiones individuales (Sec. 12 — 7 preguntas por integrante)

- [x] **Jezreel Pérez Romero** (`main.tex` §8)
- [x] **Ubaldo Edgar González Flores** (`main.tex` §8)
- [x] **Jesús Anthony Sánchez Morales** (`main.tex` §8)
- [x] **Samuel Pérez Rodríguez** (`main.tex` §8)
- [x] **Froylan Wenceslao Pérez García** (`main.tex` §8)

### 4.7 Demostración en vivo del proyecto (Sec. 11.2 — 10 puntos)

- [ ] 1. Inicio de sesión y verificación MFA (`LoginPage`).
- [ ] 2. Administración de usuarios, edición y roles (`UsersPage`).
- [ ] 3. Configuración y consulta de políticas RBAC/ABAC/ReBAC (`PoliciesPage`).
- [ ] 4. Solicitud permitida (`P01` o `P03` en `RequestsPage`).
- [ ] 5. Solicitud denegada (`P04`, `P12`, `P13` o `P15` en `RequestsPage`).
- [ ] 6. Intento de escalamiento de privilegios (`P02` / `P14` como estudiante).
- [ ] 7. Funcionamiento del módulo de auditoría y bloqueo de borrado (`AuditPage`, `P06`).
- [ ] 8. Simulación de dispositivos IoT (`IotPage`, 5 pruebas de Parte 7).
- [ ] 9. Funcionamiento de las reglas ACL entre VLANs (`NetworkPage`, `P08`/`P10`).
- [ ] 10. Aplicación desplegada y operativa en Azure (`https://app-cyas-plataforma-buap26.azurewebsites.net`).
