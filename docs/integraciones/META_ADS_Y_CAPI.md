# Meta Ads Insights y Meta CAPI

> Manual del módulo. Decisión de producto: `docs/business/SL-PMO-014_Meta_Ads_y_CAPI_Opcionales_v1.0.md`.
> Última actualización: 2026-10-12.
> Versión simple para el cliente: `docs/onboarding-cliente/guias-simples-integraciones/GUIA_META_ADS.html` y `GUIA_META_CAPI.html`.

**No confundir con los canales de Meta.** Facebook e Instagram como canales de *conversación* se conectan en `/integraciones` → pestaña **Canales** y se documentan en `CANALES_DE_CHATWOOT.md`. Este documento trata la **publicidad**: el rendimiento de las campañas y los eventos de conversión.

---

## 1. Qué es cada uno

| | Meta Ads Insights | Meta Conversions API (CAPI) |
|---|---|---|
| **Dirección** | Meta → SimpliaLeads | SimpliaLeads → Meta |
| **Para qué** | Traer gasto, impresiones, clics, CTR y CPC de las campañas al dashboard | Avisar a Meta cuando un lead agenda una cita o cierra una venta, para que sus campañas optimicen |
| **Dónde se ve** | Dashboard → **Tendencias** → «Meta Ads: campañas e insights» | No tiene pantalla propia: se dispara solo, desde el dashboard y desde el cron (§8). Su rastro está en `cw.meta_capi_events` |
| **Qué pide** | ID de cuenta publicitaria + token de larga duración | ID del conjunto de datos (dataset) + token + sitio web del negocio. Opcional: la cuenta de WhatsApp Business, para atribuir al anuncio (§9) |
| **Tabla** | `cw.meta_ads_configs` (keyed por `account_id` de Chatwoot) | `cw.meta_capi_configs` (íd.) |
| **Token** | Vault: `meta_ads_access_token` | Vault: `meta_capi_access_token` |

**Los dos son opcionales y completamente independientes.** Un negocio que no anuncia en Meta puede dejar ambos sin configurar y su asistente funciona igual. Se puede tener solo uno de los dos.

## 2. Dónde se configura

**Un solo lugar: `/integraciones` → pestaña «Meta Ads y CAPI»** (`src/features/integrations/ui/MetaIntegrationsTab.tsx`). La pestaña es enlazable: `/integraciones?tab=meta`.

Quién puede: `company_owner` y `company_admin` (la ruta ya está limitada a esos roles), más `platform_admin` en modo *Entrar como administrador*.

Hay un **segundo punto de entrada, solo durante la configuración inicial**: las tarjetas «Meta Ads Insights» y «Meta CAPI» del paso «Activa tu dashboard», marcadas **Opcional**. Ahí la configuración se guarda en `public.organization_pending_meta_configs` (staging) porque la cuenta de Chatwoot aún no existe, y se copia a las tablas `cw.*` cuando Simplia activa Chatwoot. En ese paso, CAPI reutiliza el token que se guardó en Ads. La tarjeta de CAPI pide también, como dato opcional, la **cuenta de WhatsApp** (§9): viaja en la misma fila de staging y el conjunto de datos de mensajería se resuelve al activar.

### Sitio web de Meta CAPI

El campo acepta `www.tunegocio.com`, `tunegocio.com/ruta` o una URL completa `https://tunegocio.com/`. Si falta el protocolo, la interfaz y el servidor añaden `https://` y guardan la URL absoluta (por ejemplo, `www.simpliaconsulting.com` → `https://www.simpliaconsulting.com/`). Se conservan ruta y parámetros; se quita el fragmento `#...`. Protocolos distintos de HTTP/HTTPS, direcciones sin dominio y URLs con usuario/contraseña se rechazan con un mensaje comprensible. **No se comprueba la existencia ni titularidad del sitio:** el guardado valida la forma de la URL, mientras que «Enviar evento de prueba» comprueba por separado la conexión con Meta.

