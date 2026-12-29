# Meta Ads Insights y Meta CAPI

> Manual del módulo. Decisión de producto: `docs/business/SL-PMO-014_Meta_Ads_y_CAPI_Opcionales_v1.0.md`.
> Última actualización: 2026-12-26 (de qué anuncio y de qué campaña vino cada lead, `lead_ad_attributions`, y «Qué trajo cada campaña» en Tendencias, §11). Antes: la venta sale del servidor en todos sus caminos, también aprobada y por Excel, §4ter; solo un rechazo confirmado de Meta se reintenta, también en el barrido, §4ter y §8; `campana` desde el anuncio (§11), credencial única, Graph v25.0, permisos 1/3/6, panel de prueba separado.
> Versión simple para el cliente (guías separadas, §10): `GUIA_META_ADS.html`, `GUIA_META_CREAR_APP.html`, `GUIA_META_CAPI.html`, `GUIA_META_ASOCIAR_DATASET.html`, `GUIA_META_WHATSAPP_ANUNCIO.html`, `GUIA_META_ADS_MANAGER.html` y `GUIA_WHATSAPP_NOMBRE_FOTO.html`, todas en `docs/onboarding-cliente/guias-simples-integraciones/`.

**No confundir con los canales de Meta.** Facebook e Instagram como canales de *conversación* se conectan en `/integraciones` → pestaña **Canales** y se documentan en `CANALES_DE_CHATWOOT.md`. Este documento trata la **publicidad**: el rendimiento de las campañas y los eventos de conversión.

---

## 1. Qué es cada uno

| | Meta Ads Insights | Meta Conversions API (CAPI) |
|---|---|---|
| **Dirección** | Meta → SimpliaLeads | SimpliaLeads → Meta |
| **Para qué** | Traer gasto, impresiones, clics, CTR y CPC de las campañas al dashboard | Avisar a Meta cuando un lead agenda una cita o cierra una venta, para que sus campañas optimicen |
| **Dónde se ve** | Dashboard → **Tendencias** → «Meta Ads: campañas e insights» | No tiene pantalla propia: se dispara solo, desde el dashboard y desde el cron (§8). Su rastro está en `cw.meta_capi_events` |
| **Qué pide** | ID de cuenta publicitaria | ID del conjunto de datos (dataset) + sitio web del negocio. Opcional: la cuenta de WhatsApp Business, para atribuir al anuncio (§9) |
| **Tabla** | `cw.meta_ads_configs` (keyed por `account_id` de Chatwoot) | `cw.meta_capi_configs` (íd.) |
| **Token** | **Compartido** (§2 bis). Vault: `meta_ads_access_token` | **El mismo.** Vault: `meta_capi_access_token` |

**Los dos son opcionales.** Un negocio que no anuncia en Meta puede dejar ambos sin configurar y su asistente funciona igual. Se puede tener solo uno de los dos. **Lo que ya no es independiente es la credencial:** el token y la versión de la API son uno solo para las dos (decisión del dueño, 2026-12-14: «vamos a utilizar sí o sí el mismo token de acceso»).

## 2. Dónde se configura

**Un solo lugar: `/integraciones` → pestaña «Meta Ads y CAPI»** (`src/features/integrations/ui/MetaIntegrationsTab.tsx`). La pestaña es enlazable: `/integraciones?tab=meta`. Encabezado: **«Publicidad y conversiones en Meta»**, y debajo, en este orden:

1. **Tu conexión con Meta** (`MetaCredentialCard.tsx`) — el token y la versión de la Graph API. Una vez, para las dos.
2. **1 · Meta Ads Insights** (`MetaAdsConfigCard.tsx`) — solo el ID de cuenta publicitaria.
3. **2 · Meta Conversions API** (`MetaCapiConfigCard.tsx`) — los dos destinos (`meta/MetaCapiDestinationsSection.tsx`).
4. **Enviar un evento de prueba** (`meta/MetaCapiTestPanel.tsx`) — acordeón aparte, al final.

Las dos tarjetas van numeradas y separadas por un borde (`NumberedSection`): antes se leían como un solo bloque y el negocio no distinguía qué pedía cada una.

Quién puede: `company_owner` y `company_admin` (la ruta ya está limitada a esos roles), más `platform_admin` en modo *Entrar como administrador*.

Hay un **segundo punto de entrada, solo durante la configuración inicial**: las tarjetas «Meta Ads Insights» y «Meta CAPI» del paso «Activa tu dashboard», marcadas **Opcional**. Ahí la configuración se guarda en `public.organization_pending_meta_configs` (staging) porque la cuenta de Chatwoot aún no existe, y se copia a las tablas `cw.*` cuando Simplia activa Chatwoot. En ese paso, CAPI reutiliza el token que se guardó en Ads. La tarjeta de CAPI pide también, como dato opcional, la **cuenta de WhatsApp** (§9): viaja en la misma fila de staging y el conjunto de datos de mensajería se resuelve al activar.

## 1 bis. Estado: en los dos entornos (2026-12-29)

