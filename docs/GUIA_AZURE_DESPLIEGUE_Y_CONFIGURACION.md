# Guía Operativa de Microsoft Azure: Estado Desplegado, Configuración, IAM, Evidencias y Limpieza

**Referencia:** Partes 11, 12 y 13 de [`Proyecto Final CAS.pdf`](../Proyecto%20Final%20CAS.pdf)  
**Suscripción:** *Azure for Students* (sin cambiar a pago por uso ni agregar método de pago)

---

## 1. Estado actual ya desplegado y verificado en Azure (NO duplicar)

Los tres pasos operativos de infraestructura en Azure (**Resource Group**, **despliegue de recursos** y **configuración técnica/endurecimiento**) **ya se encuentran ejecutados y verificados en producción**:

| Recurso / Parámetro | Valor configurado en Azure | Estado |
| :--- | :--- | :---: |
| **Resource Group** | `rg-cyas-buap` (`eastus`) | ✅ Activo |
| **App Service Plan** | `asp-cyas-free` (Linux, SKU **Básico `B1`**, dentro del beneficio *Azure for Students* para mayor estabilidad y disponibilidad) | ✅ Activo |
| **Web App** | `app-cyas-plataforma-buap26` (`NODE:22-lts`) | ✅ En vivo |
| **URL pública** | [https://app-cyas-plataforma-buap26.azurewebsites.net](https://app-cyas-plataforma-buap26.azurewebsites.net) | ✅ Respondiendo `200 OK` |
| **Endpoint de salud** | [https://app-cyas-plataforma-buap26.azurewebsites.net/api/health](https://app-cyas-plataforma-buap26.azurewebsites.net/api/health) | ✅ `{"ok":true,...}` |
| **Endurecimiento TLS/HTTPS** | `httpsOnly=true`, `minTlsVersion=1.3`, `scmMinTlsVersion=1.3`, `ftpsState=Disabled` | ✅ Verificado en vivo |
| **Cabeceras de seguridad** | `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` | ✅ Verificado en vivo |
| **Variables de entorno (App Settings)** | `SESSION_SIGNING_SECRET`, `PASSWORD_HASH_SALT`, `STRICT_SECRETS=true`, `SCM_DO_BUILD_DURING_DEPLOYMENT=false` | ✅ Configuradas en Azure |
| **CI/CD en GitHub Actions** | [`.github/workflows/azure-app-service.yml`](../.github/workflows/azure-app-service.yml) + secreto `AZURE_WEBAPP_PUBLISH_PROFILE` + variable `AZURE_WEBAPP_NAME` | ✅ Despliegue automático desde `main` |

> **Automatización reproducible:** Todo el aprovisionamiento, etiquetado CAF, endurecimiento (`TLS 1.3`, `Managed Identity`, `FTPS Disabled`, secretos CSPRNG) y auditoría en vivo está automatizado en [`scripts/azure-provision-and-deploy.sh`](../scripts/azure-provision-and-deploy.sh) y [`scripts/azure-provision-and-deploy.ps1`](../scripts/azure-provision-and-deploy.ps1), siguiendo [`docs/BUENAS_PRACTICAS_NUBE_AZURE.md`](./BUENAS_PRACTICAS_NUBE_AZURE.md).

> **Por qué no se usó Azure Static Web Apps y por qué se opera en Básico `B1`:** En *Azure for Students*, la política del sistema `sys.regionrestriction` (`b86dabb9-b578-4d7b-b842-3b45e95769a1`, `assignmentType: System`, `effect: deny`) limita los despliegues a `{eastus, mexicocentral, germanywestcentral, chilecentral, norwayeast}`, mientras `Microsoft.Web/staticSites` solo admite `{Central US, East US 2, West US 2, West Europe, East Asia}` (intersección vacía $\rightarrow$ `RequestDisallowedByPolicy`). El cambio a **Azure App Service Linux** en `eastus` resolvió la restricción regional con ejecución real en servidor; aunque inicialmente se evaluó `F1`, el plan `asp-cyas-free` se opera en **Básico `B1`** (cubierto por *Azure for Students*, sin pago por uso) para eliminar el límite de 60 min/día de CPU, habilitar *Always On* y asegurar estabilidad y disponibilidad durante pruebas y evaluación.

---

## 2. Comandos de verificación y auditoría (solo lectura, sin exponer secretos)

El equipo puede ejecutar estos comandos desde una terminal local con `az login` para verificar la configuración actual y capturar evidencias para el reporte técnico:

```bash
RG="rg-cyas-buap"
APP="app-cyas-plataforma-buap26"

# 1. Verificar Resource Group y recursos existentes
az group show --name "$RG" --query "{name:name, location:location, state:properties.provisioningState}" -o table
az resource list --resource-group "$RG" --query "[].{Nombre:name, Tipo:type, Ubicacion:location}" -o table

# 2. Verificar plan Basic B1 (Azure for Students) y runtime Node 22 LTS
az appservice plan show --name asp-cyas-free --resource-group "$RG" --query "{plan:name, sku:sku.name, tier:sku.tier, reserved:reserved}" -o table
az webapp show --name "$APP" --resource-group "$RG" --query "{name:name, state:state, httpsOnly:httpsOnly, host:defaultHostName}" -o table
az webapp config show --name "$APP" --resource-group "$RG" --query "{runtime:linuxFxVersion, minTls:minTlsVersion, scmMinTls:scmMinTlsVersion, ftps:ftpsState, alwaysOn:alwaysOn, startup:appCommandLine}" -o table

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

## 3. Parte 12 — Administración de permisos (Azure IAM) y Costos

### 3.1 Consultar asignaciones IAM bajo principio de mínimo privilegio

```bash
SUB_ID=$(az account show --query id -o tsv)

# Listar asignaciones de roles en la suscripción y en el grupo de recursos del proyecto
az role assignment list --scope "/subscriptions/$SUB_ID" \
  --query "[].{Principal:principalName, Tipo:principalType, Rol:roleDefinitionName, Scope:scope}" -o table

az role assignment list --resource-group "$RG" --include-inherited \
  --query "[].{Principal:principalName, Tipo:principalType, Rol:roleDefinitionName, Scope:scope}" -o table
```

**Reglas de gobernanza (Precaución de Parte 12):**
- Aplicar mínimo privilegio: si participan otros integrantes, asignar únicamente el rol necesario sobre `rg-cyas-buap` (por ejemplo, `Website Contributor` o `Reader`), evitando otorgar `Owner` o `Contributor` a nivel de suscripción por comodidad.
- Completar la tabla de roles en [`main.tex`](../main.tex) y [`main_es.tex`](../main_es.tex) (§6) con el resultado real de `az role assignment list` o del Portal de Azure (*Resource Group `rg-cyas-buap` → Access control (IAM) → Role assignments*):

| Integrante / Principal | Alcance (*Scope*) | Rol Azure RBAC asignado | Justificación de mínimo privilegio |
| :--- | :--- | :--- | :--- |
| Cuenta administradora de la suscripción | Suscripción / `rg-cyas-buap` | *(verificar en IAM)* | Administración del ciclo de vida del grupo de recursos del proyecto |
| Resto de integrantes (si aplica acceso al portal) | `rg-cyas-buap` | `Reader` / `Website Contributor` | Consulta o despliegue sin capacidad de alterar políticas o IAM |

### 3.2 Por qué Azure RBAC NO sustituye a los permisos internos de la aplicación

- **Plano de control (*Azure RBAC*):** Regula quién puede crear, reiniciar, configurar o borrar el recurso `app-cyas-plataforma-buap26` en Azure Resource Manager.
- **Plano de aplicación / datos (*PEP + PDP interno*):** Regula qué pueden hacer las identidades universitarias (`ADMINISTRADOR`, `PROFESOR`, `TECNICO`, `ESTUDIANTE`, `AUDITOR`) dentro del laboratorio (`RES-SRV-ACAD`, `IOT-LOCK-01`, `VLAN 10–50`, `/api/audit`).
- Un usuario con rol `Reader` en Azure no tiene automáticamente permisos administrativos dentro de la aplicación, y un `ESTUDIANTE` autenticado en la app jamás debe tener acceso a la infraestructura de Azure.

### 3.3 Verificación de costos y saldo de *Azure for Students*

1. En **Azure Portal**, abrir **Cost Management + Billing** → **Cost analysis** (filtrando por la suscripción *Azure for Students* y por el grupo de recursos `rg-cyas-buap`).
2. Confirmar que únicamente permanecen activos los recursos del proyecto (`rg-cyas-buap`, `asp-cyas-free` en **Básico `B1`** y `app-cyas-plataforma-buap26`), que no existen bases de datos ni recursos adicionales facturables activos, y que el consumo se mantiene cubierto dentro del crédito de *Azure for Students* sin método de pago registrado.
3. Tomar captura de pantalla del desglose de costos para la Evidencia 18.

---

## 4. Mapa de capturas pendientes para completar `main.tex` y `main_es.tex`

Guardar las capturas sanitizadas (ocultando correos personales completos o IDs sensibles de suscripción si corresponde) dentro de la carpeta [`figuras/`](../figuras/) y reemplazar los bloques `\evidenciaPendiente` tanto en [`main.tex`](../main.tex) (inglés) como en [`main_es.tex`](../main_es.tex) (español):

| Archivo sugerido en `figuras/` | Evidencia Sec. 10 | Qué debe mostrar la captura | Sección en `main.tex` / `main_es.tex` |
| :--- | :---: | :--- | :--- |
| `figuras/identidades_usuarios.png` | #5 | `UsersPage`: directorio de usuarios, alta/edición, asignar rol, activar/desactivar, tabla de permisos y bloqueo `P14` (`403`) | §4.1 |
| `figuras/recursos_protegidos.png` | #6 | `ResourcesPage`: inventario de recursos protegidos, registro/edición y bloqueo no autorizado (`P04`/`P12`) | §4.1 / §4.2 |
| `figuras/motor_pdp_decisiones.png` | #7 | `RequestsPage`: decisiones `PERMITIDO` (`P01`/`P03`) y `DENEGADO` (`P12`/`P13`/`P15`) con traza por capas | §4.2 |
| `figuras/auth_mfa_login.png` | #9 | `LoginPage`: autenticación con reto MFA (`482910`) y rechazo `401 AUTH-MFA-FAILED` | §4.3 |
| `figuras/simulacion_iot.png` | #10 | `IotPage`: 3 dispositivos VLAN 40, permisos por rol y resultado de las 5 pruebas obligatorias | §4.4 |
| `figuras/red_vlan_acl.png` | #12 | `NetworkPage`: VLAN 10–50 con roles/dispositivos, 9 reglas ACL (`ACL-01..08` + `DEFAULT`) y simulaciones `P08`, `P10`, `ACL-06`, `ACL-08` | §4.5 |
| `figuras/auditoria_inmutable.png` | #13 | `AuditPage`: tabla filtrada, exportación JSON/CSV y alerta `403 AUDIT-IMMUTABLE` tras pulsar `P06` | §4.6 |
| `figuras/pruebas_p01_p15.png` | #14 | `DashboardPage`: suite `15/15` aprobada (`P01–P15`) y botones de exportación JSON/CSV | §5 |
| `figuras/azure_region_policy.png` | #15 | Salida CLI de `sys.regionrestriction` vs. ubicaciones de `staticSites` + GitHub Actions en verde | §6 |
| `figuras/azure_app_service_live.png` | #15, #16 | Recurso `app-cyas-plataforma-buap26` (`B1`) en Portal + navegador externo cargando la URL pública | §6 |
| `figuras/azure_iam_costos.png` | #17, #18 | Panel **Access control (IAM)** de `rg-cyas-buap` y **Cost Management** | §6 |
| `figuras/azure_limpieza_final.png` | #19 | Confirmación de limpieza de recursos temporales (o reducción a `F1` / eliminación de `rg-cyas-buap`) tras la evaluación | §6 |

---

## 5. Parte 13 — Evaluación y limpieza segura del entorno

> **¡ATENCIÓN!** **NO ejecutar la eliminación antes de la presentación y evaluación final con el profesor.** Conservar previamente todas las capturas de pantalla, exportaciones JSON/CSV y el código en GitHub. **Jamás cancelar ni eliminar la suscripción completa de *Azure for Students*.**

Una vez concluida y calificada la demostración final:

```bash
# 1. Confirmar qué recursos permanecen activos antes de limpiar
az resource list --resource-group rg-cyas-buap -o table

# 2a. Si se requiere mantener la URL temporalmente sin consumo de crédito: reducir plan a Free F1
az appservice plan update --name asp-cyas-free --resource-group rg-cyas-buap --sku F1

# 2b. Limpieza definitiva (solo cuando el profesor confirme que ya no se requiere la app activa)
az group delete --name rg-cyas-buap --yes --no-wait

# 3. Verificar que no queden recursos activos asociados al proyecto
az group exists --name rg-cyas-buap
```

4. Consultar nuevamente **Cost Management** y tomar captura final del portal confirmando ausencia de recursos temporales activos para incorporarla como Evidencia 19 en los reportes PDF (`main.pdf` y `main_es.pdf`).