Esto corrige el error «El event_source_url debe ser una URL válida» que aparecía al escribir un dominio sin `https://`. Antes el formulario lo admitía visualmente y `meta-capi` ejecutaba `new URL()` sobre el texto sin completarlo. La misma normalización se aplica al dato pendiente del onboarding y al copiarlo durante la activación. El servidor valida antes de intentar crear el conjunto de datos de WhatsApp para evitar efectos externos si el sitio es inválido. La regla pura está en `src/domain/meta/metaEventSourceUrl.ts` y su espejo Edge en `_shared/meta-event-source-url.ts`, con casos de paridad en `tests/features/metaCapiPayload.test.mjs`.

### Prueba que devuelve «Bad signature»

`OAuthException` código 190 y mensaje «Bad signature» es una negativa de Meta al **token de acceso** que recibió en `/{dataset-id}/events`. No indica que el código de evento de prueba sea incorrecto. El guardado antiguo solo comprobaba que el token tuviera más de 20 caracteres, así que podía marcar la configuración como guardada sin verificar sus credenciales.

También había una inconsistencia local durante la migración al Vault: el guardado escribía la columna `cw.meta_capi_configs.access_token` y luego intentaba sincronizar el secreto en Vault sin bloquear el éxito si fallaba; el envío leía primero Vault, por lo que podía usar un token anterior. Mientras la columna siga activa (Release 1), el envío ahora prefiere el valor de esa columna y repara Vault cuando difieren. Si Meta aún responde 190, se muestra un mensaje claro para volver a pegar el token de Conversions API del conjunto de datos indicado y probar. La interfaz no muestra la respuesta JSON ni el identificador de rastreo de Meta. Esto también protege el barrido automático, que comparte la resolución del token.

La prueba por WhatsApp usa `QualifiedLead` cuando está activo el conjunto de datos de mensajería; el anterior nombre `Schedule` de la configuración web era rechazado para ese tipo de conjunto. No se cambian los nombres de los eventos reales de cita o venta. **La prueba solo confirma recepción si Meta responde satisfactoriamente**; sin un nuevo clic de un usuario autenticado no puede certificarse el token real desde el repositorio.

### Comparación con Postman: destino equivocado del evento (12-oct-2026)

El negocio envió en Postman `POST /v20.0/{dataset-web}/events` con `Schedule`, `action_source: website` y un `test_event_code`; Meta respondió `200` y `events_received: 1`. El formulario del SaaS construía un payload más rico, pero el fallo determinante estaba en la **URL de envío**, antes de que Meta evaluara esos campos: `buildCapiPayload` devuelve `datasetId: ""` cuando no hay conjunto de mensajería vinculado (correcto, significa «usar el conjunto principal»). El handler `meta-capi/index.ts` hacía `{ ...config, dataset_id: built.datasetId }`, borraba así el ID web guardado y enviaba a `/v20.0//events` en lugar de `/{dataset-web}/events`. El texto «verifica permisos» provenía además de una clasificación demasiado amplia de cualquier error 400 que mencionara `permissions`; no probaba que el token careciera de permisos. Esta causa explica la diferencia entre Postman y SaaS incluso usando exactamente el mismo token.

El handler ahora usa el transporte compartido `sendPayloadToMeta(config, payload, built.datasetId)`: solo un ID de mensajería no vacío sustituye al ID web. El transporte rechaza localmente la ausencia de ambos IDs y una prueba con `fetch` simulado comprueba la ruta web y la de mensajería. La clasificación de permisos exige ahora los códigos Graph 200 o 10; el error Graph 100 deja de culpar al token. El anterior `Bad signature` indica que Meta rechazó el token recibido **en aquel intento**, pero no prueba que ese valor fuera idéntico al usado después en Postman; no se conservó una huella verificable de ambos. La ruta equivocada es un fallo adicional comprobado por el código. La prueba real en el SaaS tras el despliegue será la verificación definitiva.

