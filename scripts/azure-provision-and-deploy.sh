#!/usr/bin/env bash
# ==============================================================================
# Aprovisionamiento, endurecimiento de seguridad y despliegue en Microsoft Azure
# ProyectoFinalCyAS — Plataforma Integral de Control de Acceso (BUAP / FCC)
# ==============================================================================
# Buenas practicas integradas (CAF + Well-Architected + Azure for Students):
#   - Convencion de nombres CAF: rg-*, asp-*, app-* (minusculas, sin caracteres invalidos)
#   - Validacion de region permitida por sys.regionrestriction (default: eastus)
#   - Plan Basico B1 (estabilidad/disponibilidad bajo Azure for Students) o F1; bloquea SKUs superiores sin --allow-paid-sku
#   - Etiquetado FinOps obligatorio (project, environment, owner, cost-center, managed-by, cost-tier)
#   - Endurecimiento: HTTPS-only, TLS 1.3 (sitio + SCM), FTPS Disabled, HTTP/2,
#     Remote Debugging off, Managed Identity y secretos CSPRNG sin impresion en consola
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

RESOURCE_GROUP="${AZURE_RESOURCE_GROUP:-rg-cyas-buap}"
LOCATION="${AZURE_LOCATION:-eastus}"
PLAN_NAME="${AZURE_PLAN_NAME:-asp-cyas-free}"
APP_NAME="${AZURE_WEBAPP_NAME:-app-cyas-plataforma-buap26}"
SKU="B1"
ENVIRONMENT="prod"
OWNER="buap-fcc-cyas"
COST_CENTER="BUAP-FCC-CYAS"
GITHUB_REPO="SaxorRust/ProyectoFinalCyAS"

ALLOW_PAID_SKU=false
DEPLOY_LOCAL_ZIP=false
CONFIGURE_GITHUB=false
HARDEN_ONLY=false
AUDIT_ONLY=false
ROTATE_SECRETS=false
DRY_RUN=false
CREATE_BUDGET=false
BUDGET_AMOUNT="1"

ALLOWED_REGIONS=("eastus" "mexicocentral" "germanywestcentral" "chilecentral" "norwayeast")

usage() {
  cat <<'EOF'
Uso: ./scripts/azure-provision-and-deploy.sh [opciones]

Opciones:
  --resource-group <nombre>   Nombre del Resource Group (CAF: rg-*, default: rg-cyas-buap)
  --location <region>         Region Azure (default: eastus; permitidas Azure for Students:
                              eastus, mexicocentral, germanywestcentral, chilecentral, norwayeast)
  --plan <nombre>             Nombre del App Service Plan (CAF: asp-*, default: asp-cyas-free)
  --app-name <nombre>         Nombre global del Web App (CAF: app-*, default: app-cyas-plataforma-buap26)
  --sku <sku>                 SKU del plan (default: B1 para estabilidad/disponibilidad; tambien admite F1)
  --environment <env>         Etiqueta de entorno: dev | demo | prod (default: prod)
  --owner <owner>             Etiqueta owner/responsable (default: buap-fcc-cyas)
  --cost-center <cc>          Etiqueta centro de costos (default: BUAP-FCC-CYAS)
  --github-repo <owner/repo>  Repositorio GitHub para CI/CD (default: SaxorRust/ProyectoFinalCyAS)
  --deploy-local-zip          Compila en local y despliega paquete zip directo a Azure
  --configure-github          Configura secret AZURE_WEBAPP_PUBLISH_PROFILE y var AZURE_WEBAPP_NAME via gh
  --harden-only               Solo aplica endurecimiento y etiquetas a recursos ya existentes
  --audit-only                Solo audita configuracion, IAM, TLS 1.3 y salud sin modificar recursos
  --rotate-secrets            Regenera SESSION_SIGNING_SECRET y PASSWORD_HASH_SALT (si no, preserva existentes)
  --create-budget             Intenta crear presupuesto de alerta mensual ($1 USD) en el RG
  --allow-paid-sku            Permite explicitamente un SKU superior a F1/B1 (deshabilitado por seguridad)
  --dry-run                   Muestra las acciones sin ejecutar cambios en Azure
  -h, --help                  Muestra esta ayuda
EOF
}

