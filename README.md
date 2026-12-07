# ProyectoFinalCyAS — Plataforma Integral de Control de Acceso en Microsoft Azure

**Benemérita Universidad Autónoma de Puebla (BUAP) · Facultad de Ciencias de la Computación**  
Materia: Control y Acceso de Sistemas · Prof. Enrique Morales Aguilar

Plataforma integral de control de acceso para un laboratorio universitario que combina **RBAC**, **ABAC** y **ReBAC** en un motor de decisión (**PDP**) protegido por un punto de aplicación (**PEP**) en servidor, junto con administración de identidades, recursos protegidos, simulación de dispositivos IoT (VLAN 40), segmentación de red (VLAN 10–50) con reglas ACL, bitácora de auditoría inmutable (*append-only*) y suite automatizada de 15 pruebas de seguridad (`P01–P15`).

> **Aplicación desplegada en vivo (Azure App Service Linux Basic `B1`):** [https://app-cyas-plataforma-buap26.azurewebsites.net](https://app-cyas-plataforma-buap26.azurewebsites.net)  
> **Endpoint de salud:** [https://app-cyas-plataforma-buap26.azurewebsites.net/api/health](https://app-cyas-plataforma-buap26.azurewebsites.net/api/health)

---

## Arquitectura y Stack Tecnológico

| Componente | Tecnología | Ubicación |
| :--- | :--- | :--- |
| **Interfaz de usuario (8 vistas)** | React 19 + TypeScript + Vite + Tailwind CSS v4 | [`app/`](app/) |
| **Zona de confianza (PEP + PDP + API)** | Servidor unificado Node.js 22 + TypeScript (compatible Azure Functions v4) | [`api/src/server.ts`](api/src/server.ts) / [`api/src/index.ts`](api/src/index.ts) |
| **Autenticación y MFA** | Sesiones firmadas HMAC-SHA256 + MFA simulado + soporte opcional Microsoft Entra ID (`/.auth/login/aad`) | [`api/src/middleware/pep.ts`](api/src/middleware/pep.ts) |
| **Motor de autorización (PDP)** | Evaluación en capas: Autenticación/ABAC-01 → Recurso → RBAC → ABAC → ACL → ReBAC | [`api/src/engine/pdpEngine.ts`](api/src/engine/pdpEngine.ts) |
| **Segmentación de red y ACL** | VLAN 10–50 + reglas ordenadas con denegación por defecto | [`api/src/engine/aclEngine.ts`](api/src/engine/aclEngine.ts) |
| **Pruebas de seguridad (`P01–P15`)** | Vitest + endpoint `/api/tests` (RF11) | [`api/src/tests/security.test.ts`](api/src/tests/security.test.ts) |
| **Despliegue en la nube** | Azure App Service Linux (**Plan Básico `B1`**, `NODE:22-lts`) + GitHub Actions | [`.github/workflows/azure-app-service.yml`](.github/workflows/azure-app-service.yml) |

---

## Documentación y seguimiento del proyecto

| Documento | Contenido | Archivo |
| :--- | :--- | :--- |
| **Checklist de avances y Milestones (`M1–M7`)** | Trazabilidad contra `Proyecto Final CAS.pdf`, avances completados y pendientes del equipo | [`docs/CHECKLIST_MILESTONES.md`](docs/CHECKLIST_MILESTONES.md) |
| **Documentación de la aplicación y uso** | Manual por vista (8 módulos), referencia de API REST (`/api/*`), amenazas y guion de demo | [`docs/DOCUMENTACION_APLICACION.md`](docs/DOCUMENTACION_APLICACION.md) |
| **Guía operativa de Azure** | Inventario ya desplegado (`rg-cyas-buap`), comandos de verificación, IAM/costos `$0`, capturas y limpieza | [`docs/GUIA_AZURE_DESPLIEGUE_Y_CONFIGURACION.md`](docs/GUIA_AZURE_DESPLIEGUE_Y_CONFIGURACION.md) |
| **Buenas prácticas en la nube** | Convenciones CAF, selección de regiones, etiquetado FinOps, costos `$0` y endurecimiento Azure | [`docs/BUENAS_PRACTICAS_NUBE_AZURE.md`](docs/BUENAS_PRACTICAS_NUBE_AZURE.md) |
| **Scripts de aprovisionamiento y despliegue** | Bash y PowerShell para aprovisionar/endurecer en Azure y ejecutar despliegue local | [`scripts/`](scripts/) |
| **Gestión del repositorio y secretos** | Flujo directo en `main`, `.gitignore`, `.env` local y hook `pre-commit` anti-fugas | [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| **Reporte técnico LaTeX** | Documento técnico completo (21 apartados) para entrega en PDF | [`main.tex`](main.tex) |

---

## Requisitos previos

- **Node.js 22+** (`>=22.12.0`) y **npm 10+**.

---

## Instalación y ejecución local

### 1. Instalar dependencias y activar protección de secretos

```bash
# Activa el hook pre-commit local anti-secretos (.githooks/pre-commit)
./scripts/setup-git-hooks.sh

# Copia la plantilla de entorno local (nunca subas .env a Git)
cp api/.env.example api/.env

cd api && npm install
cd ../app && npm install
```

> **Flujo de trabajo del equipo:** Todos los cambios se integran directamente en la rama principal `main` siguiendo [`CONTRIBUTING.md`](CONTRIBUTING.md) para agilizar la colaboración y evitar errores de ramas.

### 2. Iniciar el servidor API local (puerto `7071`)

```bash
cd api
npm run dev
```

### 3. Iniciar el frontend en modo desarrollo (puerto `5173`)

En otra terminal:

```bash
cd app
npm run dev
```

Abre `http://localhost:5173` en tu navegador. Vite reenvía automáticamente `/api/*` hacia `http://localhost:7071`.

---

## Cuentas ficticias de prueba

> Todas las credenciales son exclusivamente ficticias para demostración académica. Ninguna contraseña se almacena en texto plano (se usa hash SHA-256 con sal).

- **Contraseña común de prueba:** `LabDemo#2026`
- **Código MFA simulado:** `482910` (solicitado en perfiles con MFA habilitado)

| Perfil | Correo de prueba | Estado | MFA |
| :--- | :--- | :--- | :--- |
| Administrador | `admin.lab@demo.buap.edu` | ACTIVO | Sí |
| Profesor (Grupo `GRP-CYAS-101`) | `profesor.cyas@demo.buap.edu` | ACTIVO | Sí |
| Profesor (Grupo `GRP-REDES-202`) | `profesor.redes@demo.buap.edu` | ACTIVO | Sí |
| Técnico (`08:00–18:00`) | `tecnico.lab@demo.buap.edu` | ACTIVO | Sí |
| Estudiante (Ciberseguridad) | `estudiante.cyas@demo.buap.edu` | ACTIVO | No |
| Auditor (Solo lectura) | `auditor.fcc@demo.buap.edu` | ACTIVO | Sí |
| Estudiante deshabilitado (`P07`) | `estudiante.inactivo@demo.buap.edu` | DESHABILITADO | No |

---

## Ejecución de pruebas de seguridad (`P01–P15`)

```bash
cd api
npm test
```

Las 15 pruebas obligatorias (`P01–P15`), las 5 pruebas de IoT, la inmutabilidad de la bitácora (`DELETE /api/audit` → `403 AUDIT-IMMUTABLE`) y la protección contra escalamiento de privilegios (`P02`, `P14`) también pueden consultarse y exportarse en JSON/CSV desde la vista **Panel principal** (`RF11` y `RF12`).

---

## Despliegue en Microsoft Azure (Plan Básico `B1` — Azure App Service)

### Instancia desplegada en vivo

- **Aplicación desplegada en vivo (App Service Linux Basic `B1`):** [https://app-cyas-plataforma-buap26.azurewebsites.net](https://app-cyas-plataforma-buap26.azurewebsites.net)
- **Endpoint de salud (`/api/health`):** [https://app-cyas-plataforma-buap26.azurewebsites.net/api/health](https://app-cyas-plataforma-buap26.azurewebsites.net/api/health)

### Hallazgo técnico en *Azure for Students* (`sys.regionrestriction`) y elección de `B1`

Durante la verificación en la suscripción estudiantil (*Azure for Students*), la política de sistema `sys.regionrestriction` (`b86dabb9-b578-4d7b-b842-3b45e95769a1`, `assignmentType: System`, `mode: Indexed`, `effect: deny`, sin exenciones) restringe el despliegue únicamente a `{eastus, mexicocentral, germanywestcentral, chilecentral, norwayeast}`, mientras que `Microsoft.Web/staticSites` solo soporta `{Central US, East US 2, West US 2, West Europe, East Asia}` (intersección vacía $\rightarrow$ error `RequestDisallowedByPolicy`).

Para operar en una región permitida (`eastus`) sin cambiar a planes de pago por uso, la plataforma se despliega en **Azure App Service (Linux, SKU Básico `B1`, `NODE:22-lts`)** mediante el servidor unificado [`api/src/server.ts`](api/src/server.ts), que sirve el frontend compilado y los endpoints `/api/*` en un mismo origen. Se eligió **`B1`** sobre `F1` —dentro de la suscripción *Azure for Students*— para eliminar la cuota de 60 min/día de CPU, habilitar *Always On* y mejorar la estabilidad y disponibilidad durante pruebas y evaluación.

### Aprovisionamiento recomendado (Azure CLI + GitHub CLI en local)

```bash
RG="rg-cyas-buap"
LOC="eastus"           # Regiones permitidas: eastus, mexicocentral, germanywestcentral, chilecentral, norwayeast
PLAN="asp-cyas-free"
APP="app-cyas-plataforma-<sufijo-unico>"

az group create --name "$RG" --location "$LOC"
az appservice plan create --name "$PLAN" --resource-group "$RG" --location "$LOC" --sku B1 --is-linux
az webapp create --name "$APP" --resource-group "$RG" --plan "$PLAN" --runtime "NODE:22-lts"

# Endurecimiento HTTPS y TLS
az webapp update --name "$APP" --resource-group "$RG" --https-only true --output none
az webapp config set --name "$APP" --resource-group "$RG" --min-tls-version "1.3" --generic-configurations '{"scmMinTlsVersion":"1.3"}' --ftps-state "Disabled" --startup-file "node dist/src/server.js" --output none

# Variables de entorno seguras en Azure (sin imprimir valores)
az webapp config appsettings set \
  --name "$APP" \
  --resource-group "$RG" \
  --settings \
    SESSION_SIGNING_SECRET="$(openssl rand -hex 32)" \
    PASSWORD_HASH_SALT="$(openssl rand -hex 16)" \
    STRICT_SECRETS="true" \
    SCM_DO_BUILD_DURING_DEPLOYMENT="false" \
  --output none

# Habilitar SCM para publish profile y enviarlo por pipe directo a GitHub Secrets
az resource update --resource-group "$RG" --name scm --namespace Microsoft.Web \
  --resource-type basicPublishingCredentialsPolicies --parent "sites/${APP}" --set properties.allow=true --output none

az webapp deployment list-publishing-profiles --name "$APP" --resource-group "$RG" --xml \
  | gh secret set AZURE_WEBAPP_PUBLISH_PROFILE -R SaxorRust/ProyectoFinalCyAS
gh variable set AZURE_WEBAPP_NAME -R SaxorRust/ProyectoFinalCyAS --body "$APP"

gh workflow run azure-app-service.yml -R SaxorRust/ProyectoFinalCyAS --ref main -f deploy=true
```

---

## Pipeline CI/CD y controles DevSecOps (GitHub Actions)

El flujo [`.github/workflows/azure-app-service.yml`](.github/workflows/azure-app-service.yml) y [`.github/dependabot.yml`](.github/dependabot.yml) automatizan los controles de calidad, seguridad y entrega continua sobre Node.js 22:

| Control | Herramienta / Verificación | Bloqueante |
| :--- | :--- | :--- |
| **Compilación y sintaxis** | Validación JSON/YAML/TOML, `tsc --noEmit`, `tsc`, `vite build`, prueba HTTP/smoke del paquete standalone y suite `P01–P15` (`vitest`) | Sí |
| **Calidad de código y buenas prácticas** | ESLint (`--max-warnings=0`), `typescript-eslint`, `eslint-plugin-react-hooks`, `.editorconfig` | Sí |
| **Vulnerabilidades básicas (SAST y config)** | `eslint-plugin-security`, Trivy (`vuln,misconfig` `HIGH,CRITICAL`) y cabeceras HTTP de seguridad en [`api/src/server.ts`](api/src/server.ts) | Sí |
| **Dependencias obsoletas y vulnerables** | `npm audit --audit-level=moderate`, reporte `npm outdated` en resumen y Dependabot semanal | Sí (`audit`) |
| **Inspección y manejo de secretos** | Gitleaks (`.gitleaks.toml`), bloqueo de `.env`/`.publishsettings`/llaves en git y secretos dinámicos por variables de entorno | Sí |
| **CI/CD a Azure App Service (`B1`)** | `Azure/webapps-deploy` (`NODE:22-lts`, paquete standalone zip y verificación `/api/health`) cuando `AZURE_WEBAPP_PUBLISH_PROFILE` está configurado | Sí (al existir secreto) |

### Comandos locales de verificación

```bash
# Backend (/api)
cd api
npm run lint
npm run typecheck
npm run build
npm test
npm audit --audit-level=moderate

# Frontend (/app)
cd ../app
npm run lint
npm run typecheck
npm run build
npm audit --audit-level=moderate
```
