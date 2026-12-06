# Guía Operativa de Microsoft Azure: Estado Desplegado, Configuración, IAM, Evidencias y Limpieza

**Referencia:** Partes 11, 12 y 13 de [`Proyecto Final CAS.pdf`](../Proyecto%20Final%20CAS.pdf)  
**Suscripción:** *Azure for Students* (`$0/mes`, sin método de pago ni planes de pago)

---

## 1. Estado actual ya desplegado y verificado en Azure (NO duplicar)

Los tres pasos operativos de infraestructura en Azure (**Resource Group**, **despliegue de recursos** y **configuración técnica/endurecimiento**) **ya se encuentran ejecutados y verificados en producción**:

| Recurso / Parámetro | Valor configurado en Azure | Estado |
| :--- | :--- | :---: |
| **Resource Group** | `rg-cyas-buap` (`eastus`) | ✅ Activo |
| **App Service Plan** | `asp-cyas-free` (Linux, SKU **Free `F1`**, `$0.00/mes`) | ✅ Activo |
| **Web App** | `app-cyas-plataforma-buap26` (`NODE:22-lts`) | ✅ En vivo |
| **URL pública** | [https://app-cyas-plataforma-buap26.azurewebsites.net](https://app-cyas-plataforma-buap26.azurewebsites.net) | ✅ Respondiendo `200 OK` |
| **Endpoint de salud** | [https://app-cyas-plataforma-buap26.azurewebsites.net/api/health](https://app-cyas-plataforma-buap26.azurewebsites.net/api/health) | ✅ `{"ok":true,...}` |
| **Endurecimiento TLS/HTTPS** | `httpsOnly=true`, `minTlsVersion=1.3`, `scmMinTlsVersion=1.3`, `ftpsState=Disabled` | ✅ Verificado en vivo |
| **Cabeceras de seguridad** | `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` | ✅ Verificado en vivo |
| **Variables de entorno (App Settings)** | `SESSION_SIGNING_SECRET`, `PASSWORD_HASH_SALT`, `STRICT_SECRETS=true`, `SCM_DO_BUILD_DURING_DEPLOYMENT=false` | ✅ Configuradas en Azure |
| **CI/CD en GitHub Actions** | [`.github/workflows/azure-app-service.yml`](../.github/workflows/azure-app-service.yml) + secreto `AZURE_WEBAPP_PUBLISH_PROFILE` + variable `AZURE_WEBAPP_NAME` | ✅ Último run `#47599092660` en verde |

> **Automatización reproducible:** Todo el aprovisionamiento, etiquetado CAF, endurecimiento (`TLS 1.3`, `Managed Identity`, `FTPS Disabled`, secretos CSPRNG) y auditoría en vivo está automatizado en [`scripts/azure-provision-and-deploy.sh`](../scripts/azure-provision-and-deploy.sh) y [`scripts/azure-provision-and-deploy.ps1`](../scripts/azure-provision-and-deploy.ps1), siguiendo [`docs/BUENAS_PRACTICAS_NUBE_AZURE.md`](./BUENAS_PRACTICAS_NUBE_AZURE.md).

> **Por qué no se usó Azure Static Web Apps:** En *Azure for Students*, la política del sistema `sys.regionrestriction` (`b86dabb9-b578-4d7b-b842-3b45e95769a1`, `assignmentType: System`, `effect: deny`) limita los despliegues a `{eastus, mexicocentral, germanywestcentral, chilecentral, norwayeast}`, mientras `Microsoft.Web/staticSites` solo admite `{Central US, East US 2, West US 2, West Europe, East Asia}` (intersección vacía $\rightarrow$ `RequestDisallowedByPolicy`). El cambio a **Azure App Service Linux Free `F1`** mantiene el proyecto 100% gratuito con ejecución real en servidor.

---

## 2. Comandos de verificación y auditoría (solo lectura, sin exponer secretos)

El equipo puede ejecutar estos comandos desde una terminal local con `az login` para verificar la configuración actual y capturar evidencias para el reporte técnico:

```bash
RG="rg-cyas-buap"
APP="app-cyas-plataforma-buap26"

# 1. Verificar Resource Group y recursos existentes
az group show --name "$RG" --query "{name:name, location:location, state:properties.provisioningState}" -o table
az resource list --resource-group "$RG" --query "[].{Nombre:name, Tipo:type, Ubicacion:location}" -o table

# 2. Verificar plan Free F1 ($0) y runtime Node 22 LTS
az appservice plan show --name asp-cyas-free --resource-group "$RG" --query "{plan:name, sku:sku.name, tier:sku.tier, reserved:reserved}" -o table
az webapp show --name "$APP" --resource-group "$RG" --query "{name:name, state:state, httpsOnly:httpsOnly, host:defaultHostName}" -o table
az webapp config show --name "$APP" --resource-group "$RG" --query "{runtime:linuxFxVersion, minTls:minTlsVersion, scmMinTls:scmMinTlsVersion, ftps:ftpsState, startup:appCommandLine}" -o table

# 3. Verificar SOLO LOS NOMBRES de las variables de entorno (NUNCA imprimir valores secretos)
az webapp config appsettings list --name "$APP" --resource-group "$RG" --query "[].name" -o table

# 4. Evidencia empírica de la política sys.regionrestriction en Azure for Students
az policy assignment list --query "[?contains(name,'regionrestriction') || contains(displayName,'region')].{Nombre:name, PolicyId:policyDefinitionId, Parametros:parameters}" -o json
az provider show --namespace Microsoft.Web --query "resourceTypes[?resourceType=='staticSites'].locations[]" -o tsv
```

### Verificación pública desde cualquier terminal (sin credenciales de Azure)

```bash
# Redirección HTTP -> HTTPS (301) y rechazo de TLS 1.2 (minTlsVersion=1.3)
curl -sI http://app-cyas-plataforma-buap26.azurewebsites.net/ | grep -iE '^(HTTP/|Location:)'
curl -sI --tls-max 1.2 https://app-cyas-plataforma-buap26.azurewebsites.net/api/health || echo "TLS 1.2 rechazado correctamente"

# Salud de la API y cabeceras HTTP de seguridad
curl -fsS -D - https://app-cyas-plataforma-buap26.azurewebsites.net/api/health
```

---

## 3. Parte 12 — Administración de permisos (Azure IAM) y Costos `$0`

### 3.1 Consultar asignaciones IAM bajo principio de mínimo privilegio

```bash
SUB_ID=$(az account show --query id -o tsv)

# Listar asignaciones de roles en la suscripción y en el grupo de recursos del proyecto
az role assignment list --scope "/subscriptions/$SUB_ID" \
  --query "[].{Principal:principalName, Tipo:principalType, Rol:roleDefinitionName, Scope:scope}" -o table

az role assignment list --resource-group "$RG" \
  --query "[].{Principal:principalName, Tipo:principalType, Rol:roleDefinitionName}" -o table
```

**Reglas de gobernanza (Precaución de Parte 12):**
- Aplicar mínimo privilegio: si participan otros integrantes, asignar únicamente el rol necesario sobre `rg-cyas-buap` (por ejemplo, `Website Contributor` o `Reader`), evitando otorgar `Owner` o `Contributor` a nivel de suscripción por comodidad.
- Completar esta tabla en la entrega final con el resultado real de `az role assignment list` o del Portal de Azure (*Resource Group `rg-cyas-buap` → Access control (IAM) → Role assignments*):

| Integrante / Principal | Alcance (*Scope*) | Rol Azure RBAC asignado | Justificación de mínimo privilegio |
| :--- | :--- | :--- | :--- |
| Cuenta administradora de la suscripción | Suscripción / `rg-cyas-buap` | *(verificar en IAM)* | Administración del ciclo de vida del grupo de recursos del proyecto |
| Resto de integrantes (si aplica acceso al portal) | `rg-cyas-buap` | `Reader` / `Website Contributor` | Consulta o despliegue sin capacidad de alterar políticas o IAM |

### 3.2 Por qué Azure RBAC NO sustituye a los permisos internos de la aplicación

- **Plano de control (*Azure RBAC*):** Regula quién puede crear, reiniciar, configurar o borrar el recurso `app-cyas-plataforma-buap26` en Azure Resource Manager.
- **Plano de aplicación / datos (*PEP + PDP interno*):** Regula qué pueden hacer las identidades universitarias (`ADMINISTRADOR`, `PROFESOR`, `TECNICO`, `ESTUDIANTE`, `AUDITOR`) dentro del laboratorio (`RES-SRV-ACAD`, `IOT-LOCK-01`, `VLAN 10–50`, `/api/audit`).
- Un usuario con rol `Reader` en Azure no tiene automáticamente permisos administrativos dentro de la aplicación, y un `ESTUDIANTE` autenticado en la app jamás debe tener acceso a la infraestructura de Azure.

### 3.3 Verificación de costos (`$0.00`)

1. En **Azure Portal**, abrir **Cost Management + Billing** → **Cost analysis** (filtrando por la suscripción *Azure for Students* o por el grupo de recursos `rg-cyas-buap`).
2. Confirmar que el plan de `asp-cyas-free` es **Free (`F1`)**, que no existen bases de datos ni recursos adicionales facturables activos, y que el costo acumulado del grupo de recursos es **`$0.00`**.
3. Tomar captura de pantalla del desglose de costos para la Evidencia 18.

---

## 4. Mapa de capturas pendientes para completar `main.tex`

Guardar las capturas sanitizadas (ocultando correos personales completos o IDs sensibles de suscripción si corresponde) dentro de la carpeta [`figuras/`](../figuras/) y reemplazar los 4 bloques `\evidenciaPendiente` de [`main.tex`](../main.tex):

| Archivo sugerido en `figuras/` | Qué debe mostrar la captura | Sección / línea en `main.tex` |
| :--- | :--- | :--- |
| `figuras/identidades_usuarios.png` | `UsersPage`: directorio de usuarios, edición/asignación de rol, tabla de permisos y bloqueo `P14` (`403`) | §4.1 (`\evidenciaPendiente`, línea 433) |
| `figuras/motor_pdp_decisiones.png` | `RequestsPage`: decisión `PERMITIDO` (`P01`/`P03`) y `DENEGADO` (`P12`/`P13`/`P15`) con traza por capas | §4.2 (`\evidenciaPendiente`, línea 440) |
| `figuras/recursos_iot_red.png` | `ResourcesPage`, `IotPage` (pruebas IoT) y `NetworkPage` (reglas ACL + `P08`/`P10`) | §4.4–§4.5 (evidencias 6, 10 y 12 de Sec. 10) |
| `figuras/auditoria_inmutable.png` | `AuditPage`: tabla filtrada, botones JSON/CSV y alerta `403 AUDIT-IMMUTABLE` tras pulsar `P06` | §4.6 (`\evidenciaPendiente`, línea 531) |
| `figuras/azure_region_policy.png` | Salida CLI de `sys.regionrestriction` vs. ubicaciones de `staticSites` | §6 (`\evidenciaPendiente`, línea 585) |
| `figuras/azure_app_service_live.png` | Recurso `app-cyas-plataforma-buap26` (`F1`) en Portal + navegador externo cargando la URL pública | §6 (`\evidenciaPendiente`, línea 585) |
| `figuras/azure_iam_costos.png` | Panel **Access control (IAM)** de `rg-cyas-buap` y **Cost Management (`$0.00`)** | §6 (`\evidenciaPendiente`, línea 585) |
| `figuras/azure_limpieza_final.png` | Confirmación de limpieza de recursos temporales tras la presentación final | §6 (`\evidenciaPendiente`, línea 585) |

---

## 5. Parte 13 — Evaluación y limpieza segura del entorno

> **¡ATENCIÓN!** **NO ejecutar la eliminación antes de la presentación y evaluación final con el profesor.** Conservar previamente todas las capturas de pantalla, exportaciones JSON/CSV y el código en GitHub. **Jamás cancelar ni eliminar la suscripción completa de *Azure for Students*.**

Una vez concluida y calificada la demostración final:

```bash
# 1. Confirmar qué recursos permanecen activos antes de limpiar
az resource list --resource-group rg-cyas-buap -o table

# 2. Eliminar únicamente el grupo de recursos del proyecto (solo cuando el profesor lo indique)
az group delete --name rg-cyas-buap --yes --no-wait

# 3. Verificar que no queden recursos activos asociados al proyecto
az group exists --name rg-cyas-buap
```

4. Tomar captura final del portal confirmando ausencia de recursos activos y consumo `$0.00` para incorporarla como última evidencia del reporte PDF.