log_info() { printf '[INFO] %s\n' "$1"; }
log_warn() { printf '[WARN] %s\n' "$1" >&2; }
log_err()  { printf '[ERROR] %s\n' "$1" >&2; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --resource-group) RESOURCE_GROUP="$2"; shift 2 ;;
    --location) LOCATION="$2"; shift 2 ;;
    --plan) PLAN_NAME="$2"; shift 2 ;;
    --app-name) APP_NAME="$2"; shift 2 ;;
    --sku) SKU="$2"; shift 2 ;;
    --environment) ENVIRONMENT="$2"; shift 2 ;;
    --owner) OWNER="$2"; shift 2 ;;
    --cost-center) COST_CENTER="$2"; shift 2 ;;
    --github-repo) GITHUB_REPO="$2"; shift 2 ;;
    --deploy-local-zip) DEPLOY_LOCAL_ZIP=true; shift ;;
    --configure-github) CONFIGURE_GITHUB=true; shift ;;
    --harden-only) HARDEN_ONLY=true; shift ;;
    --audit-only) AUDIT_ONLY=true; shift ;;
    --rotate-secrets) ROTATE_SECRETS=true; shift ;;
    --create-budget) CREATE_BUDGET=true; shift ;;
    --allow-paid-sku) ALLOW_PAID_SKU=true; shift ;;
    --dry-run) DRY_RUN=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *) log_err "Opcion desconocida: $1"; usage; exit 1 ;;
  esac
done

validate_caf_names() {
  if [[ ! "$RESOURCE_GROUP" =~ ^rg-[a-z0-9-]{2,80}$ ]]; then
    log_err "Resource Group '$RESOURCE_GROUP' no cumple convencion CAF (^rg-[a-z0-9-]{2,80}$)."
    exit 1
  fi
  if [[ ! "$PLAN_NAME" =~ ^asp-[a-z0-9-]{2,36}$ ]]; then
    log_err "App Service Plan '$PLAN_NAME' no cumple convencion CAF (^asp-[a-z0-9-]{2,36}$)."
    exit 1
  fi
  if [[ ! "$APP_NAME" =~ ^app-[a-z0-9-]{2,56}$ ]]; then
    log_err "Web App '$APP_NAME' no cumple convencion CAF (^app-[a-z0-9-]{2,56}$)."
    exit 1
  fi
  if [[ ! "$ENVIRONMENT" =~ ^(dev|demo|prod)$ ]]; then
    log_err "Entorno '$ENVIRONMENT' invalido. Usa dev, demo o prod."
    exit 1
  fi
}

validate_cost_and_region() {
  if [[ "$SKU" != "F1" && "$SKU" != "B1" && "$ALLOW_PAID_SKU" != "true" ]]; then
    log_err "SKU '$SKU' excede los planes autorizados (F1 o B1 bajo Azure for Students). Usa --allow-paid-sku solo si es intencional."
    exit 1
  fi

  local region_ok=false
  for r in "${ALLOWED_REGIONS[@]}"; do
    if [[ "$LOCATION" == "$r" ]]; then
      region_ok=true
      break
    fi
  done
  if [[ "$region_ok" != "true" ]]; then
    log_warn "Region '$LOCATION' no esta en la lista conocida de Azure for Students (${ALLOWED_REGIONS[*]})."
    log_warn "Si existe sys.regionrestriction en la suscripcion, el aprovisionamiento fallara con RequestDisallowedByPolicy."
  fi
}

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    log_err "Comando requerido no encontrado en PATH: $1"
    exit 1
  fi
}

run_or_dry() {
  if [[ "$DRY_RUN" == "true" ]]; then
    printf '[DRY-RUN] %s\n' "$*"
  else
    "$@"
  fi
}

audit_live_http() {
  local base_url="https://${APP_NAME}.azurewebsites.net"
  local scm_url="https://${APP_NAME}.scm.azurewebsites.net"

  log_info "Verificando redireccion HTTP -> HTTPS y TLS 1.3 en vivo (${base_url})..."
  local http_code
  http_code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://${APP_NAME}.azurewebsites.net/" || echo "000")"
  if [[ "$http_code" == "301" || "$http_code" == "308" ]]; then
    log_info "Redireccion HTTP -> HTTPS OK (HTTP ${http_code})."
  else
    log_warn "Redireccion HTTP devolvio HTTP ${http_code} (esperado 301/308)."
  fi

  if curl -sI --max-time 8 --tls-max 1.2 "${base_url}/api/health" >/dev/null 2>&1; then
    log_warn "ALERTA: El endpoint principal acepto TLS <= 1.2."
  else
    log_info "TLS <= 1.2 rechazado correctamente en app principal (minTlsVersion=1.3)."
  fi

  if curl -sI --max-time 8 --tls-max 1.2 "${scm_url}/" >/dev/null 2>&1; then
    log_warn "ALERTA: El endpoint SCM acepto TLS <= 1.2."
  else
    log_info "TLS <= 1.2 rechazado correctamente en endpoint SCM (scmMinTlsVersion=1.3)."
  fi

  local health_json
  health_json="$(curl -fsS --max-time 15 "${base_url}/api/health" || true)"
  if [[ "$health_json" == *'"ok":true'* ]]; then
    log_info "Endpoint /api/health operativo: ${health_json}"
  else
    log_warn "No se pudo confirmar /api/health (posible arranque en frio del App Service)."
  fi

  local unauth_users unauth_audit del_audit
  unauth_users="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "${base_url}/api/users" || echo "000")"
  unauth_audit="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "${base_url}/api/audit" || echo "000")"
  del_audit="$(curl -s -X DELETE -o /dev/null -w '%{http_code}' --max-time 10 "${base_url}/api/audit" || echo "000")"
  log_info "Controles PEP/Bitacora en vivo -> GET /api/users: ${unauth_users}, GET /api/audit: ${unauth_audit}, DELETE /api/audit: ${del_audit}"
}