Lo que **ya no existe**: el diálogo «Configurar campañas» de Tendencias (ahora es un enlace aquí) y el acordeón «Configurar API CAPI» de Seguimiento → «Configurar flujo humano».

## 3. Qué pasa si no se configura

| Superficie | Comportamiento |
|---|---|
| Configuración inicial | El contador es `3/3` y cuenta solo las obligatorias. `request_activation` no exige Meta. |
| Tendencias | La tabla se pinta con KPIs en cero y una alerta explicando que Meta Ads no está configurado, con enlace a `/integraciones?tab=meta`. |
| Bot de n8n (cita agendada) | El nodo **`META_CAPI_GATE`** comprueba el conjunto principal y `enabled` del negocio; si falta cualquiera, corta sin alerta. La función interna vuelve a comprobar plan, estado, token y datos antes de llamar a Meta. Ver `N8N_WORKFLOW.md §20`. |
| Cita o venta marcada a mano | `meta-capi` responde `200 { sent:false, skipped:true }` y deja una fila `status='skipped'` en `cw.meta_capi_events`. La interfaz **no** muestra aviso: es un caso normal, no un fallo. |

## 4. Prueba gratuita

La pestaña se ve, con `PlanLockedOverlay` («Disponible en el plan completo»), igual que los canales de pago. **El control real es el backend**, no el candado (SL-PMO-011 §4):

| Acción | En prueba |
|---|---|
| `meta-campaign-insights` → `save_config` | **403** |
| `meta-capi` → `save_config`, `test_event` | **403** |
| `get_config` (ambas) | Permitido — la interfaz bloqueada necesita pintar su estado |
| `revoke_token` (ambas) | Permitido — retirar una credencial nunca debe impedirse |
| `meta-capi` → `send_event` | Permitido — el corte en prueba lo hacen `TRIAL_PERSIST_GATE` en n8n y el `if (planTier === "trial") return` del frontend. Bloquearlo aquí rompería a un negocio que pasa a pagado a mitad de conversación |

El tier sale de `public.organization_plan_tier(organization_id)` a través de `supabase/functions/_shared/plan-tier.ts`, el mismo helper que usa el gate de canales.

## 4bis. Qué dispara un envío, y el campo `origin_system`

Un negocio ya configurado puede recibir un evento CAPI por **cuatro caminos**. Todos pasan por `buildCapiPayload` (`_shared/meta-capi-payload.ts`), así que todos comparten el mismo `origin_system` fijo (`crm_saas` en este repo — otros despliegues del CRM usan su propio valor, p. ej. `crm_quski_oro`) y la misma lógica de `event_id` determinista, para que Meta deduplique si dos caminos tocan la misma conversión.

| Camino | Dónde | Estado |
|---|---|---|
| Marcar "Cita Agendada" / "Venta exitosa" desde la cola | `LeadActionQueue.tsx` y `ConversationsLayer.tsx` | ✅ En producción desde antes de esta sección |
| **"Registrar Venta Manual"** | `src/features/manual-sale/components/ManualSaleDialog.tsx` | ✅ Conectado — antes **no disparaba Meta CAPI en absoluto** (gap conocido, ya cerrado). Envía `eventKind: "sale"` con `channel: "Ingreso Manual"` (así se distingue en Meta Events Manager de una venta nacida en la cola, que lleva el canal real de Chatwoot), respeta el gate de prueba gratuita (`if (planTier !== "trial")`) y es *best-effort*: si Meta falla, la venta queda guardada igual, solo cambia el toast. **Limitación**: el formulario no pide correo (solo cédula/celular), así que `user_data` llega sin `em`, solo `ph`/`fn` hasheados — el evento se marca `skipped` únicamente si faltan *todos* los campos de identificación |

