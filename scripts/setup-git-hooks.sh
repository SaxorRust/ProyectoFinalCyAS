#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

chmod +x "${REPO_ROOT}/.githooks/pre-commit"
git -C "${REPO_ROOT}" config core.hooksPath .githooks

echo "[OK] Hooks de seguridad activados (core.hooksPath = .githooks)."
echo "     El hook pre-commit bloqueara .env, llaves y secretos antes de cada commit."