**En pruebas** (`fhbprhcqynsqfafceuxk`, `pruebas.simplialeads.com`), desde la rama `staging` (PR #93):

| Paso | Resultado |
|---|---|
| Migración `20261214140000` | Aplicada. Las dos filas de pruebas quedaron en `v25.0` (venían de `v20.0`), comprobado por consulta |
| Funciones | `meta-capi`, `meta-capi-bot`, `meta-capi-sweeper`, `meta-campaign-insights` y `organization-integrations-api` — **las cinco** porque `_shared/` se empaqueta dentro de cada una y cambiaron `meta-capi-errors`, `meta-capi-payload`, `meta-capi-transport`, `meta-credential`, `meta-graph-version`, `meta-token-check` y `channel-catalog`. Desplegadas con su `verify_jwt` vivo (`meta-capi-sweeper` sin él, por ser de cron), comprobado 5 de 5 |
| App | `npm run deploy:staging`, versión `6dad59ba`. Las dos guías nuevas se sirven y la tarjeta «Tu conexión con Meta» está en el bundle |

**Falta la prueba en vivo del dueño** sobre Prodeseg Test, y el escenario «WhatsApp con anuncio» con un clic real.

**En pruebas los eventos de CAPI salen como reales** (decisión del dueño, 2026-12-13): `META_TEST_EVENT_CODE` no está cargado en las funciones de pruebas, así que solo sale como prueba lo que se manda desde el panel con su propio código de evento.

**En producción:** la migración `20261214140000` y las funciones de Meta ya estaban vivas cuando se publicó todo lo de pruebas, el 2026-12-29 (`meta-capi`, `meta-capi-bot` y `meta-capi-sweeper` desplegadas el 2026-12-15), y ese día subió la venta desde el servidor (§4ter, `lead-workflow-api`).

## 2 bis. Una sola credencial para las dos (2026-12-14)

El negocio genera **un token** en su usuario de sistema y lo pega **una vez**, en «Tu conexión con Meta». Antes cada tarjeta pedía el suyo y la guía tenía que explicar que podía ser el mismo.

| Pieza | Dónde |
|---|---|
| Acción que lo guarda | `meta-capi` → **`save_credential`** (token + versión). Escribe las **dos** filas (`cw.meta_capi_configs`, `cw.meta_ads_configs`) y los **dos** secretos de Vault en la misma operación |
| Acción que lo comprueba sin mutar nada | `meta-capi` → **`verify_credential`** → devuelve scopes, caducidad y acceso efectivo a cada activo |
| Lectura | `_shared/meta-credential.ts` (`readSharedMetaCredential`) |
| Lo que ya no aceptan | `save_config` de **ninguna** de las dos acepta `accessToken` ni `graphVersion`. `save_config` de CAPI tampoco acepta `testEventCode` |

Detalles que importan al tocar esto:

- `saveSharedMetaCredential` hace **upsert** en `cw.meta_capi_configs` (pasando `dataset_id` y `event_source_url` explícitos, porque son `NOT NULL`) y solo **UPDATE** en `cw.meta_ads_configs`: un negocio puede guardar su token antes de tener cuenta publicitaria, pero no al revés.
- Si el token nuevo no valida, **se conserva el anterior**. Era ya el comportamiento de CAPI; ahora también el de Ads, que antes no validaba nada.
- Revocar borra los dos secretos y deja CAPI en `enabled = false`.
- **La columna `test_event_code` se queda en la tabla por compatibilidad, pero ya no se escribe.** El código de prueba vive solo dentro del panel de prueba, uno por destino, y no se persiste: era el campo que más confundía, porque un código pegado ahí marcaba como «de prueba» los eventos reales.

## 2 ter. Versión de la Graph API: v25.0, con un resolver único

`src/domain/meta/metaGraphVersion.ts` ↔ `supabase/functions/_shared/meta-graph-version.ts` son **copia byte a byte** (salvo el encabezado), con prueba de paridad en `tests/features/metaGraphVersionParity.test.mjs`.

- `DEFAULT_META_GRAPH_VERSION = "v25.0"` (vigente hasta el 2026-07-29 según el calendario de Meta; la lista guarda esa fecha).
- `META_GRAPH_VERSIONS` = las aprobadas (`v25.0`, `v26.0`, `v27.0`). En la interfaz es un **selector**, no texto libre: una versión fuera de la lista se rechaza al guardar.
- `RETIRED_META_GRAPH_VERSIONS` cubre de `v18.0` a `v24.0`. Una fila que todavía esté en una de ellas se muestra con aviso y sube al guardar.
- Sustituyó **tres** copias de `normalizeVersion` (`meta-capi/index.ts`, `meta-campaign-insights/index.ts`, `_shared/meta-capi-transport.ts`) y los literales `"v20.0"` de `src/`.
- Migración `20261214140000_meta_graph_version_v25.sql`: cambia el `default` de `cw.meta_capi_configs.graph_version` y `cw.meta_ads_configs.graph_api_version`, y sube toda fila en versión retirada. Se aplica sobre una base vacía sin abortar.

**Por qué importa:** Prodeseg Test corría en `v20.0`, retirada por Meta el 2026-09-24. Una versión retirada no falla con un mensaje claro: falla con rechazos de campos sueltos.

## 2 quater. Permisos: 1 / 3 / 6

`_shared/meta-token-check.ts` → `META_PERMISSION_PACKAGES`. La misma matriz se muestra en la interfaz («Ver qué permisos usa», `src/components/meta/MetaPermissionsInfo.tsx`) y en las guías.

| Alcance | Scopes |
|---|---|
| Solo Meta Ads Insights | `ads_read` |
| + Conversions API | `ads_read`, `ads_management`, `business_management` |
| + WhatsApp con anuncio | los 3 anteriores, `whatsapp_business_management`, `whatsapp_business_manage_events`, y `whatsapp_business_messaging` **recomendado** (avisa, no bloquea) — **6 en total** |

`read_insights` y `manage_app_solution` **no se piden**, y las guías lo dicen expresamente. Guarda: `tests/features/metaTokenScopes.test.mjs` comprueba las longitudes 1/3/6, que los paquetes sean acumulativos y que ningún scope de más se cuele.

## 2 quinquies. Qué se le muestra al negocio cuando Meta rechaza

**El hallazgo que originó el rediseño: el cuerpo de la respuesta de Meta se tiraba.** `error_user_title` y `error_user_msg` no se leían en ningún punto del repo y `response_payload` quedaba `{}`, así que un rechazo llegaba al negocio como una frase nuestra adivinada. Ahora:

- `describeMetaCapiErrorDetail()` (`_shared/meta-capi-errors.ts`) pone **el texto de Meta primero** y el nuestro como orientación.
- `MetaCapiError` lleva `status` y el cuerpo **saneado** (`sanitizeMetaErrorBody`: nunca el `access_token`, nunca PII).
- `meta-capi`, `meta-capi-bot` y `meta-capi-sweeper` guardan ese cuerpo en `response_payload` y dejan un `console.error` con conjunto, subcódigo y `fbtrace_id` — **jamás el token**. Antes esas tres rutas no dejaban ni una línea de log.
- El panel pinta el error con `whitespace-pre-line` y una línea final «Referencia de Meta para soporte: fbtrace · subcódigo N».

Catálogo de subcódigos reconocidos:

| Subcódigo | Qué significa |
|---|---|
| **2804087** | Meta no reconoce ese clic de anuncio: el `ctwa_clid` debe ser real, reciente y de una conversación del propio número. **Añadido el 2026-12-14**; antes caía en la rama genérica `code === 100` |
| 2804069 | Falta un campo que Meta pide para ese tipo de conjunto |
| 2804071 | Pide `ctwa_clid` |
| 2804110 | Restricción regional del usuario o del activo |
| 2804131 | El conjunto no admite ese nombre de evento |
| 2804003 | Evento de más de 7 días |
| 190 | Token rechazado («Bad signature») |
| 200 / 10 | Permisos insuficientes sobre el activo |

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
| Cita marcada a mano | `meta-capi` responde `200 { sent:false, skipped:true }` y deja una fila `status='skipped'` en `cw.meta_capi_events`. La interfaz **no** muestra aviso: es un caso normal, no un fallo. |
| Venta (directa, aprobada o manual) | `lead-workflow-api` guarda la venta igual; `sendSaleEvents` devuelve `inactive` sin llamar a Meta ni escribir en `cw.meta_capi_events`, y la pantalla no muestra aviso (§4ter). |

## 4. Prueba gratuita

La pestaña se ve, con `PlanLockedOverlay` («Disponible en el plan completo»), igual que los canales de pago. **El control real es el backend**, no el candado (SL-PMO-011 §4):

| Acción | En prueba |
|---|---|
| `meta-campaign-insights` → `save_config` | **403** |
| `meta-capi` → `save_config`, `save_credential`, `test_event` | **403** |
| `get_config` (ambas) | Permitido — la interfaz bloqueada necesita pintar su estado |
| `revoke_token` (ambas) | Permitido — retirar una credencial nunca debe impedirse |
| `meta-capi` → `send_event` | Permitido — el corte en prueba lo hacen `TRIAL_PERSIST_GATE` en n8n y el `if (planTier === "trial") return` del frontend (solo citas: la venta ya no pasa por aquí). Bloquearlo aquí rompería a un negocio que pasa a pagado a mitad de conversación |
| Venta desde `lead-workflow-api` | No sale: `sendSaleEvents` lee `organization_plan_tier` y `can_run_organization_automation` antes de construir nada (§4ter) |

El tier sale de `public.organization_plan_tier(organization_id)` a través de `supabase/functions/_shared/plan-tier.ts`, el mismo helper que usa el gate de canales.

## 4bis. Qué dispara un envío, y el campo `origin_system`

Un negocio ya configurado puede recibir un evento CAPI por **cuatro caminos**. Todos pasan por `buildCapiPayload` (`_shared/meta-capi-payload.ts`), así que todos comparten el mismo `origin_system` fijo (`crm_saas` en este repo — otros despliegues del CRM usan su propio valor, p. ej. `crm_quski_oro`) y la misma lógica de `event_id` determinista, para que Meta deduplique si dos caminos tocan la misma conversión.

| Camino | Dónde | Estado |
|---|---|---|
| Marcar «Cita agendada» desde Conversaciones o Seguimiento | `ConversationsLayer.tsx` y `LeadActionQueue.tsx` → `meta-capi` `send_event` | ✅ En producción |
| **Cualquier venta**: «Venta exitosa» directa o aprobada, «Registrar venta manual» y la carga masiva por Excel, directa o aprobada | `lead-workflow-api` → `_shared/meta-capi-sale.ts` (§4ter). Ninguna pantalla manda la venta | ✅ En producción desde el 2026-12-29 (en pruebas desde el 2026-12-24) |
| `meta-capi-sweeper` (cron, §8) | Edge Function, cada 15 min | ✅ En producción — es la red de seguridad para lo que los demás caminos no cubren (etiquetas puestas por el bot, n8n, un agente o la sincronización nocturna, y un envío de venta que falló), **solo en los negocios con `sweeper_enabled`** |
| n8n (workflows Citas/Reuniones) | Ver §5 | ✅ Nodo `CAPI meta` activo, detrás de `META_CAPI_GATE` |

**Carga masiva de ventas manuales (2026-11-26; por el servidor desde 2026-12-16).** El mismo diálogo tiene una
pestaña "Carga masiva" (`ManualSaleBulkPanel.tsx`), presente en Conversaciones y Seguimiento porque ambas reusan el
mismo `ManualSaleDialog`. Descarga una plantilla `.xlsx` (encabezados fijos, `manualSaleBulkTemplate.ts`, con la hoja
«Equipo»), valida cada fila con la MISMA regla que la venta única (`validateManualSaleRow` en `manualSaleValidation.ts`,
única fuente de verdad para ambos flujos) y la envía por tandas a `lead-workflow-api` (acción `manual_sale`, hasta 100
filas por llamada), con barra de progreso. **La columna «Responsable» es obligatoria** y se lee contra el equipo del
negocio. **El navegador ya no escribe la venta:** el servidor llama a `cw.save_manual_sale_v2`, guarda `sale_origin` en
la conversación y la deja en el Historial del responsable. Un asesor no la guarda: queda en Aprobaciones y se ejecuta al
aprobarla ([`BANDEJAS_Y_APROBACIONES.md`](../operacion/BANDEJAS_Y_APROBACIONES.md) §5, «Importar leads y Venta manual»).
Límites: 500 filas y 5 MB por archivo (`MANUAL_SALE_BULK_MAX_ROWS`/`MANUAL_SALE_BULK_MAX_FILE_SIZE_BYTES` en
`manualSaleBulkTypes.ts`); reintentar subiendo el mismo archivo no duplica nada (la RPC es idempotente por
`identity_key`). Cada tanda guardada sale a Meta en **una sola llamada** (§4ter), y la pantalla da un solo aviso al final.

**Limitación de la venta manual:** el formulario no pide correo (solo cédula y celular), así que `user_data` llega sin
`em`, con `ph`/`fn` hasheados. El evento se omite solo si faltan *todos* los datos de identificación. En Events Manager
se distingue por `custom_data.sale_origin` (dónde se cerró) y el canal de la fila.

## 4ter. La venta sale del servidor (2026-12-24)

**Por qué.** Hasta el 2026-12-24 el evento de venta lo mandaba la pantalla, y solo cuando la persona registraba la
venta ella misma. Se quedaban fuera:

- la venta que un asesor pide y un administrador **aprueba** (se aprueba en otra pantalla, que no mandaba nada);
- la **venta manual por Excel**;
- la venta directa si la pestaña se cerraba antes de que terminara la llamada.

Además, el navegador tomaba la fecha de la fila de la conversación, que en ese instante todavía tenía la fecha de la
venta **anterior** (esa columna la escribe después el webhook de Chatwoot), así que el `event_id` y la hora del evento
podían salir con otro día. Todo eso dependía de que el barrido estuviera encendido, y viene apagado.

**Cómo es ahora.** `lead-workflow-api` llama a `sendSaleEvents` (`_shared/meta-capi-sale.ts`) justo después de que la
venta queda guardada, en sus cuatro caminos:

| Camino | Qué manda |
|---|---|
| «Venta exitosa» directa (`register_sale`) | El monto y la fecha que escribió la persona |
| «Venta exitosa» aprobada (`decide_approval` de un `register_sale`) | El monto y la fecha que pidió el asesor |
| «Registrar venta manual» y su carga masiva, directas (`manual_sale`) | Cada fila guardada, con su monto, fecha, lugar del cierre, nombre y celular |
| Venta manual aprobada (`decide_approval` de un `manual_sale`) | Lo mismo, al aprobar |

Reglas:

- **Nunca deshace ni bloquea la venta.** Si el envío falla, queda en `cw.meta_capi_events` (`status='error'`) y en la
  fila, con `meta_capi_attempts + 1`. El estado depende de si Meta contestó:
  - **Rechazo confirmado** (Meta contestó con un error, `MetaCapiError`): `error_meta`. Lo reintenta el barrido **solo
    si el negocio tiene `sweeper_enabled`**.
  - **Sin respuesta clara** (se cortó la red, la respuesta no se pudo leer o Meta contestó 200 sin contar eventos): el
    evento pudo haber entrado. Queda `error_internal`, que el barrido no reencola, con el motivo «No se pudo confirmar si
    Meta recibió la venta; no se reenvía sola para no contarla dos veces». Reenviarlo a ciegas contaría dos veces la venta.
- **No sale nada** en prueba gratuita, sin automatización permitida, con Meta CAPI apagado, sin conjunto de datos o sin
  token. Son las mismas reglas que la cita y el bot.
- **Sin duplicados.** Meta no deduplica los eventos de mensajería, así que la deduplicación es nuestra: el `event_id` es
  el mismo de siempre (`sale_<conversación>_<día>`, `buildEventId`), y uno que ya salió con éxito (`status='success'`,
  `test_mode=false`) no se vuelve a mandar. Por eso aprobar dos veces o subir el mismo Excel otra vez no duplica.
  Además, la fila queda marcada `meta_capi_sale_status='sent'`, que el barrido respeta.
- **Un lote es una llamada.** Las ventas se agrupan por conjunto de datos y salen en tandas de hasta 500
  (`META_EVENTS_PER_REQUEST`; Meta acepta 1.000).
  - Si Meta **rechaza la llamada** (un evento inválido tumba el lote entero), nada entró, así que se reintenta evento
    por evento para que uno malo no se lleve a los demás.
  - Si la llamada **falla sin respuesta clara**, no se reenvía nada: todo el lote queda `error_internal`.
  - Si Meta **contesta 200** aunque cuente menos eventos, no se reenvía nada: no se sabe cuáles entraron y reenviar
    duplicaría. Queda un `console.error`.
- **La misma persona en dos fechas son dos ventas.** El `event_id` lleva la fecha, así que en un Excel con dos ventas
  del mismo cliente (la misma fila sintética) salen las dos. La fila de la conversación guarda un solo estado: el de la
  última venta de la tanda, que es la que la fila tiene escrita.
- **Evento demasiado viejo** (subcódigo `2804003`, más de 7 días): queda `skipped_too_old` y no gasta un intento.
- **Con qué datos se busca a la persona** (`resolveConversationLeadIdentity`, `_shared/meta-capi-payload.ts`, la misma
  regla en el barrido): primero los de la venta (una fila de Excel). Si no los trae, se usan los de la conversación:
  - el nombre y el teléfono del contacto en Chatwoot (`meta.sender`) y, si faltan, los atributos `nombre_completo` y
    `celular`;
  - el correo del atributo `correo` y, si falta, el del contacto.

  Es el mismo orden que usaba la pantalla (`getLeadName`, `getLeadEmail`, `getRawLeadPhone`). Hace falta porque el
  webhook de Chatwoot llena esas tres columnas **solo desde los atributos personalizados**. Antes, un contacto sin
  atributos quedaba `skipped_no_match` aunque Chatwoot tuviera su teléfono (revisión de Codex en el PR #145).
- **Una sola inserción** del registro por llamada, y las marcas de la fila de 5 en 5.
- **Las ventas manuales tienen fila.** `cw.save_manual_sale_v2` escribe en `cw.conversations_current_v2` una fila con
  id negativo determinista, así que también se marcan. No tienen clic de anuncio, porque ese se busca solo con
  id > 0.
- **El constructor es el mismo** que el del barrido y la pantalla (`buildCapiPayload`), con `origin_system: crm_saas`.
  El único que habla con Meta sigue siendo `meta-capi-transport.ts`.

**Qué ve la persona.** La respuesta trae `metaSale`, un resumen sin datos del cliente
(`sent | already_sent | skipped | failed | inactive`, con los conteos y el motivo). `src/domain/lead/metaSaleNotice.ts`
lo convierte en el aviso y `showToastNotice` (`src/shared/ui/toastNotice.ts`, solo presentación: `shared/` no importa del
dominio) lo muestra. Cada pantalla llama `showToastNotice(describeMetaSaleOutcome(…))`:

- **Sin aviso:** negocio sin Meta CAPI (`inactive`), o la venta ya estaba en Meta (`already_sent`).
- **Salió:** «Venta enviada a Meta.» o «N ventas enviadas a Meta.».
- **Falló:** «La venta se guardó, pero no llegó a Meta. Motivo: …».
- **Omitida:** por ejemplo, sin datos de match o demasiado vieja.

Lo muestran Conversaciones y Seguimiento (en sus hooks de acciones), la venta manual, la carga masiva (un aviso con las
tandas juntas, `mergeMetaSaleOutcomes`) y Aprobaciones al aprobar.

**Lo que no cambió:**

- `chatwoot-proxy` `register_sale` (una etiqueta `venta_exitosa` puesta por el proxy) no manda el evento al instante:
  en ese momento no hay monto ni fecha, y ninguna pantalla lo usa hoy (la etiqueta es intocable en `labelPolicy`). La
  recoge el barrido si está encendido.
- La cita marcada a mano sigue saliendo desde la pantalla (`meta-capi` `send_event`).
- El bot sigue por `meta-capi-bot`.

**En pruebas** el evento sale como real, salvo que se cargue `META_TEST_EVENT_CODE` en las funciones de pruebas (§1 bis).
Entonces `test_mode=true` en el registro, y ese envío no cuenta como «ya enviado» para la deduplicación de producción.

Guarda: `tests/features/metaCapiSaleServer.test.mjs`. Comprueba:

- que los cuatro caminos llaman a `reportSalesToMeta`;
- que ninguna pantalla manda `eventKind: 'sale'`;
- que un lote es una llamada;
- que no sale nada en prueba gratuita ni con CAPI apagado;
- que no se manda dos veces;
- el reintento uno por uno, solo ante un rechazo confirmado;
- que una falla sin respuesta clara no se reenvía (`error_internal`), ni aquí ni en el barrido;
- que la misma persona en dos fechas son dos ventas;
- que sin atributos personalizados el nombre, teléfono y correo del contacto en Chatwoot hacen el match, en el servidor
  y en el barrido;
- que con 200 no reenvía;
- que nunca lanza;
- los textos del aviso.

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

## 6. El panel de prueba, y rotar un token

### 6.1 «Enviar un evento de prueba» (`meta/MetaCapiTestPanel.tsx`)

Acordeón propio al final de la pestaña, con **dos escenarios**:

| Escenario | A qué conjunto va |
|---|---|
| **«Conjunto principal — sin anuncio de WhatsApp»** (primero, el habitual) | El conjunto web. Es el destino de la web, Instagram, Messenger, TikTok, Telegram, **WhatsApp orgánico** y las ventas manuales |
| **«WhatsApp con anuncio»** | El conjunto de mensajería. **Sale deshabilitado mientras no haya WABA guardado**, con el texto «Próximamente: conecta WhatsApp y guarda tu cuenta de WhatsApp Business arriba» (decisión del dueño: «si un negocio no conecta el WABA pues solo funciona WhatsApp sin anuncio y las otras redes sociales») |

Otras reglas del panel:

- Selector **Cita agendada / Venta exitosa** (con monto en USD para la venta), que antes no existía: solo se podía probar la cita.
- El **código de evento de prueba se pide aquí**, uno por destino, y es el del conjunto que recibe la prueba. No se guarda.
- **«WhatsApp con anuncio» lleva un aviso:** Meta solo acepta un clic de anuncio (`ctwa_clid`) de hace **menos de 7 días**; si la prueba falla, lo más probable es que el clic sea más viejo, inventado o de otro número. El aviso está en la descripción del escenario y bajo el campo del clic.
- **El teléfono se normaliza en el servidor** (`normalizePhone`, `_shared/meta-capi-payload.ts`): se queda solo con los dígitos, así que `+593 98 026 7511`, `+49 151 2345678` o `(593) 98-026-7511` valen igual, y el prefijo de marcación `00` (`00593…`, `0049…`) se descarta. El local `098…` de Ecuador recibe el 593. Ningún cliente (pantalla, n8n, importación) tiene que limpiarlo. Prueba: `tests/features/metaAdAccountDatasets.test.mjs`.
- Valores por defecto: **fecha = hoy** y **hora = la hora actual** en Guayaquil. Antes la hora era un `15:00:00` fijo.
- **«Ver parámetros» solo con `isAdminViewingAs`** (`useAuth()`): el volcado del payload es para Simplia. El negocio ve solo «Enviar prueba» y la respuesta de Meta, con su texto literal (§2 quinquies).
- **«Consultar ctwa_clid» (2026-12-15)**, junto al campo «Clic del anuncio» de «WhatsApp con anuncio»: abre un diálogo (`meta/AdClickPickerDialog.tsx`) con las conversaciones de WhatsApp del negocio que llegaron desde un anuncio, **de la más reciente a la más antigua**. Cada fila trae nombre, teléfono, el `ctwa_clid` recortado y «hace N días» (más «Usar este clic», que llena el campo, y «Ver información del lead»). Filtros: «Últimos 7 días» / «Todos», rango de fechas (Desde / Hasta, el día completo) y búsqueda por nombre (sin tildes) o teléfono (solo dígitos); 20 por página contra el servidor, y cualquier filtro vuelve a la página 1. **«Ver información del lead» navega dentro de la app** a `/?tab=chats&view=<atender|historial>&conversation=<id>` (el Listado va sin `view`): la pestaña es donde está ese lead (`leads_to_attend` → «atender», si no `lead_history` → «historial», si no el Listado; si salió y volvió a entrar a la bandeja gana «atender»). Nunca abre Chatwoot.
  - **Acción `list_ad_clicks` de `meta-capi`** (misma restricción que configurar CAPI: propietario, administrador y Simplia; solo lectura, sin candado de prueba). Entrada `{ search?, sinceDays?: 7 | null, from?, to?, limit (máx 20), offset }`; salida `{ total, truncated, items: [{ conversationId, name, phone, ctwaClid, clickedAt, daysAgo, view }] }`. Reglas puras en `_shared/meta-ad-click-list.ts`; el negocio sale de la sesión, nunca del `account_id`, y ningún log lleva un `ctwa_clid` ni un teléfono.
  - **El momento del clic es el del primer mensaje de la conversación con `referral.ctwa_clid`**: no se guarda aparte, así que es el instante en que la persona entró por el anuncio, no el de su último mensaje. `daysAgo` son días completos de 24 h en UTC desde ese instante (no dependen del huso del negocio).
  - **Lectura:** una fila por conversación, colapsada en la función a partir de `cw.messages_v2` (hasta 15 000 mensajes con clic, los más recientes; `truncated` avisa si hay más) y unida a `cw.conversations_current_v2` + `cw.contacts_current_v2` para nombre, teléfono y canal (se descarta solo lo que se sabe que no es WhatsApp). Tope de 3 000 conversaciones por consulta. El índice parcial `messages_v2_ad_click_idx` (migración `20261215130000`, predicado = el filtro que arma PostgREST) evita recorrer todos los mensajes del negocio; también acelera `readLatestAdClick`. **Pendiente de aplicar la migración y desplegar `meta-capi`.**
  - Guarda: `tests/features/metaAdClickPicker.test.mjs`.
- Cada pulsación usa un `event_id` nuevo, para que repetir la prueba no reutilice el identificador del ensayo anterior. Los eventos comerciales reales conservan su ID determinista, para que el dashboard y el barrido dedupliquen.

Dónde buscar la prueba en Meta: el escenario principal sale con `action_source: website`, así que está en **Eventos de prueba → Sitio web** con **Eventos estándar** habilitado. El de WhatsApp sale como `business_messaging` y está en **Mensajería → WhatsApp**, y **exige un `ctwa_clid` real**: Meta rechaza un clic inventado con el subcódigo 2804087.

### 6.2 Rotar el token

1. Generar el token nuevo en Meta (no revocar el viejo todavía).
2. `/integraciones?tab=meta` → **«Tu conexión con Meta»** → pegar el token nuevo → **Verificar conexión** → Guardar. Una sola vez: queda para las dos integraciones. Dejar el campo vacío **conserva** el token guardado.
3. Verificar: Ads → que Tendencias cargue campañas; CAPI → «Enviar un evento de prueba» con un código de Events Manager.
4. Recién entonces revocar el viejo en Meta.

«Revocar» borra los dos secretos del Vault y deja CAPI en `enabled = false`. No borra la configuración: basta con guardar un token nuevo para reactivarlo.

## 7. Archivos

| Qué | Dónde |
|---|---|
| Pestaña y tarjetas | `src/features/integrations/ui/MetaIntegrationsTab.tsx`, `MetaCredentialCard.tsx`, `MetaAdsConfigCard.tsx`, `MetaCapiConfigCard.tsx`, `meta/MetaCapiDestinationsSection.tsx`, `meta/MetaCapiAdAccountDatasets.tsx`, `meta/MetaCapiTestPanel.tsx` |
| Pestañas de la página | `src/features/integrations/model/integrationsTabs.ts` (+ `tests/features/integrationsTabs.test.mjs`) |
| Tipos y validación puros | `src/domain/meta/metaAdsConfig.ts`, `src/domain/meta/metaCapiConfig.ts`, `src/domain/meta/metaEventSourceUrl.ts`, `src/domain/meta/metaGraphVersion.ts`, `src/domain/meta/metaPermissions.ts` |
| Ayuda de permisos | `src/components/meta/MetaPermissionsInfo.tsx` |
| Hooks compartidos | `src/hooks/useMetaAdsCampaignConfig.ts`, `src/hooks/useMetaCapiConfig.ts` |
| Clientes | `src/infrastructure/supabase/MetaAdsInsightsClient.ts`, `MetaCapiClient.ts` |
| La venta, desde el servidor | `supabase/functions/_shared/meta-capi-sale.ts` (lo llama `lead-workflow-api`), `src/domain/lead/metaSaleNotice.ts`, `src/shared/ui/toastNotice.ts` — ver §4ter |
| Informe (solo lectura) | `src/features/meta-ads/components/MetaCampaignInsightsTable.tsx` |
| Ayuda del campo de WhatsApp | `src/components/meta/MetaWhatsAppAttributionInfo.tsx` (idéntico en los 4 repos del CRM) |
| Selector de clics | `src/features/integrations/ui/meta/AdClickPickerDialog.tsx`, `src/domain/meta/adClickPicker.ts`, `_shared/meta-ad-click-list.ts` |
| `campana` desde el anuncio (§11) | `src/domain/meta/campaignFromReferral.ts` ↔ `_shared/campaign-from-referral.ts`, `_shared/campaign-from-ad.ts`, llamado desde `chatwoot-label-webhook` |
| Backend | `supabase/functions/meta-campaign-insights/`, `meta-capi/`, `meta-capi-bot/`, `meta-capi-sweeper/`, `organization-integrations-api/`, `_shared/meta-event-source-url.ts`, `_shared/meta-capi-payload.ts`, `_shared/meta-capi-transport.ts`, `_shared/meta-capi-errors.ts`, `_shared/meta-credential.ts`, `_shared/meta-graph-version.ts`, `_shared/meta-token-check.ts`, `_shared/plan-tier.ts`, `_shared/meta-secrets.ts` |
| Pruebas | `tests/features/metaCapiPayload.test.mjs`, `metaGraphVersionParity.test.mjs`, `metaTokenScopes.test.mjs`, `metaAdAccountDatasets.test.mjs`, `metaAdClickPicker.test.mjs`, `campaignFromReferral.test.mjs` (`npm run test:features`) |
| Guías del negocio | `GUIA_META_ADS.html` (crear la app y el token), `GUIA_META_CAPI.html` (el conjunto principal), `GUIA_META_ADS_MANAGER.html` (leer los resultados), `GUIA_META_WHATSAPP_ANUNCIO.html` (atribución de WhatsApp) |
| Material de origen (v9) | [`fuentes_meta_v9/`](fuentes_meta_v9/README.md) — los manuales del dueño y los subtítulos de las 5 videoguías. **Es la fuente, no el runbook**: si contradicen esto, manda esto |
| Gate de n8n | `scripts/n8n_add_meta_capi_gate.mjs`, reglas en `scripts/verify-n8n.mjs` |

---

## 8. Envío automático desde la base (`meta-capi-sweeper`)

Hasta octubre de 2026 el evento solo salía si una persona hacía clic en el dashboard. Las etiquetas de venta y cita las ponen también el bot, n8n, los agentes en Chatwoot y la sincronización nocturna, así que la mayoría de las conversiones nunca llegaba a Meta (medición del 5-oct-2026: Quski Oro, 0 eventos enviados contra 8.877 conversaciones).

Ahora el estado vive en la base. `cw.conversations_current_v2` lleva, por conversación y por tipo de conversión, `meta_capi_<sale|appt|lead>_status`, su `sent_at`, su `event_id`, más `meta_capi_attempts` y `meta_capi_last_error`. La Edge Function `meta-capi-sweeper` las barre en lotes de 50, ordenadas por fecha del negocio, con `try/catch` por fila.

| Estado | Significado |
|---|---|
| `sent` | Meta lo aceptó |
| `sent_browser` | ya se envió desde el dashboard; no se duplica |
| `error_meta` | Meta lo rechazó, o algo falló antes de enviarlo (leer la base, armar el evento): se reintenta hasta `meta_capi_attempts = 5` |
| `error_internal` | sin respuesta clara de Meta (red cortada, 200 sin eventos, o falló guardar el estado después de enviar): **no se reintenta solo**, porque el evento pudo haber entrado y Meta no deduplica la mensajería |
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

### Asociación con la cuenta publicitaria («Conjuntos en tu cuenta publicitaria»)

Un conjunto puede recibir eventos y aun así no servirle a Meta para optimizar, si no está **conectado a la cuenta publicitaria**. Desde 2026-12-14 hay una **sección propia dentro de Meta Conversions API** (`meta/MetaCapiAdAccountDatasets.tsx`, antes un botón «Verificar en Meta» que no se entendía) con tres cosas:

1. **Comprobar** (`verify_dataset_assignment`): lee de Meta `GET /act_{id}/adspixels` (**todos los conjuntos de la cuenta publicitaria** conectada en Meta Ads Insights, solo informativo) y los `shared_accounts` de cada uno de los dos conjuntos de Simplia Leads. `mergeDatasetAssignments` (`_shared/meta-capi-transport.ts`) da por asociado un conjunto si **cualquiera** de las dos lecturas lo ve, y si Meta no contestó dice «no se pudo verificar» con el motivo, nunca «sin asociar» por un fallo nuestro. La lista marca cuál es «De Simplia Leads» y cuál es un «Event Data de WhatsApp» (el nombre del conjunto de WhatsApp en Meta termina en «Event Data»).
2. **Asociar con un clic** (`assign_dataset_to_ad_account`, llaves `principal` o `whatsapp`, nunca un id escrito por el navegador): llama a `assignDatasetToAdAccount`, guarda el resultado en el caché `dataset_assignment` y vuelve a consultar. Entra al gate de plan (en prueba, 403 salvo Simplia).
3. **Si Meta no lo permite** (falta `business_management`/`ads_management` o el usuario del sistema no tiene el conjunto asignado), la pantalla muestra el error literal de Meta y el botón a la guía con el video `meta-asociar-dataset`.

**Qué cuenta publicitaria usa y cómo encuentra el portafolio (2026-12-15).** Comprobar y asociar usan **siempre** el ID de cuenta publicitaria guardado en Meta Ads Insights (`readAdAccountId`); sin él responden «Primero guarda tu ID de cuenta publicitaria en Meta Ads Insights» y la pantalla lo avisa antes del clic. Meta exige el portafolio dueño del conjunto (`business`) para leer y cambiar `shared_accounts`, y el campo `owner_business` del conjunto **viene vacío** en un conjunto creado a mano en Events Manager con un token de usuario del sistema: ahí fallaba «no se pudo saber a qué portafolio pertenece». `resolveDatasetOwner` lo busca en este orden y se queda con el primero que conteste: `owner_business` del conjunto → `business` de la cuenta publicitaria (`act_X?fields=business{id,name}`; lo normal es el mismo portafolio) → `me/businesses` **solo si el token ve uno único** (con varios no se adivina). Si ninguno contesta, no asocia a ciegas: el error trae lo que dijo Meta y pide `business_management` y el conjunto asignado al usuario del sistema con acceso total. La pantalla muestra por cada conjunto **nombre · ID · portafolio** (`describeDataset`), y la lista de la cuenta (`adspixels?fields=id,name,owner_business{id,name}`, con reintento solo id+nombre) también el portafolio. **El rechazo de Meta al asociar se muestra literal (2026-12-15).** Hasta esa fecha, cualquier respuesta que contuviera «permission» se explicaba como «falta el permiso ads_management», aunque el token lo tuviera (un token con los 6 permisos seguía recibiendo ese texto): era una adivinanza, no un diagnóstico. Ahora `explainAssignmentFailure` (`_shared/meta-capi-transport.ts`) pone primero lo que dijo Meta (`error_user_title`/`error_user_msg` o `error.message`, con subcódigo y `fbtrace_id`), después lo que el token REALMENTE tiene (`readTokenGrants` → `debug_token`: scopes y activos a los que está atado cada uno) y solo entonces qué revisar. Si falta `ads_management` o `business_management` lo dice; si los tiene dice que el problema no es el token y pide revisar los activos del usuario del sistema (conjunto con acceso total, cuenta publicitaria con control total, mismo portafolio); si un permiso está atado a otros activos, lo avisa. Además deja un `console.error` en los logs de la función con el cuerpo de Meta (sin token). Con el token ilegible no afirma nada.

**«Ajustes avanzados»** (event_name, source, channel, appointment_status, action_source, client_user_agent) es un **botón solo de Simplia** (`isAdminViewingAs`), igual que «Ver parámetros»: el negocio, con cualquier rol, no lo ve. Los valores siguen viajando en el formulario y guardar no los pierde. Guarda: `metaCapiAdvancedGate.test.mjs`.

**No verificado contra Meta real:** las pruebas usan un Meta falso (`metaAdAccountDatasets.test.mjs`); si Meta niega los tres caminos, la única salida es la ruta manual de abajo.

La ruta manual en Meta sigue siendo: **Configuración del negocio → Orígenes de datos → Conjuntos de datos y píxeles → tu conjunto → Conectar activos → tu cuenta publicitaria**, y después **Usuarios del sistema → Asignar activos → Conjuntos de datos con control total** (es lo que enseña la guía `meta-asociar-dataset`).

**Mirar no crea nada:** `ensureChannelDataset` sigue disparándose solo al guardar un WABA, nunca al abrir una guía ni al verificar.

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

Desde el 2026-12-14 **el escenario lo elige la persona** (§6.1): el principal va al `dataset_id` web, el de WhatsApp al `messaging_dataset_id`. Antes el botón iba siempre al conjunto web aunque el campo Canal dijera `whatsapp`, y eso se leía como un fallo.

Cada destino se comprueba en su sitio y **con el código de prueba de ese conjunto**: el principal en **Eventos de prueba → Sitio web**, el de WhatsApp en **Mensajería → WhatsApp**.

Para comprobar el recorrido de anuncios de WhatsApp hace falta una conversación real que haya llegado desde uno y conserve `ctwa_clid` en el `referral` del mensaje. Un evento comercial posterior de esa conversación usa `messaging_dataset_id`, `QualifiedLead`/`Purchase`, `business_messaging` y `messaging_channel=whatsapp`. **El código de prueba no reemplaza el clic:** un `ctwa_clid` inventado o de otro número se rechaza con el subcódigo 2804087. El panel deja pegar un clic a mano porque hay un cliente real con anuncios de clic a WhatsApp con el que se va a probar; si se deja vacío, usa el último clic real de las conversaciones del negocio. Los tests locales comprueban la selección de ruta y el transporte; no certifican que Meta vaya a aceptar cada clic o activo.

**Incidente del 12-10-2026:** el intento sintético al conjunto WABA recibió Graph 100/2804069, cuyo texto pidió `page_id`; al agregar `page_id` solo para diagnóstico, Meta pidió `ctwa_clid` (2804071). Con un `ctwa_clid` real guardado en una conversación, sin `page_id`, el rechazo cambió a 2804110: restricción regional del usuario o activo. Esto demuestra que el fallo inicial del botón era el clic ausente y **no prueba que debamos volver a pedir ID de página al negocio**. La restricción regional de ese clic concreto es una decisión de Meta; no se soluciona alterando el token ni inventando un `ctwa_clid`. El conjunto web y el WABA son distintos; la captura de Events Manager mostraba seleccionado el web. Los errores conocidos se traducen ahora a mensajes concretos y un HTTP 200 con `events_received: 0` se trata como fallo.

La ayuda del campo (el botón ⓘ) vive en `src/components/meta/MetaWhatsAppAttributionInfo.tsx` y es **el mismo texto en los cuatro despliegues del CRM**, para que Soporte explique una sola cosa: para qué sirve, con un ejemplo; de dónde se copia el número; y qué hacer si al token le falta un permiso. **Nombra los 6 permisos del paquete completo** (antes solo 3) y manda a pegar el token nuevo en «Tu conexión con Meta».

---

**Cualquier llamada nueva a estas funciones debe resolver `accountId` con `requireChatwootAccountId()`** (`src/lib/chatwootRuntimeConfig.ts`), nunca `getChatwootAccountId() ?? undefined`: ese patrón dejó pasar un `null` como `account_id = 0` y corrompió la configuración de un negocio real. Ver el gotcha en `CLAUDE.md`.

## 10. Guías separadas: qué botón abre cuál (2026-12-14)

Decisión del dueño: una guía por tarea, no una sola larga por tarjeta. Son **17 guías** en la app (`INTEGRATION_GUIDE_IDS`). **Todo acceso a una guía es un botón** (`IntegrationGuideButton`, `variant="outline"` por defecto), nunca un enlace de texto: el dueño no los reconocía como clicables.

| Dónde | Botón | Guía |
|---|---|---|
| Tu conexión con Meta, acordeón «Antes de generar el token» | «Guía paso a paso para crear el token de acceso» | `meta-crear-token` (Loom de crear el token) |
| Tu conexión con Meta, **al final de la tarjeta** | «Ver guía: crear la app en Meta» (sección «¿Meta no te deja agregar un usuario del sistema?») | `meta-crear-app` (Loom de crear la app) |
| Meta Ads Insights | «Ver guía paso a paso para integración de Meta Ads Insights» | `meta-ads` (token y permisos; es la que se quedó) |
| Meta Ads Insights | «Guía para crear una cuenta publicitaria» | `meta-cuenta-publicitaria` (Loom de crear la cuenta) |
| Meta Conversions API | «Guía paso a paso para crear el conjunto de datos de WhatsApp sin anuncio y el resto de redes sociales» | `meta-capi` (Loom de crear el conjunto) |
| Meta Conversions API, destino WhatsApp con anuncio, **arriba del campo WABA** | «Guía: cómo se crea el conjunto de datos de WhatsApp con anuncio» | `meta-whatsapp-anuncio` (sin video, con 3 capturas censuradas) |
| Meta Conversions API, destino WhatsApp con anuncio, **abajo del campo WABA** | «Guía para asociar el conjunto a tu cuenta publicitaria» | `meta-asociar-dataset` (Loom de asociar; sirve para los dos conjuntos) |
| Meta Conversions API, «Conjuntos en tu cuenta publicitaria» | «Guía: asignar el conjunto a la cuenta publicitaria» (y «Ver cómo asociarlo a mano» si falla) | `meta-asociar-dataset` |
| Meta Conversions API, **al final** | «Ver guía: medir en Ads Manager» | `meta-ads-manager` |
| Canales → WhatsApp | «Ver guía paso a paso» y «Ver guía para cambiar el nombre y la foto del WhatsApp» | `whatsapp` y `whatsapp-nombre-foto` (`extraGuidesForChannel`) |

**«Tu conexión con Meta» explica el orden antes de pedir el token** (acordeón, abierto mientras no hay token). Pasos previos, en este orden: **1. la app de Meta ya creada** (obligatoria; no depende de WhatsApp), 2. el WhatsApp conectado en Canales, 3. la cuenta publicitaria, 4. los dos conjuntos de datos. Solo al final se genera **un** token con los **6 permisos** (`ads_management`, `ads_read`, `business_management`, `whatsapp_business_management`, `whatsapp_business_manage_events`, `whatsapp_business_messaging`). Ningún otro: ni `read_insights`, ni `manage_app_solution`, ni el de «Reading sites». El validador del servidor sigue aceptando los paquetes 1/3/6 (§2 quater); la guía manda marcar los 6 para no regenerar el token. Los 6 **activos** que se asignan al usuario del sistema (app, cuenta publicitaria, los dos conjuntos, cuenta de WhatsApp y cuenta de mensajería) los explica `meta-crear-token`; faltar uno se corrige con «Asignar activos», sin regenerar el token (solo se regenera si faltó la app o los permisos).

**Dónde sale el ID del WABA:** Meta Business Suite → Configuración → Cuentas → **Cuentas de mensajería (Messaging accounts)** → la cuenta → bajo su nombre. Puede salir sin nombre («none») o con el número: se confirma en la pestaña «Cuentas de WhatsApp». Al guardarlo, SimpliaLeads crea el conjunto, cuyo nombre en Meta **siempre termina en «Event Data»**. Si no aparece en Events Manager, el selector de arriba a la derecha debe estar en el **portafolio general**, no en una cuenta publicitaria (con una cuenta elegida solo se ven los conjuntos ya asociados a ella).

**Capturas censuradas en el repositorio** (público): `public/guias-imagenes/` (`meta-messaging-accounts.png`, `meta-datasets-portafolio.png`, `meta-datasets-cuenta-publicitaria.png`). Tienen tapados los nombres de portafolios y cuentas publicitarias, los IDs de datasets, Page/Instagram ID, y el teléfono y el ID del WABA salvo las últimas cifras. Se sirven desde el propio sitio y no desde R2: `media.ts` acepta rutas `/guias-imagenes/…` solo si están declaradas en `LOCAL_GUIDE_IMAGES` (con su tamaño), y `integrationGuidesContent.test.mjs` exige que cada una exista y que no haya archivos sin declarar. **Una captura nueva se censura antes de copiarla aquí**; nunca se versiona una con datos reales.

## 11. De qué anuncio y de qué campaña vino cada lead (2026-12-15; atribución 2026-12-26)

Dos pedidos del dueño:
- **2026-12-15:** que el asistente llene solo el atributo `campana` del contacto cuando la persona entra por un anuncio, **con el nombre de campaña que se pueda averiguar**, sin que nadie lo escriba (antes lo llenaban solo la importación o una persona).
- **2026-12-26:** que la columna «Campaña» de Conversaciones y Seguimiento, y su filtro, salgan **solo del anuncio**, y que cada campaña se pueda cruzar con lo que gastó en Meta Ads. `campana` no sirve para eso: la escribe también una persona o la importación, y solo guarda el nombre.

Por eso hay dos salidas del mismo dato: el atributo `campana` (para n8n, reportes y exportaciones, como siempre) y la tabla **`public.lead_ad_attributions`** (para la app).

**Cómo funciona** (sin modelo; `chatwoot-label-webhook` → `_shared/campaign-from-ad.ts`):

1. Llega un mensaje **entrante** (`message_created`) con `content_attributes.referral` de un anuncio (`readAdReferral`).
2. **La atribución se escribe siempre**, aunque `campana` ya tenga valor: `record_lead_ad_attribution` (solo `service_role`) guarda una fila por conversación con `ad_id`, `campaign_id`, `campaign_name`, `name_source` (`graph`, `headline` o `source_id`), el canal y `first_seen_at`/`last_seen_at`. **Se queda el primer anuncio** (primer contacto): un anuncio posterior solo mueve `last_seen_at`. Lo único que mejora después es el nombre del mismo anuncio: un id se cambia por el título, y un título o un id por el nombre de Graph con su `campaign_id`. Si la escritura falla, se registra en el log sin ids y no frena nada.
3. **`campana`, igual que antes:** se relee el contacto en Chatwoot con el token del negocio (el payload puede ir un mensaje atrás) y se vuelve a comprobar: **un valor humano o de importación nunca se pisa**. Como la escritura solo ocurre con `campana` vacía, el atributo se llena **una sola vez** por contacto.
4. **Graph se consulta una sola vez por mensaje**, y solo si hace falta (para la atribución o para `campana`). El nombre sale, en este orden, de: **la campaña que devuelve Graph** (`GET /{ad-id}?fields=campaign{id,name}`; el id de campaña se valida como número de 5 a 25 dígitos), permiso `ads_read`, con la credencial compartida de Meta del negocio, `readSharedMetaCredential`, versión de `meta-graph-version.ts`, token en el encabezado) → **el título del anuncio** (`headline` / `ads_context_data.ad_title`) → **el id** que trae el referral. Sin token de Meta, con un token sin permiso, un anuncio de otra cuenta, un error de red o un tiempo agotado cae al siguiente escalón: nunca bloquea nada.
5. Escribe `PUT /contacts/{id}` con `custom_attributes` = los actuales + `campana` (Chatwoot reemplaza o combina según la versión; mandar todos es seguro). El `contact_updated` que Chatwoot dispara lo sincroniza a `cw.conversations_current_v2.campana` y deja el cambio en `conversation_attribute_history`.

La llamada va **al final del webhook y fuera del camino de la respuesta** (`EdgeRuntime.waitUntil`): la sincronización del mensaje y el asistente nunca esperan a Graph. El negocio se resuelve por token + cuenta como todo el webhook (nunca solo por `account_id`). Los `console.*` del módulo solo llevan el estado HTTP o el resultado, nunca tokens ni ids de anuncio, contacto o conversación.

Reglas puras en `src/domain/meta/campaignFromReferral.ts` ↔ `_shared/campaign-from-referral.ts` (copia exacta, `campaignFromReferralParity`). Guardas: `tests/features/campaignFromReferral.test.mjs` y, la tabla y sus funciones en PGlite, `tests/features/bandejasUnreadAdsSql.test.mjs`.

**La tabla en la app** (migración `20261226130000`):
- **Columna «Campaña» y su filtro** en las tres vistas de Conversaciones y en Seguimiento: leen **solo** `lead_ad_attributions` (`lead_ad_attribution_list` → `useLeadAdCampaigns`), pedida por páginas de 1000 con orden fijo: PostgREST recorta a 1000 filas sin avisar, y un negocio con más leads de anuncio vería el resto como «Sin campaña». Sin atribución, «Sin campaña». Ya no se lee `campana`, `utm_campaign` ni `origen` en esas pantallas.
- **Relleno hacia atrás:** la migración copia el `referral` que `cw.messages_v2.content_attributes` ya guardaba (el primer mensaje entrante con anuncio de cada conversación, con las mismas reglas que `readAdReferral`). **Desde SQL no se le pregunta a Graph**, así que esas filas quedan con el título o el id del anuncio y **sin `campaign_id`**: se ven en la columna, pero no entran al cruce con Meta Ads. Se completan solo si el lead vuelve a entrar por un anuncio (Meta manda el `referral` en el primer mensaje de cada entrada).
- **«Qué trajo cada campaña»** (Dashboard → Tendencias, dentro de la tabla de Meta, `CampaignLeadResults`): por cada campaña del rango, el gasto de Meta Ads junto a los leads, citas y ventas que llegaron por sus anuncios, con el costo por lead y por cita. Los conteos salen de `lead_ad_campaign_outcomes(org, desde, hasta)`, con el rango cortado a la medianoche de Guayaquil, la misma zona con la que se pide el gasto (nunca la del navegador): leads con `first_seen_at` en el rango y `campaign_id`, agrupados por `campaign_id`; «citas» son las conversaciones cuya etiqueta actual es `cita_agendada`, `cita_agendada_humano` o `venta_exitosa`, y «ventas», `venta_exitosa`. El gasto se suma por campaña sobre los conjuntos de anuncios (`buildCampaignLeadResults`, `src/domain/meta/leadAdAttribution.ts`), para no contar dos veces los leads de una campaña con varios conjuntos. **«Actualizar»** trae el gasto y vuelve a pedir los conteos (`useLeadAdCampaignOutcomes`), para que el costo por lead nunca mezcle gasto nuevo con conteos viejos. Si la consulta de los conteos falla, la sección lo dice y no muestra ceros: un fallo no es «ningún lead».
- **Retención y borrado:** dato de negocio, nunca se purga por edad (`RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md`, clase E); cuelga de `cw.conversations_current_v2` con `ON DELETE CASCADE`.

**Qué trae cada canal** (investigado en el código del repositorio y en la documentación pública de Meta y de Chatwoot; no se tuvo acceso a datos reales de Facebook, Instagram ni TikTok):

| Canal | ¿Hay dato? | Qué trae |
|---|---|---|
| **WhatsApp**, clic a WhatsApp desde un anuncio | **Sí, ya está en la base** | `referral` del mensaje: `source_id` (id del **anuncio**), `source_type` (`ad` o `post`), `headline`, `source_url`, `ctwa_clid` y datos de imagen o video. Chatwoot lo guarda tal cual en `content_attributes.referral` (es lo que ya lee Meta CAPI). **No trae el nombre de la campaña**: por eso se le pregunta a Graph con el `source_id`. Si `source_type` es `post`, el id es el de una publicación y no se consulta a Graph (se usa el título). Meta manda el `referral` **solo en el primer mensaje** del anuncio, y desde un anuncio en Estados de WhatsApp no manda `ctwa_clid` |
| **Facebook (Messenger)**, clic a Messenger | **Solo si Chatwoot lo guarda; de serie no** | Meta envía `referral` con `source = ADS`, `type = OPEN_THREAD`, `ad_id` y `ads_context_data` (`ad_title`, `photo_url`, `video_url`, `post_id`, `product_id`). En una conversación nueva llega por `messaging_postbacks`/`messages`; en un hilo que ya existía, por `messaging_referrals`. Chatwoot **de serie no lo guarda** (varios forks lo agregan a `content_attributes.referral`). El código ya lo lee con esa forma; **hasta que el Chatwoot del negocio lo guarde, no hay nada que leer** |
| **Instagram**, clic a mensajes de Instagram | **Igual que Facebook** | Mismo esquema de `referral` que Messenger (confirmado por un fork de Chatwoot que lo prueba con anuncios de Instagram; la página de Meta de `messaging_referrals` no lo aclara). Meta no distingue Instagram de Facebook dentro del `referral`: el canal sale del inbox |
| **TikTok** | **No** | No hay dato de anuncio: ni TikTok ni Chatwoot mandan un `referral` ni un equivalente, y la integración de TikTok de Chatwoot no trae atribución de campaña. `campana` queda vacía y la columna «Campaña» dice «Sin campaña». Para saberlo habría que usar parámetros UTM en el enlace del anuncio, que solo existen en el sitio web |
| **Sitio web** y **Telegram** | No | Sin anuncios de Meta de por medio. El sitio web puede traer UTM en otro camino, fuera de este |

**Hallazgos negativos.** (1) No existe un campo de «nombre de campaña» en ningún `referral`: el `source_id` es del anuncio, nunca de la campaña; sin Graph solo se puede mostrar el título del anuncio. (2) Un enlace `m.me` corto (`source = SHORTLINK`) o un `ref` suelto **no es un anuncio** y no se toma como campaña. (3) Una app propia de Meta que reciba los webhooks directamente para sacar el `ad_id` se descartó por la misma razón que en `CANALES_DE_CHATWOOT.md` (revisión larga de Meta y punto de fallo compartido).

**Hallazgo (2026-12-26).** El plan de ese día suponía que `cw.messages_v2` no guardaba el `referral` y que los leads anteriores quedarían «Sin campaña». No es así: Chatwoot lo guarda en `content_attributes.referral` y la sincronización lo copia, por eso la migración pudo rellenar la tabla.

**Pendiente.** Comprobar con un anuncio real de Facebook e Instagram si el Chatwoot del negocio guarda el `referral`; con un solo anuncio y `SELECT content_attributes->'referral' FROM cw.messages_v2` se sabe. Completar con Graph el `campaign_id` de las filas rellenadas (un barrido de una vez por negocio con Meta conectado), para que entren al cruce. Despliegue: `chatwoot-label-webhook` (la copia de `_shared/` viaja dentro de la función). Los negocios ya aprovisionados conservan la descripción vieja del atributo `campana` en Chatwoot hasta que se reaprovisionen.

## Prueba en vivo y paso a producción (2026-12-15)

Prodeseg Test, en pruebas: se mandaron cuatro eventos y los cuatro llegaron a Meta (WhatsApp sin anuncio: cita agendada y venta exitosa; WhatsApp con anuncio: cita agendada y venta exitosa). La asociación del conjunto a la cuenta publicitaria funcionó con el token completo. Subió a producción el mismo día con la migración `20261214140000` (Graph API v25.0) y las funciones `meta-capi`, `meta-capi-bot`, `meta-capi-sweeper`, `meta-campaign-insights` y `organization-integrations-api`. Los Loom siguen incrustados tal cual; editarlos, censurarlos y subirlos a R2 sigue pendiente.