**Carga masiva de ventas manuales (2026-11-26).** El mismo diálogo tiene una pestaña "Carga masiva"
(`ManualSaleBulkPanel.tsx`), presente en Conversaciones y Seguimiento porque ambas reusan el mismo
`ManualSaleDialog`. Descarga una plantilla `.xlsx` (encabezados fijos, `manualSaleBulkTemplate.ts`),
valida cada fila con la MISMA regla que la venta única (`validateManualSaleRow` en
`manualSaleValidation.ts`, única fuente de verdad para ambos flujos) y guarda las filas válidas por
tandas de 5 en el navegador (`useManualSaleBulkUpload.ts`), con barra de progreso — sin worker ni
cron nuevo, mismo patrón que ya usaba la importación masiva de leads (`src/features/import/`).
Límites: 500 filas y 5 MB por archivo (`MANUAL_SALE_BULK_MAX_ROWS`/`MANUAL_SALE_BULK_MAX_FILE_SIZE_BYTES`
en `manualSaleBulkTypes.ts`); reintentar subiendo el mismo archivo no duplica nada (la RPC
`cw.save_manual_sale_v2` ya es idempotente por `identity_key`).

**A propósito, el lote NO llama `metaCapiClient.sendEvent()` por fila** (serían cientos de llamadas
desde el navegador): la RPC deja `meta_capi_sale_status` en `NULL` igual que siempre, y
`meta-capi-sweeper` (cron cada 15 min, ver más abajo) las recoge solas en el siguiente barrido. La
venta única sigue enviando el evento al instante desde el navegador, sin cambios.
| `meta-capi-sweeper` (cron, §8) | Edge Function, cada 15 min | ✅ En producción — es la red de seguridad para lo que los dos caminos de clic no alcanzan a cubrir (etiquetas puestas por el bot, n8n, un agente, o la sincronización nocturna) |
| n8n (workflows Citas/Reuniones) | Ver §5 | ⏸️ Código listo, nodo de envío **desactivado a propósito** |

## 5. Contrato con n8n

`Resolve Business` resuelve estos campos con `LEFT JOIN` (intencionales: un negocio puede no tener Meta) y `Variables` los propaga:

| Campo | Origen |
|---|---|
| `meta_capi_dataset_id`, `meta_capi_enabled` | `cw.meta_capi_configs` — únicamente para el gate por negocio |
| `bot_runtime_secret` | Vault, secreto interno compartido con `qualification-runtime-api` |
| `meta_ads_account_id`, `meta_ads_access_token` | `cw.meta_ads_configs` + Vault — **ningún nodo los consume**: Meta Ads Insights vive en el dashboard, no en n8n |

Cadena en ambos workflows:

```
create new appointment
      → META_CAPI_GATE   (IF: dataset_id presente y enabled=true)
          ├─ true  → payload Meta CAPI → CAPI meta → meta-capi-bot
          └─ false → (nada: fin limpio)
```

`npm run verify:n8n` comprueba el gate, el endpoint interno y que n8n ya no lea ni envíe el token de Meta. `meta-capi-bot` autentica el secreto interno, resuelve la organización, verifica plan y suscripción, recupera el token y la configuración desde Supabase, consulta el clic del anuncio en mensajes sincronizados o Chatwoot en vivo y usa el constructor compartido de payload. Una cita de WhatsApp con `ctwa_clid` real y conjunto WABA usa `business_messaging`/`QualifiedLead`; sin clic utiliza el conjunto principal y no se atribuye al anuncio. Los intentos de envío y las omisiones posteriores al armado del evento quedan en `cw.meta_capi_events`; un `events_received: 0` o rechazo de Graph es error, no éxito. El ID de conversión es estable y el barrido reconoce los envíos exitosos de n8n.

