<#
.SYNOPSIS
    Aprovisionamiento, endurecimiento de seguridad y despliegue en Microsoft Azure
    (ProyectoFinalCyAS - BUAP FCC).

.DESCRIPTION
    Aplica buenas practicas de nube (CAF + Well-Architected + Azure for Students):
      - Nomenclatura CAF validada (rg-*, asp-*, app-*)
      - Verificacion de region permitida por sys.regionrestriction (default: eastus)
      - Plan Basico B1 (estabilidad/disponibilidad bajo Azure for Students) o F1 (bloquea SKUs superiores sin -AllowPaidSku)
      - Etiquetas FinOps obligatorias
      - Endurecimiento TLS 1.3 (sitio + SCM), HTTPS-only, FTPS Disabled, HTTP/2,
        Remote Debugging deshabilitado, Managed Identity y secretos CSPRNG sin impresion.

.EXAMPLE
    ./scripts/azure-provision-and-deploy.ps1 -AuditOnly

.EXAMPLE
    ./scripts/azure-provision-and-deploy.ps1 -ResourceGroup rg-cyas-cliente -Location eastus -AppName app-cyas-cliente-01 -DeployLocalZip
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [string]$ResourceGroup = $(if ($env:AZURE_RESOURCE_GROUP) { $env:AZURE_RESOURCE_GROUP } else { 'rg-cyas-buap' }),
    [string]$Location = $(if ($env:AZURE_LOCATION) { $env:AZURE_LOCATION } else { 'eastus' }),
    [string]$PlanName = $(if ($env:AZURE_PLAN_NAME) { $env:AZURE_PLAN_NAME } else { 'asp-cyas-free' }),
    [string]$AppName = $(if ($env:AZURE_WEBAPP_NAME) { $env:AZURE_WEBAPP_NAME } else { 'app-cyas-plataforma-buap26' }),
    [string]$Sku = 'B1',
    [ValidateSet('dev', 'demo', 'prod')]
    [string]$Environment = 'prod',
    [string]$Owner = 'buap-fcc-cyas',
    [string]$CostCenter = 'BUAP-FCC-CYAS',
    [string]$GitHubRepo = 'SaxorRust/ProyectoFinalCyAS',
    [switch]$AllowPaidSku,
    [switch]$DeployLocalZip,
    [switch]$ConfigureGitHub,
    [switch]$HardenOnly,
    [switch]$AuditOnly,
    [switch]$RotateSecrets,
    [switch]$CreateBudget,
    [string]$BudgetAmount = '1'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Resolve-Path (Join-Path $ScriptDir '..')
$AllowedRegions = @('eastus', 'mexicocentral', 'germanywestcentral', 'chilecentral', 'norwayeast')

function Write-Info([string]$Msg) { Write-Host "[INFO] $Msg" -ForegroundColor Cyan }
function Write-WarnMsg([string]$Msg) { Write-Warning $Msg }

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

function Invoke-Az([string[]]$AzArgs) {
    & az @AzArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Error ejecutando: az $($AzArgs -join ' ')"
    }
}

# Validaciones CAF y control de costos
if ($ResourceGroup -notmatch '^rg-[a-z0-9-]{2,80}$') {
    throw "Resource Group '$ResourceGroup' no cumple convencion CAF (^rg-[a-z0-9-]{2,80}$)."
}
if ($PlanName -notmatch '^asp-[a-z0-9-]{2,36}$') {
    throw "App Service Plan '$PlanName' no cumple convencion CAF (^asp-[a-z0-9-]{2,36}$)."
}
if ($AppName -notmatch '^app-[a-z0-9-]{2,56}$') {
    throw "Web App '$AppName' no cumple convencion CAF (^app-[a-z0-9-]{2,56}$)."
}
if ($Sku -ne 'F1' -and $Sku -ne 'B1' -and -not $AllowPaidSku) {
    throw "SKU '$Sku' excede los planes autorizados (F1 o B1 bajo Azure for Students). Use -AllowPaidSku solo si es intencional."
}
if ($AllowedRegions -notcontains $Location) {
    Write-WarnMsg "Region '$Location' no esta en la lista de Azure for Students ($($AllowedRegions -join ', '))."
}

