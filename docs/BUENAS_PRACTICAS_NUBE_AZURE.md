# Buenas Prácticas de Recursos en Microsoft Azure (CAF + Well-Architected)

**Alineación:** Microsoft Cloud Adoption Framework (CAF), Azure Well-Architected Framework y restricciones de *Azure for Students*.  
**Automatización asociada:** [`scripts/azure-provision-and-deploy.sh`](../scripts/azure-provision-and-deploy.sh) y [`scripts/azure-provision-and-deploy.ps1`](../scripts/azure-provision-and-deploy.ps1).

---

## 1. Convención de nombres (*Cloud Adoption Framework*)

Los nombres siguen el estándar `<prefijo-tipo>-<carga>-<alcance/entorno>` en minúsculas y sin caracteres especiales:

| Recurso Azure | Prefijo CAF | Nombre en este proyecto | Reglas de validación (en scripts) |
| :--- | :--- | :--- | :--- |
| **Resource Group** | `rg-` | `rg-cyas-buap` | `^rg-[a-z0-9-]{2,80}$` |
| **App Service Plan** | `asp-` | `asp-cyas-free` | `^asp-[a-z0-9-]{2,36}$` |
| **Web App (App Service)** | `app-` | `app-cyas-plataforma-buap26` | `^app-[a-z0-9-]{2,56}$` (único globalmente en `*.azurewebsites.net`) |

> Para despliegues en el tenant o suscripción de un cliente final, basta parametrizar `--resource-group rg-cyas-<cliente> --plan asp-cyas-<cliente> --app-name app-cyas-<cliente>-<sufijo>` en los scripts de `scripts/`.

---

## 2. Regiones y localizaciones (*Region Selection & Compliance*)

En suscripciones *Azure for Students*, la política de sistema `sys.regionrestriction` (`b86dabb9-b578-4d7b-b842-3b45e95769a1`) restringe los despliegues exclusivamente a cinco regiones:

| Región Azure | Ubicación física | Compatibilidad `B1`/`F1` Linux | Latencia desde Puebla / México | Criterio de selección |
| :--- | :--- | :---: | :---: | :--- |
| **`eastus`** *(activa)* | Virginia, EE. UU. | ✅ Alta disponibilidad | ~55–75 ms | **Seleccionada por defecto**: máxima compatibilidad con `NODE:22-lts` en SKU `B1`/`F1` y menor riesgo de agotamiento de cuota. |
| **`mexicocentral`** | Querétaro, México | ⚠️ Sujeta a cuota | ~15–25 ms | **Alternativa recomendada** para clientes en México que exijan residencia local de datos (validar cuota en el tenant destino). |
| `germanywestcentral` | Fráncfort, Alemania | ✅ | ~150+ ms | Solo si se requiere residencia europea (GDPR). |
| `chilecentral` | Santiago, Chile | ⚠️ Cuota variable | ~120+ ms | Alternativa Sudamérica. |
| `norwayeast` | Oslo, Noruega | ✅ | ~160+ ms | Solo si se requiere residencia nórdica. |

- **Co-localización:** El Resource Group (`rg-cyas-buap`), el App Service Plan (`asp-cyas-free`) y el Web App (`app-cyas-plataforma-buap26`) residen en **la misma región (`eastus`)** para evitar latencia y costos ocultos de transferencia inter-región.

---

## 3. Etiquetado obligatorio (*Tagging* FinOps y Gobernanza)

Todo recurso aprovisionado mediante [`azure-provision-and-deploy.sh`](../scripts/azure-provision-and-deploy.sh) o [`.ps1`](../scripts/azure-provision-and-deploy.ps1) recibe 6 etiquetas estandarizadas:

| Etiqueta | Valor por defecto | Propósito |
| :--- | :--- | :--- |
| `project` | `ProyectoFinalCyAS` | Agrupar inventario y facturación por proyecto |
| `environment` | `prod` (`dev` / `demo` / `prod`) | Distinguir ambientes de prueba vs. entrega final |
| `owner` | `buap-fcc-cyas` | Identificar al equipo responsable ante incidentes |
| `cost-center` | `BUAP-FCC-CYAS` | Trazabilidad administrativa / académica |
| `managed-by` | `azure-cli` / `azure-cli-ps` | Indicar aprovisionamiento automatizado reproducible |
| `cost-tier` | `B1` (`F1` o `B1`) | Auditar rápidamente que el plan permanezca en el nivel autorizado |

