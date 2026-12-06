<#
.SYNOPSIS
    Activa los hooks locales de Git (.githooks) para proteger contra filtracion de secretos.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Resolve-Path (Join-Path $ScriptDir '..')

& git -C $RepoRoot config core.hooksPath .githooks
if ($LASTEXITCODE -ne 0) {
    throw 'No se pudo configurar core.hooksPath en Git.'
}

Write-Host '[OK] Hooks de seguridad activados (core.hooksPath = .githooks).' -ForegroundColor Green
Write-Host '     El hook pre-commit bloqueara .env, llaves y secretos antes de cada commit.'