audit_azure_resources() {
  log_info "=== Auditoria de configuracion, IAM y costos en Azure ==="
  az group show --name "$RESOURCE_GROUP" --query "{Name:name, Location:location, State:properties.provisioningState, Tags:tags}" -o json
  az appservice plan show --name "$PLAN_NAME" --resource-group "$RESOURCE_GROUP" --query "{Plan:name, SKU:sku.name, Tier:sku.tier, Linux:reserved}" -o table
  az webapp show --name "$APP_NAME" --resource-group "$RESOURCE_GROUP" --query "{App:name, State:state, HttpsOnly:httpsOnly, ClientAffinity:clientAffinityEnabled, Identity:identity.type, Host:defaultHostName}" -o table
  az webapp config show --name "$APP_NAME" --resource-group "$RESOURCE_GROUP" --query "{Runtime:linuxFxVersion, MinTLS:minTlsVersion, ScmMinTLS:scmMinTlsVersion, FTPS:ftpsState, HTTP2:http20Enabled, RemoteDebug:remoteDebuggingEnabled, AlwaysOn:alwaysOn}" -o table
  log_info "Nombres de App Settings configurados (sin exponer valores):"
  az webapp config appsettings list --name "$APP_NAME" --resource-group "$RESOURCE_GROUP" --query "[].name" -o table
  log_info "Asignaciones IAM sobre ${RESOURCE_GROUP} (verificar principio de minimo privilegio, incluyendo heredados):"
  az role assignment list --resource-group "$RESOURCE_GROUP" --include-inherited --query "[].{Principal:principalName, Tipo:principalType, Rol:roleDefinitionName, Scope:scope}" -o table
}

validate_caf_names
validate_cost_and_region
require_cmd curl

if [[ "$DRY_RUN" != "true" ]]; then
  require_cmd az
  if ! az account show >/dev/null 2>&1; then
    log_err "No hay sesion activa en Azure CLI. Ejecuta 'az login' primero."
    exit 1
  fi
fi

SUB_NAME="dry-run"
SUB_ID="dry-run"
if [[ "$DRY_RUN" != "true" ]]; then
  SUB_NAME="$(az account show --query name -o tsv)"
  SUB_ID="$(az account show --query id -o tsv)"
  log_info "Suscripcion activa: ${SUB_NAME} (${SUB_ID})"

  if az policy assignment list --query "[?contains(name,'regionrestriction')].name" -o tsv 2>/dev/null | grep -q .; then
    log_info "Politica sys.regionrestriction detectada en la suscripcion; usando region permitida '${LOCATION}'."
  fi
fi

if [[ "$AUDIT_ONLY" == "true" ]]; then
  if [[ "$DRY_RUN" == "true" ]]; then
    log_info "[DRY-RUN] Ejecutaria auditoria de Azure e inspeccion HTTP/TLS."
    exit 0
  fi
  audit_azure_resources
  audit_live_http
  exit 0
fi

TAGS=(
  "project=ProyectoFinalCyAS"
  "environment=${ENVIRONMENT}"
  "owner=${OWNER}"
  "cost-center=${COST_CENTER}"
  "managed-by=azure-cli"
  "cost-tier=${SKU}"
)