---

## 4. Control de costos y estabilidad (`B1` bajo *Azure for Students*)

1. **Plan Básico `B1` para estabilidad y disponibilidad:** Aunque se evaluó inicialmente `F1` (60 min CPU/día), el plan se opera en **`B1`** dentro del beneficio/crédito de *Azure for Students* (sin cambiar a pago por uso ni registrar método de pago) para eliminar la cuota diaria de CPU, habilitar *Always On* y evitar *cold starts* durante pruebas y evaluación.
2. **Bloqueo preventivo en scripts:** Tanto `azure-provision-and-deploy.sh` como `.ps1` admiten únicamente `F1` o `B1` por defecto y rechazan cualquier SKU superior (`S1`, `P1v3`, etc.) a menos que el operador pase explícitamente `--allow-paid-sku` / `-AllowPaidSku`.
3. **Arquitectura de origen único (`server.ts`):** Servir el frontend React compilado y la API `/api/*` en un solo proceso Node.js 22 elimina la necesidad de pagar por Azure Front Door, Application Gateway, API Management o múltiples Web Apps.
4. **Almacenamiento sin costo en fase prototipo:** El almacén en memoria (`memoryStore.ts`) evita aprovisionar Azure SQL, PostgreSQL Flexible Server o Cosmos DB (restringidos o facturables fuera de cuotas gratuitas), manteniendo exportación JSON/CSV para evidencia.
5. **Presupuesto de alerta y limpieza:** Se recomienda habilitar alerta de presupuesto (`--create-budget`, `$1 USD`) cuando la suscripción lo soporte y ejecutar `az group delete --name rg-cyas-buap` (o escalar a `F1`) únicamente tras concluir la evaluación final (Parte 13), **sin cancelar la suscripción**.

---

## 5. Endurecimiento de seguridad en la nube (*Cloud Hardening*)

| Control | Valor aplicado | Amenaza mitigada |
| :--- | :--- | :--- |
| **HTTPS obligatorio + HSTS** | `httpsOnly=true`, `Strict-Transport-Security: max-age=31536000; includeSubDomains` | A13 (*SSL stripping* / tráfico claro) |
| **TLS 1.3 mínimo (App + SCM)** | `minTlsVersion=1.3`, `scmMinTlsVersion=1.3` (handshakes TLS 1.2 rechazados) | A13 (*downgrade* a TLS 1.2 o cifrados débiles) |
| **Superficie de despliegue reducida** | `ftpsState=Disabled`, `remoteDebuggingEnabled=false`, `http20Enabled=true`, `clientAffinityEnabled=false` | Accesos heredados FTPS, depuración remota y cookies innecesarias |
| **Identidad administrada** | `az webapp identity assign` (*System-Assigned Managed Identity*) | A10 (elimina credenciales estáticas hacia Key Vault/Monitor en evolución a prod) |
| **Gestión segura de secretos** | `SESSION_SIGNING_SECRET` (32B) y `PASSWORD_HASH_SALT` (16B) generados con CSPRNG, `STRICT_SECRETS=true`, nunca impresos en logs ni guardados en Git | A03 / A10 (fuga de secretos y falsificación de tokens) |
| **Cabeceras HTTP de defensa** | `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none`, `Cache-Control: no-store` | XSS, clickjacking, MIME sniffing y caché de respuestas sensibles |
| **IAM de mínimo privilegio** | Roles acotados a `rg-cyas-buap` (`Reader` / `Website Contributor`), sin `Owner` por comodidad; CI/CD con secretos en GitHub Actions | A11 (sobre-privilegio en plano de control) |

### Evolución recomendada para un entorno de producción con presupuesto
- Conectar la **Managed Identity** del App Service a **Azure Key Vault** para rotación automática de secretos.
- Migrar `memoryStore.ts` a **Azure Database for PostgreSQL** o **Cosmos DB** y enviar la bitácora a **Azure Monitor / Storage inmutable (WORM)**.
- Sustituir `AZURE_WEBAPP_PUBLISH_PROFILE` por **Federated Credentials (OIDC)** en GitHub Actions, deshabilitar `basicPublishingCredentialsPolicies` en SCM y activar **Microsoft Entra ID + Conditional Access MFA**.