if (-not (Get-Command az -ErrorAction SilentlyContinue)) {
    throw "Azure CLI ('az') no esta instalado o no esta en PATH."
}

$null = & az account show 2>$null
if ($LASTEXITCODE -ne 0) {
    throw "No hay sesion activa en Azure CLI. Ejecute 'az login' primero."
}

$SubName = (& az account show --query name -o tsv)
$SubId = (& az account show --query id -o tsv)
Write-Info "Suscripcion activa: $SubName ($SubId)"

function Test-LiveHttpSecurity {
    $baseUrl = "https://$AppName.azurewebsites.net"
    $scmUrl = "https://$AppName.scm.azurewebsites.net"

    Write-Info "Auditando HTTP -> HTTPS, TLS 1.3 y cabeceras en $baseUrl..."
    $httpStatus = $null
    if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
        $httpStatus = (& curl.exe -s --max-time 8 -o NUL -w '%{http_code}' "http://$AppName.azurewebsites.net/")
    } else {
        try {
            $req = [System.Net.HttpWebRequest]::Create("http://$AppName.azurewebsites.net/")
            $req.AllowAutoRedirect = $false
            $req.Timeout = 8000
            $res = $req.GetResponse()
            $httpStatus = [int]$res.StatusCode
            $res.Close()
        } catch [System.Net.WebException] {
            if ($_.Exception.Response) {
                $httpStatus = [int]$_.Exception.Response.StatusCode
            }
        }
    }
    if ($httpStatus -eq '301' -or $httpStatus -eq '308' -or $httpStatus -eq 301 -or $httpStatus -eq 308) {
        Write-Info "Redireccion HTTP -> HTTPS OK (HTTP $httpStatus)."
    } else {
        Write-WarnMsg "Codigo HTTP en redireccion: $httpStatus"
    }

    if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
        & curl.exe -sI --max-time 8 --tls-max 1.2 "$baseUrl/api/health" *> $null
        if ($LASTEXITCODE -eq 0) { Write-WarnMsg "ALERTA: App acepto TLS <= 1.2." }
        else { Write-Info "TLS <= 1.2 rechazado correctamente en app principal." }

        & curl.exe -sI --max-time 8 --tls-max 1.2 "$scmUrl/" *> $null
        if ($LASTEXITCODE -eq 0) { Write-WarnMsg "ALERTA: SCM acepto TLS <= 1.2." }
        else { Write-Info "TLS <= 1.2 rechazado correctamente en SCM." }
    }

    try {
        $health = Invoke-RestMethod -Uri "$baseUrl/api/health" -TimeoutSec 15
        Write-Info "Health OK: $($health | ConvertTo-Json -Compress)"
    } catch {
        Write-WarnMsg "No se pudo consultar /api/health (posible arranque en frio del App Service)."
    }
}

function Show-AzureAudit {
    Write-Info "=== Auditoria de recursos, IAM y configuracion en Azure ==="
    Invoke-Az @('group', 'show', '--name', $ResourceGroup, '--query', '{Name:name,Location:location,State:properties.provisioningState,Tags:tags}', '-o', 'json')
    Invoke-Az @('appservice', 'plan', 'show', '--name', $PlanName, '--resource-group', $ResourceGroup, '--query', '{Plan:name,SKU:sku.name,Tier:sku.tier,Linux:reserved}', '-o', 'table')
    Invoke-Az @('webapp', 'show', '--name', $AppName, '--resource-group', $ResourceGroup, '--query', '{App:name,State:state,HttpsOnly:httpsOnly,ClientAffinity:clientAffinityEnabled,Identity:identity.type,Host:defaultHostName}', '-o', 'table')
    Invoke-Az @('webapp', 'config', 'show', '--name', $AppName, '--resource-group', $ResourceGroup, '--query', '{Runtime:linuxFxVersion,MinTLS:minTlsVersion,ScmMinTLS:scmMinTlsVersion,FTPS:ftpsState,HTTP2:http20Enabled,RemoteDebug:remoteDebuggingEnabled,AlwaysOn:alwaysOn}', '-o', 'table')
    Write-Info "Nombres de App Settings configurados (sin exponer valores):"
    Invoke-Az @('webapp', 'config', 'appsettings', 'list', '--name', $AppName, '--resource-group', $ResourceGroup, '--query', '[].name', '-o', 'table')
    Write-Info "Asignaciones IAM sobre $ResourceGroup (principio de minimo privilegio, incluyendo heredados):"
    Invoke-Az @('role', 'assignment', 'list', '--resource-group', $ResourceGroup, '--include-inherited', '--query', '[].{Principal:principalName,Tipo:principalType,Rol:roleDefinitionName,Scope:scope}', '-o', 'table')
}