if [[ "$HARDEN_ONLY" != "true" ]]; then
  # 1. Resource Group
  if [[ "$DRY_RUN" == "true" ]] || ! az group show --name "$RESOURCE_GROUP" >/dev/null 2>&1; then
    log_info "Creando Resource Group '${RESOURCE_GROUP}' en '${LOCATION}' con etiquetas CAF..."
    run_or_dry az group create --name "$RESOURCE_GROUP" --location "$LOCATION" --tags "${TAGS[@]}" --output none
  else
    log_info "Resource Group '${RESOURCE_GROUP}' ya existe; actualizando etiquetas CAF..."
    run_or_dry az group update --name "$RESOURCE_GROUP" --tags "${TAGS[@]}" --output none
  fi

  # 2. App Service Plan (Linux Basic B1 o F1)
  if [[ "$DRY_RUN" == "true" ]] || ! az appservice plan show --name "$PLAN_NAME" --resource-group "$RESOURCE_GROUP" >/dev/null 2>&1; then
    log_info "Creando App Service Plan '${PLAN_NAME}' (SKU ${SKU}, Linux)..."
    run_or_dry az appservice plan create --name "$PLAN_NAME" --resource-group "$RESOURCE_GROUP" --location "$LOCATION" --sku "$SKU" --is-linux --tags "${TAGS[@]}" --output none
  else
    log_info "App Service Plan '${PLAN_NAME}' ya existe; actualizando etiquetas..."
    run_or_dry az resource tag --resource-group "$RESOURCE_GROUP" --name "$PLAN_NAME" --resource-type "Microsoft.Web/serverfarms" --tags "${TAGS[@]}" --output none
  fi

  # 3. Web App (Node 22 LTS)
  if [[ "$DRY_RUN" == "true" ]] || ! az webapp show --name "$APP_NAME" --resource-group "$RESOURCE_GROUP" >/dev/null 2>&1; then
    log_info "Creando Web App '${APP_NAME}' (NODE:22-lts)..."
    run_or_dry az webapp create --name "$APP_NAME" --resource-group "$RESOURCE_GROUP" --plan "$PLAN_NAME" --runtime "NODE:22-lts" --tags "${TAGS[@]}" --output none
  else
    log_info "Web App '${APP_NAME}' ya existe; actualizando etiquetas..."
    run_or_dry az resource tag --resource-group "$RESOURCE_GROUP" --name "$APP_NAME" --resource-type "Microsoft.Web/sites" --tags "${TAGS[@]}" --output none
  fi
fi

# 4. Endurecimiento de seguridad en la nube
log_info "Aplicando endurecimiento de seguridad en '${APP_NAME}' (HTTPS, TLS 1.3, FTPS off, HTTP/2, Managed Identity)..."
run_or_dry az webapp update \
  --name "$APP_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --https-only true \
  --set clientAffinityEnabled=false \
  --output none

run_or_dry az webapp config set \
  --name "$APP_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --linux-fx-version "NODE|22-lts" \
  --min-tls-version "1.3" \
  --ftps-state "Disabled" \
  --http20-enabled true \
  --remote-debugging-enabled false \
  --always-on false \
  --startup-file "node dist/src/server.js" \
  --generic-configurations '{"scmMinTlsVersion":"1.3"}' \
  --output none

run_or_dry az webapp identity assign \
  --name "$APP_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --output none

# 5. Variables de entorno seguras (sin imprimir ni sobreescribir secretos existentes salvo --rotate-secrets)
if [[ "$DRY_RUN" == "true" ]]; then
  log_info "[DRY-RUN] Configuraria SESSION_SIGNING_SECRET, PASSWORD_HASH_SALT, STRICT_SECRETS=true, NODE_ENV=production."
else
  require_cmd openssl
  EXISTING_SETTINGS="$(az webapp config appsettings list --name "$APP_NAME" --resource-group "$RESOURCE_GROUP" --query "[].name" -o tsv)"
  SETTINGS_ARGS=(
    "NODE_ENV=production"
    "STRICT_SECRETS=true"
    "SCM_DO_BUILD_DURING_DEPLOYMENT=false"
  )
  if [[ "$ROTATE_SECRETS" == "true" ]] || ! grep -qx "SESSION_SIGNING_SECRET" <<<"$EXISTING_SETTINGS"; then
    SETTINGS_ARGS+=("SESSION_SIGNING_SECRET=$(openssl rand -hex 32)")
  fi
  if [[ "$ROTATE_SECRETS" == "true" ]] || ! grep -qx "PASSWORD_HASH_SALT" <<<"$EXISTING_SETTINGS"; then
    SETTINGS_ARGS+=("PASSWORD_HASH_SALT=$(openssl rand -hex 16)")
  fi
  az webapp config appsettings set \
    --name "$APP_NAME" \
    --resource-group "$RESOURCE_GROUP" \
    --settings "${SETTINGS_ARGS[@]}" \
    --output none
  log_info "App Settings de seguridad verificados (secretos generados sin impresion)."