**Citas y Reuniones tienen el nodo `CAPI meta` activo**, detrás del gate por organización y de la confirmación de reserva. El nodo hace un POST al endpoint interno, no directamente a Graph. No se activa por haber escrito solamente un WABA: exige una configuración CAPI activa con conjunto principal y token válido. El WABA añade atribución cuando exista un clic real. Las ramas de correo siguen independientes del resultado de Meta; un fallo CAPI no revierte la reserva ni impide sus correos, y queda en `cw.meta_capi_events` para revisión. El barrido automático (`meta-capi-sweeper`) continúa como respaldo por negocio para etiquetas puestas fuera de esos workflows; su bandera no se enciende indiscriminadamente para toda la base, porque podría procesar conversiones históricas.

**Despliegue y verificación del 12-oct-2026:** `meta-capi-bot`, `meta-capi` y `meta-capi-sweeper` se publicaron en el proyecto Supabase de producción. El endpoint nuevo rechazó una solicitud sin secreto con 401 y una solicitud autenticada para una organización inexistente terminó en `skipped`, sin llamar a Graph. Una prueba autenticada `dryRun` con datos ficticios comprobó ambas rutas: sin clic, `Schedule`/`website` al conjunto principal; con `ctwa_clid`, `QualifiedLead`/`business_messaging` al conjunto de WhatsApp. `dryRun` no envía a Meta ni registra un evento. Citas y Reuniones se actualizaron por separado con respaldo previo, conservaron `active=true` y pasaron `verify:n8n`. Para la cuenta Chatwoot `165009` se comprobó plan `paid`, automatización permitida y **0 conversiones pendientes** antes de activar `sweeper_enabled`; el `dryRun` posterior siguió mostrando 0. La primera conversión real desde un anuncio aún debe comprobarse en `cw.meta_capi_events`: la prueba ficticia del botón solo certifica el conjunto web, y Meta puede rechazar un clic concreto por restricciones del activo o la región.

**Reversión:** los JSON anteriores a cada cambio están en `scripts/.n8n_backups/` (archivos locales no versionados). Restaurar primero los dos workflows por API, poner `sweeper_enabled=false` en la configuración de esa cuenta y volver a ejecutar `verify:n8n`. Los errores de Meta se consultan en `cw.meta_capi_events` por organización y `test_mode=false`.

## 6. Rotar un token

### Leer el resultado de «Enviar prueba»

El botón manda un evento ficticio al **conjunto principal**, incluso si la cuenta de WhatsApp está vinculada a otro conjunto de mensajería. La respuesta `events_received: 1` confirma que la API de Meta recibió el evento; no certifica que se haya atribuido una cita a un anuncio de WhatsApp. En el caso verificado el 12-oct-2026, el evento `Schedule` se envió con `action_source: website`, por lo que se busca en **Eventos de prueba → Sitio web**, con **Eventos estándar** habilitado, usando el código de prueba del conjunto principal. La vista **Mensajería → WhatsApp** corresponde al conjunto de mensajería y a conversiones con un clic real (`ctwa_clid`); una prueba ficticia no genera ese clic.

Cada pulsación del botón ahora usa un `event_id` nuevo, para que repetir la prueba no reutilice el identificador del ensayo anterior. Los eventos comerciales reales conservan su ID determinista para deduplicar los envíos del dashboard y del barrido automático. El mensaje de éxito muestra el número de eventos que confirmó Meta y el ID enviado; si no aparece en Events Manager, primero se comprueban conjunto, canal, código y filtros.

1. Generar el token nuevo en Meta (no revocar el viejo todavía).
2. `/integraciones` → «Meta Ads y CAPI» → pegar el token nuevo en la tarjeta correspondiente → Guardar. Dejar el campo vacío **conserva** el token guardado; solo se escribe si se escribe algo.
3. Verificar: Ads → que Tendencias cargue campañas; CAPI → «Enviar prueba» con un `test_event_code` de Meta Events Manager.
4. Recién entonces revocar el viejo en Meta.

«Revocar token» borra el secreto del Vault y deja el canal `enabled = false`. No borra la configuración: basta con guardar un token nuevo para reactivarlo.

## 7. Archivos

