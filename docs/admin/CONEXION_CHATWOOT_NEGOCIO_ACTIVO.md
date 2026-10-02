# Conexiones técnicas de un negocio — administración desde `/admin`

**Versión:** 2.0
**Fecha:** 2026-10-01
**Estado:** Implementado en código. Pendiente de publicar y confirmar visualmente en `/admin`.

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-09-29 | Primera versión de reconexión de Chatwoot para negocios activos. |
| 2.0 | 2026-10-01 | Sección general "Conexiones técnicas" con Chatwoot, OpenAI de Simplia y grupo de WhatsApp independientes. |

## 1. Por qué existe

El proceso de pruebas de Simplia es iterativo: la instancia de Chatwoot self-hosted de un negocio de
prueba (Railway) se recrea con frecuencia — mismo dominio, **token nuevo cada vez** (ver
`docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md` para el porqué el dominio tampoco es un
identificador estable de "qué backend es"). Hasta el 2026-09-28, reconectar un negocio **ya activo**
a esa instancia nueva no tenía ninguna interfaz:

- `PendingActivationsTab.tsx` ("Activaciones → Conexiones técnicas") concentra la primera activación y guarda
  credenciales de Chatwoot, pero `admin_list_pending_activations`
  (`organization-integrations-api/index.ts`) **excluye explícitamente** cualquier organización cuyo
  trial ya inició o cuya suscripción ya está activa/convertida. En cuanto un negocio se activa una
  vez, desaparece de esa lista **para siempre** — no hay vuelta atrás para reabrir el formulario.
- Ningún otro lugar de `/admin` mostraba la conexión de Chatwoot vigente (URL/cuenta/token) de un
  negocio ya activo, ni permitía cambiarla.

El síntoma real: reconectar Test 3 Leads SaaS el 2026-09-28 exigió un script desechable
(mismo patrón que `scripts/regenerate_bot_version.mjs`, sesión minteada a mano vía Auth Admin API) en
vez de un botón. Eso es exactamente lo que esta sección reemplaza.

**Nota aparte, encontrada en el camino y ya cerrada**: revisar esto disparó también el cierre de dos
pendientes del incidente 2026-09-24 (exigir la firma HMAC del webhook del bot, y el `DROP` real de
las 22 tablas legacy `cw.*`) — ver ese mismo post-mortem, §7, y `CLAUDE.md`. No están relacionados
funcionalmente con esta sección; se mencionan aquí solo porque cayeron en la misma sesión de trabajo.

## 2. Qué ya existía y se reutilizó tal cual (nada de esto se reconstruyó)

- **Lectura del estado actual**: la acción `admin_get_status` de `organization-integrations-api`
  (junto con la función interna `getStatusForOrg()`) ya devolvía, para cualquier
  `targetOrganizationId`, `chatwootBaseUrl`, `chatwootAccountId`, `webhookConfigured` y
  `openaiAppConfigured` y el grupo activo de WhatsApp. El wrapper de frontend `getOrganizationStatus()`
  (`src/infrastructure/supabase/AdminPortalClient.ts`) también ya existía.
- **Guardar/reconectar**: la acción `admin_save_chatwoot_credentials` + su wrapper
  `adminSaveChatwootCredentials()` ya manejaban correctamente reconectar una organización **ya
  activa** — verificado en vivo el 2026-09-28 con Test 3: el `upsert` va por `organization_id`
  (nunca choca con otro negocio), y siempre re-provisiona labels/atributos/webhooks contra lo que
  responda la URL nueva (`_shared/chatwoot-provisioning.ts`).
- **Parseo/validación de la URL pegada**: `resolveChatwootActivationInput` + `SELF_HOSTED_URL_EXAMPLE`
  (`src/features/admin/model/chatwootConnectionInput.ts`) — el mismo helper puro que ya usa
  `ActivationForm` en `PendingActivationsTab.tsx`, sin tocarlo.

## 3. Backend (`organization-integrations-api/index.ts`)

1. **`appOpenAiKey` deja de ser obligatoria al reconectar.** `admin_save_chatwoot_credentials`
   la exigía SIEMPRE, incluso para un negocio que ya la tenía guardada — de ahí que el script
   desechable del 2026-09-28 tuviera que leerla primero con `get_organization_secret` solo para
   reenviarla sin cambios. Ahora: si `appOpenAiKey` llega vacía, se comprueba con
   `get_organization_secret` si el negocio ya tiene `openai_api_key_app`; si la tiene, se conserva sin
   tocar el vault; si no la tiene (primera activación real), sigue siendo obligatoria exactamente
   como antes.
2. **`getStatusForOrg()` expone `chatwootApiTokenLastFour: string | null`.** Una llamada a
   `get_organization_secret` gateada por el booleano `chatwootTokenSet.data` que ya se pedía ahí,
   recortada a los últimos 4 caracteres — mismo patrón que `tokenLastFour` en `meta-capi/index.ts`
   ("Termina en ZDZD"). Nunca se expone el token completo. El campo se agregó también a
   `OrganizationIntegrationsStatus` (`src/infrastructure/supabase/OrganizationIntegrationsClient.ts`),
   así que también viaja por `get_status` sin exponer el token completo.