if ($AuditOnly) {
    Show-AzureAudit
    Test-LiveHttpSecurity
    exit 0
}

$Tags = @(
    "project=ProyectoFinalCyAS",
    "environment=$Environment",
    "owner=$Owner",
    "cost-center=$CostCenter",
    'managed-by=azure-cli-ps',
    "cost-tier=$Sku"
)

if (-not $HardenOnly) {
    $null = & az group show --name $ResourceGroup 2>$null
    if ($LASTEXITCODE -ne 0) {
        if ($PSCmdlet.ShouldProcess($ResourceGroup, "Crear Resource Group en $Location")) {
            Invoke-Az (@('group', 'create', '--name', $ResourceGroup, '--location', $Location, '--tags') + $Tags + @('--output', 'none'))
        }
    } else {
        if ($PSCmdlet.ShouldProcess($ResourceGroup, 'Actualizar etiquetas CAF')) {
            Invoke-Az (@('group', 'update', '--name', $ResourceGroup, '--tags') + $Tags + @('--output', 'none'))
        }
    }

    $null = & az appservice plan show --name $PlanName --resource-group $ResourceGroup 2>$null
    if ($LASTEXITCODE -ne 0) {
        if ($PSCmdlet.ShouldProcess($PlanName, "Crear App Service Plan SKU $Sku Linux")) {
            Invoke-Az (@('appservice', 'plan', 'create', '--name', $PlanName, '--resource-group', $ResourceGroup, '--location', $Location, '--sku', $Sku, '--is-linux', '--tags') + $Tags + @('--output', 'none'))
        }
    }

    $null = & az webapp show --name $AppName --resource-group $ResourceGroup 2>$null
    if ($LASTEXITCODE -ne 0) {
        if ($PSCmdlet.ShouldProcess($AppName, 'Crear Web App NODE:22-lts')) {
            Invoke-Az (@('webapp', 'create', '--name', $AppName, '--resource-group', $ResourceGroup, '--plan', $PlanName, '--runtime', 'NODE:22-lts', '--tags') + $Tags + @('--output', 'none'))
        }
    }
}

if ($PSCmdlet.ShouldProcess($AppName, 'Aplicar endurecimiento TLS 1.3, HTTPS-only, FTPS off y Managed Identity')) {
    Write-Info "Aplicando endurecimiento de seguridad en '$AppName'..."
    Invoke-Az @('webapp', 'update', '--name', $AppName, '--resource-group', $ResourceGroup, '--https-only', 'true', '--set', 'clientAffinityEnabled=false', '--output', 'none')
    $cfgPath = Join-Path ([System.IO.Path]::GetTempPath()) ("cyas-webapp-cfg-" + [guid]::NewGuid().ToString('N') + '.json')
    try {
        '{"linuxFxVersion":"NODE|22-lts","scmMinTlsVersion":"1.3"}' | Set-Content -Encoding Ascii -NoNewline -Path $cfgPath
        Invoke-Az @('webapp', 'config', 'set', '--name', $AppName, '--resource-group', $ResourceGroup, '--min-tls-version', '1.3', '--ftps-state', 'Disabled', '--http20-enabled', 'true', '--remote-debugging-enabled', 'false', '--always-on', 'false', '--startup-file', 'node dist/src/server.js', '--generic-configurations', "@$cfgPath", '--output', 'none')
    } finally {
        Remove-Item -Force -ErrorAction SilentlyContinue $cfgPath
    }
    Invoke-Az @('webapp', 'identity', 'assign', '--name', $AppName, '--resource-group', $ResourceGroup, '--output', 'none')

    $existingNames = (& az webapp config appsettings list --name $AppName --resource-group $ResourceGroup --query '[].name' -o tsv) -split "`r?`n"
    $settings = @('NODE_ENV=production', 'STRICT_SECRETS=true', 'SCM_DO_BUILD_DURING_DEPLOYMENT=false')
    if ($RotateSecrets -or ($existingNames -notcontains 'SESSION_SIGNING_SECRET')) {
        $settings += "SESSION_SIGNING_SECRET=$(New-HexSecret 32)"
    }
    if ($RotateSecrets -or ($existingNames -notcontains 'PASSWORD_HASH_SALT')) {
        $settings += "PASSWORD_HASH_SALT=$(New-HexSecret 16)"
    }
    Invoke-Az (@('webapp', 'config', 'appsettings', 'set', '--name', $AppName, '--resource-group', $ResourceGroup, '--settings') + $settings + @('--output', 'none'))
}

