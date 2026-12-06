<#
.SYNOPSIS
    Despliegue y verificacion local de ProyectoFinalCyAS en PowerShell.

.DESCRIPTION
    Modos soportados:
      - standalone (default): Verifica, construye el paquete unificado identico al de Azure
        App Service (server.js + public/) y levanta el servidor local.
      - dev: Inicia API dev (:7071) y Vite (:5173) en paralelo.
      - verify: Ejecuta lint, typecheck, build, pruebas Vitest (P01-P15) y npm audit.

.EXAMPLE
    ./scripts/local-deploy.ps1 -Mode verify

.EXAMPLE
    ./scripts/local-deploy.ps1 -Mode standalone -Port 8080 -SmokeOnly
#>
[CmdletBinding()]
param(
    [ValidateSet('standalone', 'dev', 'verify')]
    [string]$Mode = 'standalone',
    [int]$Port = 8080,
    [switch]$CleanInstall,
    [switch]$SmokeOnly
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Resolve-Path (Join-Path $ScriptDir '..')

function Write-LocalInfo([string]$Msg) { Write-Host "[LOCAL] $Msg" -ForegroundColor Cyan }

function New-HexSecret([int]$Bytes) {
    $buf = New-Object byte[] $Bytes
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($buf)
    } finally {
        $rng.Dispose()
    }
    return ([System.BitConverter]::ToString($buf) -replace '-', '').ToLowerInvariant()
}

function Ensure-Deps([string]$SubDir) {
    $target = Join-Path $RepoRoot $SubDir
    $nodeMods = Join-Path $target 'node_modules'
    if ($CleanInstall -or -not (Test-Path $nodeMods)) {
        Write-LocalInfo "Instalando dependencias en $SubDir/..."
        Push-Location $target
        try {
            & npm ci
            if ($LASTEXITCODE -ne 0) { throw "npm ci fallo en $SubDir" }
        } finally {
            Pop-Location
        }
    }
}

function Invoke-NpmStep([string]$SubDir, [string[]]$NpmArgs) {
    Push-Location (Join-Path $RepoRoot $SubDir)
    try {
        & npm @NpmArgs
        if ($LASTEXITCODE -ne 0) { throw "npm $($NpmArgs -join ' ') fallo en $SubDir" }
    } finally {
        Pop-Location
    }
}

function Invoke-Verify {
    Ensure-Deps 'api'
    Ensure-Deps 'app'

    Write-LocalInfo 'Verificando backend (api/): lint, typecheck, build, tests P01-P15 y audit...'
    Invoke-NpmStep 'api' @('run', 'lint')
    Invoke-NpmStep 'api' @('run', 'typecheck')
    Invoke-NpmStep 'api' @('run', 'build')
    Invoke-NpmStep 'api' @('test')
    Invoke-NpmStep 'api' @('audit', '--audit-level=moderate')

    Write-LocalInfo 'Verificando frontend (app/): lint, typecheck, build y audit...'
    Invoke-NpmStep 'app' @('run', 'lint')
    Invoke-NpmStep 'app' @('run', 'typecheck')
    Invoke-NpmStep 'app' @('run', 'build')
    Invoke-NpmStep 'app' @('audit', '--audit-level=moderate')
}

if ($Mode -eq 'verify') {
    Invoke-Verify
    Write-LocalInfo 'Verificacion completa exitosa.'
    exit 0
}

if ($Mode -eq 'dev') {
    Ensure-Deps 'api'
    Ensure-Deps 'app'
    Write-LocalInfo 'Iniciando API (:7071) y Vite (:5173) en ventanas separadas o procesos hijos...'
    $apiProc = Start-Process -FilePath 'npm' -ArgumentList 'run', 'dev' -WorkingDirectory (Join-Path $RepoRoot 'api') -PassThru -NoNewWindow
    $appProc = Start-Process -FilePath 'npm' -ArgumentList 'run', 'dev' -WorkingDirectory (Join-Path $RepoRoot 'app') -PassThru -NoNewWindow
    try {
        Write-LocalInfo 'Presiona Ctrl+C para detener ambos procesos.'
        Wait-Process -Id $apiProc.Id, $appProc.Id
    } finally {
        if (-not $apiProc.HasExited) { Stop-Process -Id $apiProc.Id -Force -ErrorAction SilentlyContinue }
        if (-not $appProc.HasExited) { Stop-Process -Id $appProc.Id -Force -ErrorAction SilentlyContinue }
    }
    exit 0
}

# Modo standalone
Invoke-Verify

$pkgDir = Join-Path $RepoRoot 'deploy-package'
if (Test-Path $pkgDir) { Remove-Item -Recurse -Force $pkgDir }
New-Item -ItemType Directory -Force -Path (Join-Path $pkgDir 'dist/src'), (Join-Path $pkgDir 'public') | Out-Null
Copy-Item -Recurse -Force (Join-Path $RepoRoot 'api/dist/src/*') (Join-Path $pkgDir 'dist/src')
Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $pkgDir 'dist/src/index.js'), (Join-Path $pkgDir 'dist/src/index.js.map')
Copy-Item -Recurse -Force (Join-Path $RepoRoot 'app/dist/*') (Join-Path $pkgDir 'public')

@'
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
'@ | Set-Content -Encoding UTF8 (Join-Path $pkgDir 'package.json')

if (-not $env:SESSION_SIGNING_SECRET) { $env:SESSION_SIGNING_SECRET = New-HexSecret 32 }
if (-not $env:PASSWORD_HASH_SALT) { $env:PASSWORD_HASH_SALT = New-HexSecret 16 }
$env:STRICT_SECRETS = 'true'
$env:NODE_ENV = 'production'
$env:PORT = "$Port"

Write-LocalInfo "Iniciando servidor unificado standalone en http://127.0.0.1:$Port..."
$serverProc = Start-Process -FilePath 'node' -ArgumentList 'dist/src/server.js' -WorkingDirectory $pkgDir -PassThru -NoNewWindow

try {
    $healthy = $false
    for ($i = 0; $i -lt 25; $i++) {
        try {
            $health = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2
            if ($health.ok) {
                $healthy = $true
                break
            }
        } catch {
            Start-Sleep -Milliseconds 300
        }
    }
    if (-not $healthy) { throw 'El servidor local no respondio /api/health a tiempo.' }

    $rootResp = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/" -UseBasicParsing -TimeoutSec 5
    if (-not $rootResp.Headers['Content-Security-Policy']) { throw 'Falta cabecera Content-Security-Policy.' }
    if ($rootResp.Headers['X-Frame-Options'] -ne 'DENY') { throw 'X-Frame-Options distinto de DENY.' }

    Write-LocalInfo 'Smoke test local OK.'

    if ($SmokeOnly) {
        if (-not $serverProc.HasExited) { Stop-Process -Id $serverProc.Id -Force }
        Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $pkgDir
        Write-LocalInfo 'Smoke test finalizado (-SmokeOnly).'
        exit 0
    }

    Write-LocalInfo "Servidor listo en http://localhost:$Port (Ctrl+C para detener)."
    Wait-Process -Id $serverProc.Id
} finally {
    if ($SmokeOnly -and (Test-Path $pkgDir)) {
        Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $pkgDir
    }
    if ($serverProc -and -not $serverProc.HasExited) {
        Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue
    }
}