| Qué | Dónde |
|---|---|
| Pestaña y tarjetas | `src/features/integrations/ui/MetaIntegrationsTab.tsx`, `MetaAdsConfigCard.tsx`, `MetaCapiConfigCard.tsx` |
| Pestañas de la página | `src/features/integrations/model/integrationsTabs.ts` (+ `tests/features/integrationsTabs.test.mjs`) |
| Tipos y validación puros | `src/domain/meta/metaAdsConfig.ts`, `src/domain/meta/metaCapiConfig.ts`, `src/domain/meta/metaEventSourceUrl.ts` |
| Hooks compartidos | `src/hooks/useMetaAdsCampaignConfig.ts`, `src/hooks/useMetaCapiConfig.ts` |
| Clientes | `src/infrastructure/supabase/MetaAdsInsightsClient.ts`, `MetaCapiClient.ts` |
| Otro disparador (venta manual) | `src/features/manual-sale/components/ManualSaleDialog.tsx` — ver §4bis |
| Informe (solo lectura) | `src/features/meta-ads/components/MetaCampaignInsightsTable.tsx` |
| Ayuda del campo de WhatsApp | `src/components/meta/MetaWhatsAppAttributionInfo.tsx` (idéntico en los 4 repos del CRM) |
| Backend | `supabase/functions/meta-campaign-insights/`, `meta-capi/`, `meta-capi-sweeper/`, `organization-integrations-api/`, `_shared/meta-event-source-url.ts`, `_shared/meta-capi-payload.ts`, `_shared/meta-capi-transport.ts`, `_shared/plan-tier.ts`, `_shared/meta-secrets.ts` |
| Pruebas del evento y del sitio web | `tests/features/metaCapiPayload.test.mjs` (`npm run test:features`) |
| Gate de n8n | `scripts/n8n_add_meta_capi_gate.mjs`, reglas en `scripts/verify-n8n.mjs` |

---

## 8. Envío automático desde la base (`meta-capi-sweeper`)

Hasta octubre de 2026 el evento solo salía si una persona hacía clic en el dashboard. Las etiquetas de venta y cita las ponen también el bot, n8n, los agentes en Chatwoot y la sincronización nocturna, así que la mayoría de las conversiones nunca llegaba a Meta (medición del 5-oct-2026: Quski Oro, 0 eventos enviados contra 8.877 conversaciones).

Ahora el estado vive en la base. `cw.conversations_current_v2` lleva, por conversación y por tipo de conversión, `meta_capi_<sale|appt|lead>_status`, su `sent_at`, su `event_id`, más `meta_capi_attempts` y `meta_capi_last_error`. La Edge Function `meta-capi-sweeper` las barre en lotes de 50, ordenadas por fecha del negocio, con `try/catch` por fila.

| Estado | Significado |
|---|---|
| `sent` | Meta lo aceptó |
| `sent_browser` | ya se envió desde el dashboard; no se duplica |
| `error_meta` / `error_internal` | se reintenta hasta `meta_capi_attempts = 5` |
| `skipped_too_old` | más de 7 días (subcódigo 2804003 de Meta) |
| `skipped_no_match` | sin teléfono, correo ni nombre |
| `skipped_no_value` | venta de WhatsApp sin monto (`Purchase` exige `value`) |
| `skipped_legacy` | histórico anterior a la puesta en marcha |

Detalles del multi-tenant: el cron recorre las organizaciones con configuración `enabled`, resuelve el token de cada una con `getMetaAccessToken`, lee las etiquetas de venta y cita de `cw.dashboard_tag_settings.settings` (cada negocio usa sus propios nombres) y escribe `organization_id` en cada fila de `cw.meta_capi_events`. Autenticación con `verifyServiceCaller` (`_shared/service-caller.ts`): corre con `verify_jwt = false`, así que la llave del cron se comprueba en el código ([seguridad](../operacion/ENTORNO_DE_PRUEBAS.md) §9). No puede reutilizar `meta-capi`, que exige sesión de usuario. Cron a los minutos `13,28,43,58`, escalonado para no chocar con los demás jobs del proyecto. Banderas por negocio: `sweeper_enabled` y `sweeper_lead_enabled` (el evento `Lead` viene apagado para no inundar Meta).