3. **Cambios independientes de OpenAI y WhatsApp.** `admin_save_app_openai_key` solo actualiza el
   secreto `openai_api_key_app`, sin reconectar Chatwoot ni reiniciar el trial. `admin_save_whatsapp_group`
   crea o reemplaza el canal activo `support_channels.whatsapp_group` y
   `admin_remove_whatsapp_group` lo archiva en lugar de borrarlo. Las tres acciones validan el negocio
   objetivo y pasan por las capacidades internas de activaciones.

## 4. Frontend

- **`src/features/admin/ui/OrganizationConnectionsSection.tsx`**: monta una sección colapsable
  "Cambiar conexiones" dentro del detalle, con tres bloques independientes. Chatwoot conserva el
  formulario de reconexión y su confirmación; OpenAI permite reemplazar la clave de la aplicación;
  WhatsApp permite agregar, reemplazar o retirar el grupo activo. Cada bloque muestra únicamente
  estado seguro, nunca el secreto completo.
- **`SubscriptionDetailSheet.tsx`**: monta `<OrganizationConnectionsSection .../>` justo antes de
  "Eliminar negocio" (que ya existía completo: `adminDeleteOrganization`, confirmar escribiendo el
  nombre del negocio, motivo, 2FA vía `StepUpDialog`, y maker/checker — otra persona con
  `approve_critical_action` debe aprobar la eliminación). Ambas acciones quedan en la misma hoja a
  propósito, para que revisar/cambiar Chatwoot y borrar el negocio completo estén en un solo lugar.
- `PendingActivationsTab.tsx`/`ActivationForm` conserva la activación de Chatwoot + OpenAI; el grupo
  de WhatsApp sigue siendo opcional y también puede gestionarse desde el detalle. Deliberadamente
  **no** se extendió a `TrialsTab.tsx`
  ("Pruebas"): esa pestaña no tiene hoja de detalle por fila hoy, solo dos botones, y un negocio en
  trial genuino no era el caso que motivó esto. Si hiciera falta ahí también, es el mismo componente
  en otro punto de montaje.

## 5. Verificación realizada

**Backend, verificado en vivo contra Test 3 Leads SaaS** (`organization_id
d9df8297-bf6c-4e5e-8a83-b5e8a97b0fd7`), sin navegador — sesión minteada para `admin@simpliaconsulting.com`
vía Auth Admin API (magiclink → `verifyOtp`), llamando `organization-integrations-api` directo por
HTTP:

1. `admin_get_status` devolvió `chatwootApiTokenLastFour: "bYoi"`, que coincide exactamente con los
   últimos 4 caracteres del token real guardado en el vault (`Kd2hqSfHMMGxDnzrYwChbYoi`).
2. `admin_save_chatwoot_credentials` llamado **sin** `appOpenAiKey` contra el mismo negocio devolvió
   `HTTP 200 { ok: true }` — se reconectó sin pedir la clave de OpenAI otra vez.
3. `admin_get_status` inmediatamente después siguió mostrando `openaiAppConfigured: true` — la clave
   existente no se tocó ni se borró.

**Pendiente de un humano**: el recorrido visual del componente dentro de `/admin` en un navegador
real. Esta sesión abrió `/admin` con una sesión minteada válida y llegó hasta la pantalla "Verificación
en dos pasos" (`MfaGate.tsx`) — la cuenta `admin@simpliaconsulting.com` tiene un factor TOTP
verificado, y **esta sesión decidió no generar el código de 6 dígitos desde el secreto guardado en
`auth.mfa_factors`**, porque el mecanismo de seguridad de la sesión lo marcó explícitamente como
"materialización de credencial" y la instrucción fue no rodearlo. Sesiones anteriores de este mismo
repositorio sí usaron ese patrón (TOTP calculado con `node:crypto`, ver el precedente en
`docs/campaigns/MARKETING_INTERNO_SIMPLIALEADS.md` §7.2/§8 y otros) — aquí simplemente no se insistió
una vez bloqueado. **Antes de dar esto por cerrado del todo, alguien con acceso real a `/admin` debe
entrar una vez a Empresas → Suscripciones → cualquier negocio activo y confirmar que la sección se
ve y funciona como se describe arriba.**

## 6. Cómo se usa (una vez confirmado visualmente)

1. `/admin` → pestaña **Empresas** → **Suscripciones**.
2. Clic en el negocio (abre `SubscriptionDetailSheet`).
3. Sección "Conexiones técnicas" → clic en "Cambiar conexiones".
4. En Chatwoot, si la instancia cambió (recreada, nuevo token), clic en "Cambiar conexión
   de Chatwoot", pegar la URL completa (self-hosted, con `/app/accounts/N`) o dejarla vacía y escribir
   el Account ID a mano (Chatwoot Cloud), pegar el token nuevo, dejar la API key de OpenAI vacía si ya
   confirmar en el diálogo. Esto re-crea webhooks, etiquetas y atributos contra la instancia nueva
   y actualiza los secretos guardados; no borra conversaciones ya sincronizadas en la base.
5. En OpenAI, pegar la nueva clave y guardarla. Esta operación no toca Chatwoot.
6. En WhatsApp, pegar el enlace HTTPS para agregar o reemplazar el grupo, o usar "Retirar grupo"
   para archivarlo. El historial del canal se conserva.
