#!/usr/bin/env bash
# ==============================================================================
# Despliegue y verificacion local — ProyectoFinalCyAS
# ==============================================================================
# Modos:
#   standalone (default) : Verifica, compila paquete unificado (server.ts + app/dist)
#                          y levanta el servidor de produccion local en PORT (8080)
#   dev                  : Levanta API dev (7071) + Vite HMR (5173) en paralelo
#   verify               : Ejecuta lint, typecheck, build, Vitest (P01-P15) y npm audit
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

MODE="standalone"
PORT="${PORT:-8080}"
CLEAN_INSTALL=false
SMOKE_ONLY=false

usage() {
  cat <<'EOF'
Uso: ./scripts/local-deploy.sh [opciones]

Opciones:
  --mode <standalone|dev|verify>  Modo de ejecucion (default: standalone)
  --port <puerto>                 Puerto para modo standalone (default: 8080)
  --clean-install                 Fuerza npm ci en api/ y app/
  --smoke-only                    En standalone, valida /api/health y cabeceras y cierra
  -h, --help                      Muestra esta ayuda
EOF
}

log_info() { printf '[LOCAL] %s\n' "$1"; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode) MODE="$2"; shift 2 ;;
    --port) PORT="$2"; shift 2 ;;
    --clean-install) CLEAN_INSTALL=true; shift ;;
    --smoke-only) SMOKE_ONLY=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *) printf '[ERROR] Opcion desconocida: %s\n' "$1" >&2; usage; exit 1 ;;
  esac
done

if [[ ! "$MODE" =~ ^(standalone|dev|verify)$ ]]; then
  printf '[ERROR] Modo invalido: %s\n' "$MODE" >&2
  exit 1
fi

ensure_deps() {
  local dir="$1"
  if [[ "$CLEAN_INSTALL" == "true" || ! -d "${REPO_ROOT}/${dir}/node_modules" ]]; then
    log_info "Instalando dependencias en ${dir}/..."
    (cd "${REPO_ROOT}/${dir}" && npm ci)
  fi
}

run_verify() {
  ensure_deps "api"
  ensure_deps "app"

  log_info "Verificando backend (api/): lint, typecheck, build, tests P01-P15 y audit..."
  (
    cd "${REPO_ROOT}/api"
    npm run lint
    npm run typecheck
    npm run build
    npm test
    npm audit --audit-level=moderate
  )

  log_info "Verificando frontend (app/): lint, typecheck, build y audit..."
  (
    cd "${REPO_ROOT}/app"
    npm run lint
    npm run typecheck
    npm run build
    npm audit --audit-level=moderate
  )
}

if [[ "$MODE" == "verify" ]]; then
  run_verify
  log_info "Verificacion completa exitosa."
  exit 0
fi

if [[ "$MODE" == "dev" ]]; then
  ensure_deps "api"
  ensure_deps "app"
  log_info "Iniciando modo desarrollo (API :7071 + Vite :5173). Ctrl+C para detener."
  (cd "${REPO_ROOT}/api" && npm run dev) &
  API_PID=$!
  (cd "${REPO_ROOT}/app" && npm run dev) &
  APP_PID=$!
  trap 'kill "$API_PID" "$APP_PID" 2>/dev/null || true' EXIT INT TERM
  wait "$API_PID" "$APP_PID"
  exit 0
fi

# Modo standalone (replica exacta del despliegue en Azure App Service Linux B1/F1)
run_verify

PKG_DIR="${REPO_ROOT}/deploy-package"
rm -rf "$PKG_DIR"
mkdir -p "${PKG_DIR}/dist/src" "${PKG_DIR}/public"
cp -r "${REPO_ROOT}/api/dist/src/." "${PKG_DIR}/dist/src/"
rm -f "${PKG_DIR}/dist/src/index.js" "${PKG_DIR}/dist/src/index.js.map"
cp -r "${REPO_ROOT}/app/dist/." "${PKG_DIR}/public/"

cat > "${PKG_DIR}/package.json" <<'JSON'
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

export SESSION_SIGNING_SECRET="${SESSION_SIGNING_SECRET:-$(openssl rand -hex 32)}"
export PASSWORD_HASH_SALT="${PASSWORD_HASH_SALT:-$(openssl rand -hex 16)}"
export STRICT_SECRETS="true"
export NODE_ENV="production"
export PORT

log_info "Iniciando servidor unificado standalone en http://127.0.0.1:${PORT}..."
node "${PKG_DIR}/dist/src/server.js" &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT INT TERM

for _ in $(seq 1 25); do
  if curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.3
done

HEADERS="$(curl -fsSI "http://127.0.0.1:${PORT}/")"
echo "$HEADERS" | grep -qi "Content-Security-Policy"
echo "$HEADERS" | grep -qi "X-Frame-Options: DENY"
HEALTH="$(curl -fsS "http://127.0.0.1:${PORT}/api/health")"
log_info "Smoke test local OK: ${HEALTH}"

if [[ "$SMOKE_ONLY" == "true" ]]; then
  kill "$SERVER_PID"
  wait "$SERVER_PID" 2>/dev/null || true
  trap - EXIT
  rm -rf "$PKG_DIR"
  log_info "Smoke test finalizado (--smoke-only)."
  exit 0
fi

log_info "Servidor listo en http://localhost:${PORT} (Ctrl+C para detener)."
wait "$SERVER_PID"