El armado del evento está en `supabase/functions/_shared/meta-capi-payload.ts`, compartido con el envío del dashboard, para que los dos produzcan **el mismo `event_id`** (`${tipo}_${conversación}_${día}`) y Meta deduplique. Ese módulo también fija el `event_time` real del negocio (no la hora de envío), el nombre estándar por tipo (cita → `Schedule`, venta → `Purchase`, calificado → `Lead`) y `value` + `currency` en la venta.

## 9. Atribución de anuncios de WhatsApp

Una conversión nacida en una conversación de WhatsApp solo puede atribuirse al anuncio de clic a WhatsApp si viaja a un **conjunto de datos creado sobre la cuenta de WhatsApp Business** y conserva el `ctwa_clid` real recibido al iniciar la conversación desde el anuncio. Ese conjunto no se puede crear desde Events Manager: se resuelve como hijo de la cuenta (`GET/POST /{waba-id}/dataset`). Sin un clic real no hay atribución de anuncio que probar.

Por eso el panel pide **un solo dato opcional, la cuenta de WhatsApp**, y el servidor hace el resto en `saveMetaCapiConfig`: `ensureMessagingDataset` (en `_shared/meta-capi-transport.ts`) pregunta si la cuenta ya tiene conjunto y solo lo crea si no existe. Si el token no tiene `whatsapp_business_management`, **el guardado no falla**: se guarda la configuración y la respuesta trae `messagingDatasetNotice` con el motivo en lenguaje de negocio.

| Columna de `cw.meta_capi_configs` | Para qué |
|---|---|
| `whatsapp_business_account_id` | la cuenta que escribe el negocio; viaja además dentro de `user_data` |
| `messaging_dataset_id` | el conjunto resuelto; vacío = todo sale al conjunto web, como antes |
| `page_id` | campo heredado que permanece guardado, pero no interviene en el envío actual de Instagram o Messenger; se retiró del formulario del negocio para no pedir un dato sin efecto |

Reglas que impone Meta y que el código ya respeta:

- En mensajería los nombres de evento son otros: `Purchase`, `LeadSubmitted`, `QualifiedLead`, `ViewContent`. **`Schedule` se rechaza** (subcódigo 2804066), así que una cita de WhatsApp sale como `QualifiedLead`.
- `ctwa_clid` viaja **sin hashear** junto con `whatsapp_business_account_id` solo cuando existe en el mensaje de entrada. Un WABA vinculado no implica que todas las conversaciones provengan de anuncios. Si falta el clic, el evento usa el conjunto principal y no se presenta como conversión de anuncio de WhatsApp.
- **Instagram y Messenger se quedan en el conjunto web**: ese conjunto cuelga de la cuenta de WhatsApp y no tiene página vinculada.
- **Quién es la persona en Messenger e Instagram:** `meta-capi`, `meta-capi-bot` y `meta-capi-sweeper` usan como `channelUserId` lo que mande n8n o, si no manda nada, `cw.conversations_current_v2.contact_source_id`. **Esa columna está vacía en todas las filas de producción** (comprobado el 2026-12-12).
  - `chatwoot-sync` la toma de `contact_inbox.source_id` o de `meta.sender.identifier`, y la lista de conversaciones de Chatwoot no trae ninguno de los dos. Se comprobó en el `raw_payload` de conversaciones de Instagram, Facebook y WhatsApp de Metrovalores.
  - Por eso el barrido no tiene el PSID ni el IGSID.
  - Pendiente: sacarlo de otra fuente. Hay que comprobar si el webhook `message_created` lo trae en `conversation.contact_inbox.source_id` (`PROJECT_STATUS.md`).