fi

# 6. Presupuesto opcional de alerta ($1 USD) para control de costos
if [[ "$CREATE_BUDGET" == "true" ]]; then
  if [[ "$DRY_RUN" == "true" ]]; then
    log_info "[DRY-RUN] Intentaria crear presupuesto mensual de \$${BUDGET_AMOUNT} USD en ${RESOURCE_GROUP}."
  else
    START_DATE="$(date -u +%Y-%m-01)"
    END_DATE="$(date -u -d '+1 year' +%Y-%m-01 2>/dev/null || python3 -c "import datetime; d=datetime.date.today(); print(f'{d.year+1}-{d.month:02d}-01')")"
    az consumption budget create \
      --budget-name "budget-cyas-free-alert" \
      --category cost \
      --amount "$BUDGET_AMOUNT" \
      --time-grain monthly \
      --start-date "$START_DATE" \
      --end-date "$END_DATE" \
      --resource-group "$RESOURCE_GROUP" \
      --output none 2>/dev/null \
      && log_info "Presupuesto de alerta (\$${BUDGET_AMOUNT} USD/mes) configurado." \
      || log_warn "La suscripcion estudiantil no admite az consumption budget create; verificar costos manualmente en Portal."
  fi
fi

# 7. Despliegue directo del paquete zip si se solicita
if [[ "$DEPLOY_LOCAL_ZIP" == "true" ]]; then
  log_info "Construyendo paquete standalone local y desplegando a '${APP_NAME}'..."
  if [[ "$DRY_RUN" == "true" ]]; then
    log_info "[DRY-RUN] Ejecutaria local-deploy.sh --smoke-only y az webapp deploy --type zip."
  else
    require_cmd zip
    "${SCRIPT_DIR}/local-deploy.sh" --mode verify
    TMP_DEPLOY="$(mktemp -d)"
    trap 'rm -rf "$TMP_DEPLOY"' EXIT
    mkdir -p "${TMP_DEPLOY}/pkg/dist/src" "${TMP_DEPLOY}/pkg/public"
    cp -r "${REPO_ROOT}/api/dist/src/." "${TMP_DEPLOY}/pkg/dist/src/"
    rm -f "${TMP_DEPLOY}/pkg/dist/src/index.js" "${TMP_DEPLOY}/pkg/dist/src/index.js.map"
    cp -r "${REPO_ROOT}/app/dist/." "${TMP_DEPLOY}/pkg/public/"
    cat > "${TMP_DEPLOY}/pkg/package.json" <<'JSON'
{
  "name": "cyas-access-control-platform",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "start": "node dist/src/server.js"
  },
  "engines": {
    "node": ">=22.12.0"
  }
}
JSON
    (cd "${TMP_DEPLOY}/pkg" && zip -qr "${TMP_DEPLOY}/deploy.zip" .)
    az webapp deploy \
      --resource-group "$RESOURCE_GROUP" \
      --name "$APP_NAME" \
      --src-path "${TMP_DEPLOY}/deploy.zip" \
      --type zip \
      --output none
    log_info "Paquete desplegado en https://${APP_NAME}.azurewebsites.net"
  fi
fi

# 8. Configuracion de GitHub Actions CI/CD sin guardar credenciales en disco
if [[ "$CONFIGURE_GITHUB" == "true" ]]; then
  require_cmd gh
  log_info "Configurando secreto AZURE_WEBAPP_PUBLISH_PROFILE y variable AZURE_WEBAPP_NAME en ${GITHUB_REPO}..."
  run_or_dry az resource update \
    --resource-group "$RESOURCE_GROUP" \
    --name scm \
    --namespace Microsoft.Web \
    --resource-type basicPublishingCredentialsPolicies \
    --parent "sites/${APP_NAME}" \
    --set properties.allow=true \
    --output none

  if [[ "$DRY_RUN" != "true" ]]; then
    az webapp deployment list-publishing-profiles \
      --name "$APP_NAME" \
      --resource-group "$RESOURCE_GROUP" \
      --xml \
      | gh secret set AZURE_WEBAPP_PUBLISH_PROFILE -R "$GITHUB_REPO"
    gh variable set AZURE_WEBAPP_NAME -R "$GITHUB_REPO" --body "$APP_NAME"
    log_info "Secretos y variables de CI/CD actualizados en GitHub (sin archivos locales)."
  fi
fi

# 9. Auditoria y verificacion final
if [[ "$DRY_RUN" != "true" ]]; then
  audit_azure_resources
  audit_live_http
fi

log_info "Proceso finalizado correctamente."