if ($CreateBudget -and $PSCmdlet.ShouldProcess($ResourceGroup, "Crear presupuesto alerta $BudgetAmount USD")) {
    $startDate = (Get-Date).ToUniversalTime().ToString('yyyy-MM-01')
    $endDate = (Get-Date).ToUniversalTime().AddYears(1).ToString('yyyy-MM-01')
    & az consumption budget create --budget-name 'budget-cyas-free-alert' --category cost --amount $BudgetAmount --time-grain monthly --start-date $startDate --end-date $endDate --resource-group $ResourceGroup --output none 2>$null
    if ($LASTEXITCODE -eq 0) {
        Write-Info "Presupuesto de alerta (`$$BudgetAmount USD/mes) configurado."
    } else {
        Write-WarnMsg 'La suscripcion estudiantil no admite az consumption budget create; verificar costos manualmente en Portal.'
    }
}

if ($DeployLocalZip -and $PSCmdlet.ShouldProcess($AppName, 'Compilar y desplegar paquete standalone zip')) {
    & (Join-Path $ScriptDir 'local-deploy.ps1') -Mode verify
    $tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("cyas-deploy-" + [guid]::NewGuid().ToString('N'))
    $pkgDir = Join-Path $tmpDir 'pkg'
    $zipPath = Join-Path $tmpDir 'deploy.zip'
    try {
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
        Compress-Archive -Path (Join-Path $pkgDir '*') -DestinationPath $zipPath -Force
        Invoke-Az @('webapp', 'deploy', '--resource-group', $ResourceGroup, '--name', $AppName, '--src-path', $zipPath, '--type', 'zip', '--output', 'none')
        Write-Info "Paquete desplegado en https://$AppName.azurewebsites.net"
    } finally {
        Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $tmpDir
    }
}

if ($ConfigureGitHub -and $PSCmdlet.ShouldProcess($GitHubRepo, 'Configurar AZURE_WEBAPP_PUBLISH_PROFILE y AZURE_WEBAPP_NAME')) {
    if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
        throw "GitHub CLI ('gh') no encontrado en PATH."
    }
    Invoke-Az @('resource', 'update', '--resource-group', $ResourceGroup, '--name', 'scm', '--namespace', 'Microsoft.Web', '--resource-type', 'basicPublishingCredentialsPolicies', '--parent', "sites/$AppName", '--set', 'properties.allow=true', '--output', 'none')
    $xmlProfile = (& az webapp deployment list-publishing-profiles --name $AppName --resource-group $ResourceGroup --xml)
    $xmlProfile | & gh secret set AZURE_WEBAPP_PUBLISH_PROFILE -R $GitHubRepo
    & gh variable set AZURE_WEBAPP_NAME -R $GitHubRepo --body $AppName
    Write-Info 'Secretos y variables de CI/CD configurados en GitHub sin escribir archivos locales.'
}

Show-AzureAudit
Test-LiveHttpSecurity
Write-Info 'Proceso finalizado correctamente.'