- El ID que se pide es el de la **cuenta de WhatsApp Business (WABA)**: en Meta Business Suite → Configuración del negocio → Cuentas → Cuentas de WhatsApp → seleccionar cuenta → copiar ID. No es el ID del portafolio empresarial ni el número de teléfono. El ID de una página se consulta en Configuración del negocio → Cuentas → Páginas, pero no hace falta para la atribución de WhatsApp ni habilita hoy la atribución de Instagram/Messenger.
- La tarjeta del negocio pide solo el ID WABA, da una ruta corta para encontrarlo y muestra una única línea de estado cuando se ha escrito un ID. Retiramos el texto de la página de Facebook y la segunda explicación de «estado de atribución»: no intervienen en este flujo. Al guardar se consulta o crea el conjunto dentro de la cuenta WABA. Quitar el ID de WABA y guardar deja de usarlo en SimpliaLeads, **sin eliminar el activo de Meta**. El negocio puede revisar sus fuentes en el Administrador de eventos de Meta. Desactivar «Enviar eventos a Meta» o revocar el token detiene el envío desde esta integración.
- Una venta de WhatsApp sin monto no puede ser `Purchase`; cae al conjunto web en lugar de perderse.

### Comprobar el destino de «Enviar prueba»

El botón «Enviar prueba» utiliza datos ficticios. Por eso **siempre** va al conjunto principal `dataset_id`, aun cuando el WABA esté vinculado y el campo Canal diga `whatsapp`. Se comprueba en **Eventos de prueba del conjunto principal**, como en el test web que el negocio ya confirmó aceptado. No se debe buscar este test en **Mensajería → WhatsApp**, porque esa vista requiere un evento originado en un clic real. El texto de la tarjeta ahora dice expresamente cuál conjunto recibe la prueba.

Para comprobar el recorrido de anuncios de WhatsApp se necesita una conversación real que haya llegado desde uno y conserve `ctwa_clid` en el `referral` del mensaje. Un evento comercial posterior de esa conversación usa `messaging_dataset_id`, `QualifiedLead`/`Purchase`, `business_messaging` y `messaging_channel=whatsapp`. El código de prueba por sí solo no reemplaza el clic. Los tests locales comprueban la selección de ruta y el transporte; no certifican que Meta vaya a aceptar cada clic o activo.

**Incidente del 12-10-2026:** el intento sintético al conjunto WABA recibió Graph 100/2804069, cuyo texto pidió `page_id`; al agregar `page_id` solo para diagnóstico, Meta pidió `ctwa_clid` (2804071). Con un `ctwa_clid` real guardado en una conversación, sin `page_id`, el rechazo cambió a 2804110: restricción regional del usuario o activo. Esto demuestra que el fallo inicial del botón era el clic ausente y **no prueba que debamos volver a pedir ID de página al negocio**. La restricción regional de ese clic concreto es una decisión de Meta; no se soluciona alterando el token ni inventando un `ctwa_clid`. El conjunto web y el WABA son distintos; la captura de Events Manager mostraba seleccionado el web. Los errores conocidos se traducen ahora a mensajes concretos y un HTTP 200 con `events_received: 0` se trata como fallo.

La ayuda del campo (el botón ⓘ) vive en `src/components/meta/MetaWhatsAppAttributionInfo.tsx` y es **el mismo texto en los cuatro despliegues del CRM**, para que Soporte explique una sola cosa: para qué sirve, con un ejemplo; de dónde se copia el número; y los tres pasos en Meta Business Suite si falta el permiso del token.

---

**Cualquier llamada nueva a estas funciones debe resolver `accountId` con `requireChatwootAccountId()`** (`src/lib/chatwootRuntimeConfig.ts`), nunca `getChatwootAccountId() ?? undefined`: ese patrón dejó pasar un `null` como `account_id = 0` y corrompió la configuración de un negocio real. Ver el gotcha en `CLAUDE.md`.
