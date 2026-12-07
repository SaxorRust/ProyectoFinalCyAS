# Checklist de Avances, Pendientes y Milestones — Proyecto Final CyAS

**Referencia normativa:** [`Proyecto Final CAS.pdf`](../Proyecto%20Final%20CAS.pdf)  
**Materia:** Control y Acceso de Sistemas · Facultad de Ciencias de la Computación (BUAP) · Prof. Enrique Morales Aguilar  
**Instancia desplegada en vivo:** [https://app-cyas-plataforma-buap26.azurewebsites.net](https://app-cyas-plataforma-buap26.azurewebsites.net)

---

## 1. Estado de la checklist operativa solicitada (sin duplicar trabajo)

Antes de ejecutar nuevas tareas, se auditó el estado real del repositorio, los flujos de GitHub Actions y la instancia desplegada en Microsoft Azure:

| Tarea solicitada | Estado actual | Qué ya existe (NO rehacer) | Qué se complementó / falta |
| :--- | :---: | :--- | :--- |
| **Documentación del proyecto (app, uso, funcionalidades, etc.)** | ✅ Completado en docs / ⏳ Capturas en PDF | [`README.md`](../README.md), [`main.tex`](../main.tex) + [`main.pdf`](../main.pdf) (inglés), [`main_es.tex`](../main_es.tex) + [`main_es.pdf`](../main_es.pdf) (español), [`Analisis_de_amenazas.pdf`](../Analisis_de_amenazas.pdf), [`diseño_de_roles.pdf`](../diseño_de_roles.pdf), [`Matriz_de_accesom_RBAC.pdf`](../Matriz_de_accesom_RBAC.pdf) | Se añadieron [`DOCUMENTACION_APLICACION.md`](./DOCUMENTACION_APLICACION.md), [`CHECKLIST_MILESTONES.md`](./CHECKLIST_MILESTONES.md) y [`GUIA_AZURE_DESPLIEGUE_Y_CONFIGURACION.md`](./GUIA_AZURE_DESPLIEGUE_Y_CONFIGURACION.md), hallazgos de auditoría interna `H01–H08` y las 5 conclusiones individuales en ambos reportes. Solo resta insertar capturas y recompilar los PDF finales. |
| **Generar el Resource Group en Azure** | ✅ **Ya completado** | Grupo de recursos `rg-cyas-buap` creado en región permitida `eastus` (respetando la política `sys.regionrestriction` de *Azure for Students*). | **No volver a crear.** Solo tomar captura de propiedades y auditar IAM (Parte 12). |
| **Realizar despliegue de recursos** | ✅ **Ya completado y en vivo** | App Service Plan `asp-cyas-free` (Linux **Básico `B1`** bajo *Azure for Students* para estabilidad y disponibilidad), Web App `app-cyas-plataforma-buap26` (`NODE:22-lts`) y pipeline CI/CD en verde desde `main`. | **No redesplegar infraestructura.** Cada push a `main` actualiza automáticamente el código en la Web App existente. |
| **Configurar recursos** | ✅ **Configuración técnica lista** / ⏳ Auditoría IAM | `httpsOnly=true`, `minTlsVersion=1.3`, `scmMinTlsVersion=1.3`, `ftpsState=Disabled`, cabeceras CSP/HSTS/`X-Frame-Options: DENY`, variables `SESSION_SIGNING_SECRET`, `PASSWORD_HASH_SALT`, `STRICT_SECRETS=true`, `AZURE_WEBAPP_PUBLISH_PROFILE` y `AZURE_WEBAPP_NAME`. Verificado en vivo (`301` HTTP→HTTPS, TLS 1.2 rechazado, `/api/health` → `200 OK`). | Pendiente únicamente la **auditoría y captura** de IAM y Cost Management (Parte 12) y la **limpieza post-evaluación** previa autorización del profesor (Parte 13). |
| **Gestión de repositorio (rama `main`, `.gitignore` y secretos)** | ✅ **Completado** | Flujo directo en `main` documentado en [`CONTRIBUTING.md`](../CONTRIBUTING.md), [`.gitignore`](../.gitignore) endurecido (`.env`, `.PublishSettings`, llaves, certificados, builds), carga segura en [`api/src/utils/env.ts`](../api/src/utils/env.ts), plantillas `api/.env.example` y `app/.env.example`, hook local [`.githooks/pre-commit`](../.githooks/pre-commit) y Gitleaks en CI. | Activar `./scripts/setup-git-hooks.sh` (o `.ps1`) en cada copia local del equipo. |

---

## 2. Tablero de Milestones (M1–M7)

| Milestone | Alcance según `Proyecto Final CAS.pdf` | Avance | % | Estado | Siguiente acción concreta |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **M1** | Análisis, arquitectura vectorial EN/ES, roles, matriz RBAC y amenazas (Partes 1–2) | 7 / 7 | 100% | ✅ Completo | — |
| **M2** | Identidades, motor PDP/PEP, políticas RBAC/ABAC/ReBAC, Auth/MFA y correcciones `H01–H05` (Partes 3–6, `RF01–RF06`) | 6 / 6 | 100% | ✅ Completo | — |
| **M3** | Simulación IoT, red VLAN/ACL (`ACL-08`), auditoría inmutable, pruebas `P01–P15` y correcciones `H06–H08` (Partes 7–10, `RF07–RF12`) | 5 / 5 | 100% | ✅ Completo | — |
| **M4** | Despliegue, endurecimiento TLS 1.3 y CI/CD en Azure Básico `B1` (Parte 11) | 5 / 6 | 83% | 🟡 Casi listo | Verificar manualmente en navegador externo las 8 vistas y `P01–P15` |
| **M5** | Documentación técnica de la app, uso, API, buenas prácticas nube y scripts | 5 / 5 | 100% | ✅ Completo | — |
| **M6** | Reportes técnicos PDF (`main.pdf` EN y `main_es.pdf` ES), 19 evidencias (`figuras/`) y 5 conclusiones (Sec. 10–12) | 6 / 9 | 67% | 🟡 Faltan capturas | Capturar pantallas en `figuras/` y recompilar ambos PDF finales |
| **M7** | Gobernanza IAM, Cost Management, demostración final (10 puntos) y limpieza (Partes 12–13, Sec. 11.2) | 0 / 4 | 0% | ⏳ Pendiente equipo | Auditar IAM/Costos en Portal/CLI, presentar demo y limpiar tras evaluación |
| **TOTAL** | **Proyecto integral completo** | **34 / 40** | **85%** | 🟡 **En recta final** | Completar capturas (M4/M6) y evidencias de portal Azure + demo (M7) |

---

## 3. Desglose de Milestones (M1–M7)

### Milestone 1 — Análisis, Arquitectura, Roles, Matriz RBAC y Amenazas (7 / 7)
- [x] Descripción del problema, actores, inventario de recursos/operaciones y selección tecnológica justificada (`main.tex` / `main_es.tex` §1.1, §3.1).
- [x] Diagrama vectorial general de arquitectura de 7 componentes y flujo numerado de 6 pasos (`figuras/arquitectura_en.{tex,pdf,png}`, `figuras/arquitectura_es.{tex,pdf,png}`, `main.tex` / `main_es.tex` §3.1).
- [x] Definición y justificación de la selección tecnológica (`README.md`, `main.tex` / `main_es.tex` §3.1).
- [x] Tabla de análisis de amenazas cubriendo los 6 escenarios mínimos y ampliada a 13 amenazas (`A01–A12` en `Analisis_de_amenazas.pdf`, `A01–A13` con TLS 1.3 en `main.tex` / `main_es.tex` §3.5).
- [x] Definición de los 5 perfiles mínimos (`ADMINISTRADOR`, `PROFESOR`, `TECNICO`, `ESTUDIANTE`, `AUDITOR`) con justificación (`diseño_de_roles.pdf`, `main.tex` / `main_es.tex` §3.2).
- [x] Matriz de acceso RBAC sobre las 10 operaciones obligatorias con justificación por operación (`Matriz_de_accesom_RBAC.pdf`, `api/src/store/seedData.ts`, `main.tex` / `main_es.tex` §3.3).
- [x] Propuesta de reglas contextuales ABAC (`ABAC-01` a `ABAC-04`) y escenarios ReBAC (`ReBAC-01`, `ReBAC-02`) (`main.tex` / `main_es.tex` §3.4).

### Milestone 2 — Módulo de Identidades, Motor PDP/PEP, Políticas y Auth/MFA (6 / 6)
- [x] Módulo de identidades con los 6+ atributos obligatorios (`id`, `nombre`, `rol`, `departamento`, `estado`, `fechaRegistro`, etc.), las 6 funciones obligatorias y protección anti-auto-bloqueo del administrador (`H05`, `api/src/router.ts`, `app/src/pages/UsersPage.tsx`).
- [x] Módulo de recursos protegidos con registro, consulta y edición validada en servidor (`api/src/router.ts`, `app/src/pages/ResourcesPage.tsx`).
- [x] Motor PDP en 5 capas y PEP en servidor con denegación por defecto, verificación de existencia de recurso (`P15`), cuenta activa (`P07`), `Object.hasOwn()` (`H04`), `ABAC-02` extendido a `PROFESOR` (`H03`) y trazabilidad regla por regla (`api/src/engine/pdpEngine.ts`, `api/src/middleware/pep.ts`).
- [x] Protección de rutas administrativas con `HTTP 403` en servidor sin depender de ocultamiento en UI, y contraseñas almacenadas solo como hash HMAC-SHA-256 con sal (`api/src/utils/security.ts`, `api/src/tests/security.test.ts`).
- [x] Implementación de 4 políticas ABAC + 2 políticas ReBAC administrables y evaluables de forma combinada (`app/src/pages/PoliciesPage.tsx`, `app/src/pages/RequestsPage.tsx`).
- [x] Mecanismo de autenticación híbrido (sesiones firmadas HMAC-SHA256 + MFA simulado `482910` + soporte Entra ID acotado a `WEBSITE_AUTH_ENABLED=True` [`H01`]) con factores de conocimiento/posesión/inherencia y propuesta MFA de producción (`app/src/pages/LoginPage.tsx`, `main.tex` / `main_es.tex` §4.3).

### Milestone 3 — Simulación IoT, Segmentación VLAN/ACL, Auditoría y Pruebas `P01–P15` (5 / 5)
- [x] Simulación de los 3 dispositivos IoT en VLAN 40 (`IOT-LOCK-01`, `IOT-SENS-01`, `IOT-MON-01`) con estado, nivel de acceso, confiabilidad, roles permitidos modificables por admin, horario `ABAC-03` para técnicos (`H06`), `HTTP 401` anónimo (`H07`) y registro automático de eventos (`app/src/pages/IotPage.tsx`, `api/src/engine/pdpEngine.ts`).
- [x] Las 5 pruebas obligatorias de la Parte 7 automatizadas en Vitest y ejecutables desde `IotPage.tsx` (`api/src/tests/security.test.ts`).
- [x] Segmentación lógica VLAN 10–50 con roles/dispositivos visibles y 9 reglas ACL priorizadas (`ACL-01..08` + `ACL-DEFAULT`, incluyendo canal acotado `ACL-08` y coincidencia *fail-closed* `H02`) con simulador inter-VLAN (`api/src/engine/aclEngine.ts`, `app/src/pages/NetworkPage.tsx`).
- [x] Módulo de auditoría inmutable solo-anexar con los 8 tipos de evento, filtros por usuario/recurso/resultado/tipo/fecha (`fechaDesde`–`fechaHasta`), exportación JSON/CSV, alcance por rol en `/api/dashboard` (`H08`) y bloqueo `403 AUDIT-IMMUTABLE` (`api/src/store/memoryStore.ts`, `api/src/router.ts`, `app/src/pages/AuditPage.tsx`).
- [x] Suite automatizada de 15 casos de prueba (`P01–P15`) en `api/src/engine/securityTests.ts` y Vitest, consultable y exportable desde `DashboardPage.tsx`.

### Milestone 4 — Despliegue y Endurecimiento en Microsoft Azure (5 / 6)
- [x] Resource Group `rg-cyas-buap` creado en `eastus` cumpliendo la política del sistema `sys.regionrestriction` (hallazgo documentado en `README.md`, `main.tex` y `main_es.tex` §6).
- [x] App Service Plan `asp-cyas-free` (Linux **Básico `B1`** bajo *Azure for Students* para estabilidad y disponibilidad) y Web App `app-cyas-plataforma-buap26` (`NODE:22-lts`) activos.
- [x] Endurecimiento aplicado: `httpsOnly=true`, `minTlsVersion=1.3`, `scmMinTlsVersion=1.3`, `ftpsState=Disabled`, cabeceras CSP/HSTS/`X-Frame-Options: DENY`/`nosniff`/`COOP`/`CORP`/`Cache-Control`, y secretos `SESSION_SIGNING_SECRET`, `PASSWORD_HASH_SALT`, `STRICT_SECRETS=true` en App Settings.
- [x] Pipeline CI/CD y DevSecOps en GitHub Actions (`.github/workflows/azure-app-service.yml`) con compilación, `vitest`, ESLint SAST, Trivy, `npm audit`, Gitleaks y despliegue por `AZURE_WEBAPP_PUBLISH_PROFILE`.
- [x] Verificación técnica en vivo de `https://app-cyas-plataforma-buap26.azurewebsites.net`, `/api/health`, redirección `301`, bloqueo de endpoints sin sesión (`401`/`403`) y rechazo de TLS 1.2 tanto en app como en `.scm`.
- [ ] Verificar manualmente en navegador externo las 8 vistas y las pruebas `P01–P15` sobre la versión desplegada.

### Milestone 5 — Documentación del Proyecto y Scripts Reproducibles (5 / 5)
- [x] `README.md` con visión general, stack, instalación, ejecución local, cuentas ficticias, pruebas y comandos de aprovisionamiento.
- [x] [`docs/DOCUMENTACION_APLICACION.md`](./DOCUMENTACION_APLICACION.md) con manual funcional por vista, arquitectura, referencia de API REST (`/api/*`), matriz de amenazas y guion de demostración.
- [x] [`docs/CHECKLIST_MILESTONES.md`](./CHECKLIST_MILESTONES.md) con seguimiento detallado por milestones, partes, requisitos, evidencias y entregables.
- [x] [`docs/GUIA_AZURE_DESPLIEGUE_Y_CONFIGURACION.md`](./GUIA_AZURE_DESPLIEGUE_Y_CONFIGURACION.md) y [`docs/BUENAS_PRACTICAS_NUBE_AZURE.md`](./BUENAS_PRACTICAS_NUBE_AZURE.md) con estado en Azure, convenciones CAF, selección de regiones, etiquetado, control de costos, endurecimiento y limpieza segura.
- [x] Scripts multiplataforma Bash y PowerShell en `scripts/` (`azure-provision-and-deploy.sh`, `azure-provision-and-deploy.ps1`, `local-deploy.sh`, `local-deploy.ps1`) para aprovisionamiento/endurecimiento en el tenant del cliente y despliegue local.

### Milestone 6 — Reportes Técnicos PDF (EN/ES), Evidencias y Conclusiones (6 / 9)
- [x] Estructura completa en [`main.tex`](../main.tex) (`main.pdf`) y [`main_es.tex`](../main_es.tex) (`main_es.pdf`) con los 21 apartados del enunciado, diagramas vectoriales `figuras/arquitectura_{en,es}.pdf`, TikZ, tablas (`tab:tests`, `tab:audit-findings` `H01–H08`, `tab:azure-iam`) y `references.bib`.
- [ ] Capturas del módulo de identidades (`UsersPage`) y recursos (`ResourcesPage`) e inserción en §4.1.
- [ ] Capturas del motor PDP (`RequestsPage`) y autenticación/MFA (`LoginPage`) e inserción en §4.2–§4.3.
- [ ] Capturas de simulación IoT (`IotPage`), red/ACL (`NetworkPage`), auditoría (`AuditPage`) y suite `15/15` (`DashboardPage`) e inserción en §4.4–§5.
- [ ] Capturas de Azure (salida `sys.regionrestriction`, recurso App Service `B1`, URL pública en navegador externo, IAM, Cost Management y limpieza post-evaluación) e inserción en §6.
- [x] Conclusiones individuales redactadas para los 5 integrantes en ambos reportes (`main.tex` y `main_es.tex` §8, respondiendo las 7 preguntas de la Sec. 12).
- [ ] Recompilar `main.pdf` y `main_es.pdf` (`pdflatex` + `bibtex`) tras insertar las capturas pendientes, verificando que no quede ningún marcador `\evidenciaPendiente`.

### Milestone 7 — Gobernanza IAM, Costos, Demo Final y Limpieza (0 / 4)
- [ ] Consultar IAM de la suscripción y de `rg-cyas-buap`, completar la tabla de roles por integrante bajo mínimo privilegio y tomar capturas (Parte 12).
- [ ] Consultar Cost Management en Azure Portal confirmando consumo controlado bajo *Azure for Students* sin recursos adicionales facturables y tomar captura (Parte 12).
- [ ] Realizar demostración funcional frente al profesor cubriendo los 10 puntos de la Sec. 11.2.
- [ ] Ejecutar limpieza controlada de recursos temporales tras la evaluación (conservando previamente evidencias/código y **sin cancelar la suscripción**, Parte 13).

---

## 4. Trazabilidad completa contra `Proyecto Final CAS.pdf`

### 4.1 Partes de desarrollo (Sección 7.1 a 7.13)

| Parte | Título en PDF | Estado | Evidencia / Implementación en repositorio |
| :--- | :--- | :---: | :--- |
| **7.1** | Análisis y diseño del sistema | ✅ | `figuras/arquitectura_{en,es}.pdf`, `Analisis_de_amenazas.pdf`, `main.tex` / `main_es.tex` §1.1, §3.1, §3.5 |
| **7.2** | Diseño del modelo de control de acceso | ✅ | `diseño_de_roles.pdf`, `Matriz_de_accesom_RBAC.pdf`, `main.tex` / `main_es.tex` §3.2–3.4 |
| **7.3** | Implementación del módulo de identidades | ✅ | `api/src/router.ts`, `app/src/pages/UsersPage.tsx`, `H05` (falta captura en §4.1) |
| **7.4** | Implementación del motor de autorización | ✅ | `api/src/engine/pdpEngine.ts`, `api/src/middleware/pep.ts`, `app/src/pages/RequestsPage.tsx`, `H04` (falta captura en §4.2) |
| **7.5** | Implementación de políticas ABAC y ReBAC | ✅ | `api/src/engine/pdpEngine.ts`, `api/src/store/seedData.ts`, `app/src/pages/PoliciesPage.tsx`, `H02`/`H03` |
| **7.6** | Autenticación y autenticación multifactor | ✅ | `api/src/router.ts`, `api/src/utils/security.ts`, `app/src/pages/LoginPage.tsx`, `H01`, `fig:auth-flow` en §4.3 |
| **7.7** | Simulación de dispositivos IoT | ✅ | `api/src/engine/pdpEngine.ts` (`evaluateIotOperation`), `app/src/pages/IotPage.tsx`, `H06`/`H07`, `api/src/tests/security.test.ts` |
| **7.8** | Segmentación de red y políticas ACL | ✅ | `api/src/engine/aclEngine.ts`, `ACL-08`, `app/src/pages/NetworkPage.tsx`, `fig:network` en §4.5 |
| **7.9** | Módulo de auditoría | ✅ | `api/src/store/memoryStore.ts`, `api/src/router.ts`, `H08`, `app/src/pages/AuditPage.tsx` (falta captura en §4.6) |
| **7.10** | Pruebas de seguridad (`P01–P15`) | ✅ | `api/src/engine/securityTests.ts`, `api/src/tests/security.test.ts`, `app/src/pages/DashboardPage.tsx`, Tabla `tab:tests` (8 campos) en §5 |
| **7.11** | Despliegue en Microsoft Azure | ✅ | `rg-cyas-buap`, `asp-cyas-free` (`B1`), `app-cyas-plataforma-buap26`, `.github/workflows/azure-app-service.yml`, §6 (faltan capturas de portal/navegador) |
| **7.12** | Administración de permisos y recursos en Azure | 🟡 | Inventario, tabla base IAM y análisis en §6 (`tab:azure-iam`); **faltan capturas de Portal IAM, tabla final de integrantes y Cost Management** |
| **7.13** | Evaluación y limpieza del entorno | ⏳ | Plan y comandos documentados en §6 y `docs/GUIA_AZURE_DESPLIEGUE_Y_CONFIGURACION.md`; **ejecutar y capturar solo después de evaluar** |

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
- [x] Mínimo privilegio (matriz RBAC `seedData.ts`, `ACL-08`, roles Azure IAM)
- [x] Separación de responsabilidades (Admin vs. Auditor solo lectura, alcance `/api/dashboard` `H08`)
- [x] Validación de identidad (tokens firmados HMAC-SHA-256 + estado `ACTIVO` + Entra ID acotado `H01`)
- [x] Autorización en cada operación protegida (`enforcePolicy` en `router.ts`)
- [x] Registro de eventos relevantes (8 categorías en `memoryStore.ts`, `appendAuditEvent`)
- [x] Protección de credenciales (HMAC-SHA-256 con sal, `toPublicUser`, secretos en App Settings, Gitleaks)
- [x] Protección contra escalamiento de privilegios (`P02`, `P14`, `HTTP 403`)
- [x] Validación de entradas (`sanitizeText`, validación de email/enteros/protocolos/`Object.hasOwn` `H04`, límite 1 MB)
- [x] Separación entre autenticación y autorización (`LoginPage`/`/api/auth/*` vs. `pep.ts`/`pdpEngine.ts`, `H07`)

### 4.5 Evidencias obligatorias para los reportes PDF (19 ítems, Sec. 10)

| # | Evidencia requerida por PDF | Estado en `main.tex` / `main_es.tex` | Acción / Archivo en `figuras/` |
| :---: | :--- | :---: | :--- |
| 1 | Diagrama general de arquitectura | ✅ Incluida | `figuras/arquitectura_en.pdf` / `figuras/arquitectura_es.pdf` (`fig:architecture`) |
| 2 | Tabla de amenazas y riesgos | ✅ Incluida | Tabla `tab:threats` (`A01–A13`) |
| 3 | Matriz de acceso RBAC | ✅ Incluida | Tabla `tab:matrix` (`10×5`) + `Matriz_de_accesom_RBAC.pdf` |
| 4 | Políticas ABAC y escenario ReBAC | ✅ Incluida | Texto estructurado en §3.4 |
| 5 | Capturas del módulo de identidades | ⏳ Pendiente | Capturar `UsersPage` (alta, edición, rol, estado, permisos, `P14`) → §4.1 |
| 6 | Capturas del módulo de recursos | ⏳ Pendiente | Capturar `ResourcesPage` (catálogo, edición permitida/denegada) → §4.1 |
| 7 | Evidencias del motor de autorización | ⏳ Pendiente | Capturar `RequestsPage` (`PERMITIDO`/`DENEGADO` + traza) → §4.2 |
| 8 | Diagrama del flujo de autenticación | ✅ Incluida | Diagrama TikZ `fig:auth-flow` |
| 9 | Evidencia de configuración MFA o alternativa | ✅ / ⏳ | Propuesta + factores en §4.3; añadir captura de reto MFA en `LoginPage` |
| 10 | Capturas de la simulación IoT | ⏳ Pendiente | Capturar `IotPage` (3 dispositivos + 5 pruebas) → §4.4 |
| 11 | Diagrama de segmentación de red | ✅ Incluida | Diagrama TikZ `fig:network` |
| 12 | Reglas ACL y pruebas | ⏳ Pendiente | Capturar `NetworkPage` (VLANs + 9 ACLs + `P08`/`P10`/`ACL-06`/`ACL-08`) → §4.5 |
| 13 | Capturas del módulo de auditoría | ⏳ Pendiente | Capturar `AuditPage` (filtros + exportación + `P06` `403`) → §4.6 |
| 14 | Tabla de los quince casos de prueba | ✅ / ⏳ | Tabla `tab:tests` (8 campos) incluida; añadir captura `DashboardPage` `15/15` → §5 |
| 15 | Capturas del despliegue en Azure | ⏳ Pendiente | Capturar App Service `B1`, salida `sys.regionrestriction` y GitHub Actions en verde → §6 |
| 16 | URL pública de la aplicación | ✅ / ⏳ | URL ya registrada en §6; capturar navegador externo cargando la URL → §6 |
| 17 | Capturas de administración de permisos en Azure | ⏳ Pendiente | Capturar Azure IAM + completar tabla de integrantes (`tab:azure-iam`) → §6 |
| 18 | Evidencias de administración de costos | ⏳ Pendiente | Capturar Cost Management en Azure Portal → §6 |
| 19 | Evidencia de limpieza del entorno | ⏳ Pendiente | Capturar tras la evaluación final sin cancelar la suscripción → §6 |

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
