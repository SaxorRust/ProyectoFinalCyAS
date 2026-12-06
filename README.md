# ProyectoFinalCyAS — Plataforma Integral de Control de Acceso en Microsoft Azure

**Benemérita Universidad Autónoma de Puebla (BUAP) · Facultad de Ciencias de la Computación**  
Materia: Control y Acceso de Sistemas · Prof. Enrique Morales Aguilar

Plataforma integral de control de acceso para un laboratorio universitario que combina **RBAC**, **ABAC** y **ReBAC** en un motor de decisión (**PDP**) protegido por un punto de aplicación (**PEP**) en servidor, junto con administración de identidades, recursos protegidos, simulación de dispositivos IoT (VLAN 40), segmentación de red (VLAN 10–50) con reglas ACL, bitácora de auditoría inmutable (*append-only*) y suite automatizada de 15 pruebas de seguridad (`P01–P15`).

---

## Arquitectura y Stack Tecnológico

| Componente | Tecnología | Ubicación |
| :--- | :--- | :--- |
| **Interfaz de usuario (8 vistas)** | React 19 + TypeScript + Vite + Tailwind CSS v4 | [`app/`](app/) |
| **Zona de confianza (PEP + PDP + API)** | Azure Functions v4 (Node.js 22 + TypeScript) | [`api/`](api/) |
| **Autenticación y MFA** | Sesiones firmadas HMAC-SHA256 + MFA simulado + soporte opcional Microsoft Entra ID (`/.auth/login/aad`) | [`api/src/middleware/pep.ts`](api/src/middleware/pep.ts) |
| **Motor de autorización (PDP)** | Evaluación en capas: Autenticación/ABAC-01 → Recurso → RBAC → ABAC → ACL → ReBAC | [`api/src/engine/pdpEngine.ts`](api/src/engine/pdpEngine.ts) |
| **Segmentación de red y ACL** | VLAN 10–50 + reglas ordenadas con denegación por defecto | [`api/src/engine/aclEngine.ts`](api/src/engine/aclEngine.ts) |
| **Pruebas de seguridad (`P01–P15`)** | Vitest + endpoint `/api/tests` (RF11) | [`api/src/tests/security.test.ts`](api/src/tests/security.test.ts) |
| **Despliegue en la nube** | Azure Static Web Apps (**Plan Free**) + GitHub Actions | [`.github/workflows/azure-static-web-apps.yml`](.github/workflows/azure-static-web-apps.yml) |

---

## Requisitos previos

- **Node.js 22+** (`>=22.12.0`) y **npm 10+**.

---

## Instalación y ejecución local

### 1. Instalar dependencias

```bash
cd api && npm install
cd ../app && npm install
```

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

## Despliegue en Microsoft Azure (Plan Free)

### Opción recomendada (Azure CLI + GitHub CLI en entorno local)

Crear el recurso sin `--source` evita que Azure genere un segundo workflow duplicado, reutilizando directamente [`.github/workflows/azure-static-web-apps.yml`](.github/workflows/azure-static-web-apps.yml):

```bash
RG="rg-cyas-buap"
LOC="eastus2"          # Otras regiones válidas en Free: centralus, westus2, westeurope, eastasia
APP="swa-cyas-plataforma"

az group create --name "$RG" --location "$LOC"
az staticwebapp create --name "$APP" --resource-group "$RG" --location "$LOC" --sku Free

# Variables de entorno seguras en Azure (sin imprimir valores)
az staticwebapp appsettings set \
  --name "$APP" \
  --resource-group "$RG" \
  --setting-names \
    SESSION_SIGNING_SECRET="$(openssl rand -hex 32)" \
    PASSWORD_HASH_SALT="$(openssl rand -hex 16)" \
    STRICT_SECRETS="true" \
  --output none

# Pasar el deployment token directo a GitHub Secrets y disparar despliegue
az staticwebapp secrets list --name "$APP" --resource-group "$RG" --query "properties.apiKey" -o tsv \
  | gh secret set AZURE_STATIC_WEB_APPS_API_TOKEN -R SaxorRust/ProyectoFinalCyAS

gh workflow run azure-static-web-apps.yml -R SaxorRust/ProyectoFinalCyAS --ref main -f deploy=true
```

### Alternativa manual (Azure Portal)

1. Crear un recurso **Azure Static Web Apps** seleccionando el plan **Free** en la suscripción estudiantil (*Azure for Students*).
2. Conectar este repositorio de GitHub y rama `main` con los parámetros:
   - **App location:** `/app`
   - **Api location:** `/api`
   - **Output location:** `dist`
3. Verificar que el secreto `AZURE_STATIC_WEB_APPS_API_TOKEN` quedó registrado en GitHub Actions (**Settings → Secrets and variables → Actions**).
4. Definir `SESSION_SIGNING_SECRET`, `PASSWORD_HASH_SALT` y `STRICT_SECRETS=true` en las variables de entorno (*Environment variables*) del recurso en Azure Portal (ver [`api/.env.example`](api/.env.example) para desarrollo local).

---

## Pipeline CI/CD y controles DevSecOps (GitHub Actions)

El flujo [`.github/workflows/azure-static-web-apps.yml`](.github/workflows/azure-static-web-apps.yml) y [`.github/dependabot.yml`](.github/dependabot.yml) automatizan los controles de calidad, seguridad y entrega continua sobre Node.js 22:

| Control | Herramienta / Verificación | Bloqueante |
| :--- | :--- | :--- |
| **Compilación y sintaxis** | Validación JSON/YAML/TOML, `tsc --noEmit`, `tsc`, `vite build` y suite `P01–P15` (`vitest`) | Sí |
| **Calidad de código y buenas prácticas** | ESLint (`--max-warnings=0`), `typescript-eslint`, `eslint-plugin-react-hooks`, `.editorconfig` | Sí |
| **Vulnerabilidades básicas (SAST y config)** | `eslint-plugin-security`, Trivy (`vuln,misconfig` `HIGH,CRITICAL`) y cabeceras en [`app/public/staticwebapp.config.json`](app/public/staticwebapp.config.json) | Sí |
| **Dependencias obsoletas y vulnerables** | `npm audit --audit-level=moderate`, reporte `npm outdated` en resumen y Dependabot semanal | Sí (`audit`) |
| **Inspección y manejo de secretos** | Gitleaks (`.gitleaks.toml`), bloqueo de `.env`/llaves en git y secretos dinámicos por variables de entorno | Sí |
| **CI/CD a Azure Static Web Apps** | `Azure/static-web-apps-deploy` (`node:22`, previews por PR y limpieza al cerrar PR) cuando `AZURE_STATIC_WEB_APPS_API_TOKEN` está configurado | Sí (al existir secreto) |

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
