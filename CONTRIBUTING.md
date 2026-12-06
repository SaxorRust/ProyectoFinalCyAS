# Guía de Colaboración y Gestión del Repositorio (`main` + `.gitignore` + Secretos)

Esta guía define el flujo de trabajo del equipo en **GitHub (`SaxorRust/ProyectoFinalCyAS`)**, diseñado para ser simple, rápido y seguro considerando que varios colaboradores tienen poca experiencia previa con control de versiones.

---

## 1. Flujo de trabajo en una sola rama (`main`)

Para agilizar el progreso del proyecto y evitar bloqueos por ramas paralelas, *merges* complejos o Pull Requests atascados:

- **Todo el desarrollo del equipo se realiza directamente sobre la rama principal `main`.**
- No es necesario crear ramas nuevas (`feature/...`, `fix/...`) ni abrir Pull Requests para avanzar en el proyecto.
- La excepción automática son las alertas semanales de Dependabot (`.github/dependabot.yml`), que GitHub gestiona de forma aislada.

### Rutina diaria en 5 pasos (copiar y pegar)

1. **Antes de empezar a editar, descarga lo último de `main`:**
   ```bash
   git switch main
   git pull --rebase origin main
   ```

2. **Activa el hook local anti-secretos (solo la primera vez en tu computadora):**
   - Linux / macOS / Git Bash:
     ```bash
     ./scripts/setup-git-hooks.sh
     ```
   - Windows PowerShell:
     ```powershell
     .\scripts\setup-git-hooks.ps1
     ```

3. **Realiza tus cambios y verifica que compile/pase pruebas (si tocaste código):**
   ```bash
   ./scripts/local-deploy.sh --mode verify
   ```
   *(En Windows PowerShell: `.\scripts\local-deploy.ps1 -Mode verify`)*

4. **Revisa qué archivos modificaste antes de preparar el commit:**
   ```bash
   git status
   ```
   > **Regla de oro:** Verifica que en `git status` **no** aparezcan archivos `.env`, `*.PublishSettings`, llaves (`*.pem`, `*.key`), `node_modules/` ni `dist/`. Si ves uno, detente y no lo agregues.

5. **Guarda y sube tus cambios a `main`:**
   ```bash
   git add <archivo1> <archivo2>
   git commit -m "docs: descripcion corta de tu cambio"
   git push origin main
   ```

### ¿Qué hacer si `git push origin main` dice que hay cambios remotos o si creaste otra rama por error?

- **Si un compañero subió cambios antes que tú:**
  ```bash
  git pull --rebase origin main
  # Si Git marca un archivo en conflicto, ábrelo, elige la versión correcta, guarda y ejecuta:
  git add <archivo_resuelto>
  git rebase --continue
  git push origin main
  ```
- **Si por error creaste o cambiaste a otra rama:**
  ```bash
  git switch main
  ```

---

## 2. Protección con `.gitignore`

El archivo [`.gitignore`](.gitignore) bloquea automáticamente:

- **Dependencias y artefactos de compilación:** `node_modules/`, `dist/`, `build/`, `deploy-package/`, `deploy*.zip`, `*.tsbuildinfo`.
- **Variables de entorno y archivos de secretos:** `.env`, `.env.*`, `*.env` (excepto las plantillas seguras `.env.example`), `local.settings.json`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `*.cer`, `*.crt`, `*.publishsettings`, `*.PublishSettings`, `*publishprofile*.xml`, `*credentials*.json`, `*cuenta*azure*`, `.azure/`.
- **Temporales de LaTeX, logs e IDE:** `*.aux`, `*.bbl`, `*.blg`, `*.fdb_latexmk`, `*.fls`, `*.out`, `*.synctex.gz`, `*.toc`, `*.log`, `.vscode/`, `.idea/`, `.DS_Store`, `Thumbs.db`.

---

## 3. Gestión y cuidado de secretos (`.env` y nivel de código)

Nunca subas contraseñas reales, tokens, llaves privadas ni perfiles de publicación a GitHub. El proyecto aplica defensa en **cuatro capas**:

### Capa 1 — Archivos `.env` locales (solo en tu PC)
- **Backend (`api/`):** Copia [`api/.env.example`](api/.env.example) a `api/.env` (ignorado por Git). Al iniciar en desarrollo (`npm run dev`), la API carga `api/.env` mediante [`api/src/utils/env.ts`](api/src/utils/env.ts) sin sobrescribir variables del sistema ni imprimir valores.
- **Frontend (`app/`):** Consulta [`app/.env.example`](app/.env.example). **Jamás pongas secretos en variables `VITE_*`**, porque Vite las incluye en el JavaScript público del navegador.
- Para generar valores aleatorios locales:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```

### Capa 2 — Secretos a nivel de código (`api/src/utils/security.ts`)
- No existen llaves criptográficas fijas (*hardcoded*) en [`api/src/utils/security.ts`](api/src/utils/security.ts).
- Si `SESSION_SIGNING_SECRET` o `PASSWORD_HASH_SALT` no están definidos en desarrollo, el servidor genera claves efímeras con `crypto.randomBytes`.
- En producción (`STRICT_SECRETS=true`), la API exige variables reales configuradas en **Azure App Service → Environment variables (App Settings)** y rechaza cadenas cortas o marcadores débiles (`changeme`, `secret`, `password`, etc.).
- Las credenciales `LabDemo#2026` / `482910` visibles en la interfaz son **exclusivamente datos ficticios académicos** (`*.demo.buap.edu`) exigidos por la rúbrica de demostración y almacenados como hash HMAC-SHA-256 con sal.

### Capa 3 — Hook local `pre-commit` (`.githooks/pre-commit`)
Antes de permitir cada `git commit` en `main`, el hook bloquea automáticamente:
- Intentos de agregar `.env`, `.PublishSettings`, `*.pem`, `*.key`, `local.settings.json`, `*credentials*.json` o `*cuenta*azure*`.
- Líneas de código o configuración con llaves privadas PEM/SSH, tokens de GitHub (`ghp_`, `github_pat_`), llaves AWS, `AccountKey`/`SharedAccessKey` de Azure, `userPWD` de Publish Profiles, secretos `SESSION_SIGNING_SECRET`/`PASSWORD_HASH_SALT` hardcodeados o secretos en `VITE_*`.

### Capa 4 — Validación automática en GitHub Actions (`.github/workflows/azure-app-service.yml`)
Cada `push` a `main` ejecuta automáticamente:
- Verificación de archivos sensibles rastreados en Git.
- Escaneo completo de código e historial con **Gitleaks** (`.gitleaks.toml`).
- SAST (`eslint-plugin-security`), **Trivy**, `npm audit`, pruebas de seguridad (`P01–P15`) y despliegue continuo a Azure usando `secrets.AZURE_WEBAPP_PUBLISH_PROFILE` (sin imprimir secretos en logs).
