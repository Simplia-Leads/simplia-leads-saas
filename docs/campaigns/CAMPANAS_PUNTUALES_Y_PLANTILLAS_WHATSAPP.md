# Campañas puntuales y plantillas de WhatsApp

**Versión:** 1.8
**Fecha:** 2026-12-26
**Estado:** En producción.
- 2026-11-09: migración `20261109190000` y primer latido del worker a las 23:14 UTC, sin errores.
- 2026-11-16: migraciones `20261116120000` (variables con datos del lead) y `20261116150000` (quitar leads a mano), `campaigns-api` v4 y `campaign-dispatch-worker` v2. **Falta la QA en vivo**, que hará el dueño con Prodeseg Test pasado a Chatwoot Cloud con WhatsApp conectado (§9).

## Control del documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-11-09 | Primera versión: ventana abierta (‑24 h), fuera de ventana con plantilla (+24 h), importación de Excel, plantillas de Meta, historial e insights de respuesta. |
| 1.1 | 2026-11-09 | Pestaña «Costos», estimación en el editor y gasto por campaña. Meta cobra los mensajes de servicio desde el 2026-10-01, así que las tandas con ventana abierta por WhatsApp ya no son gratis (§8). Detalle en [`COSTOS_Y_TARIFAS_WHATSAPP.md`](COSTOS_Y_TARIFAS_WHATSAPP.md). |
| 1.2 | 2026-11-11 | Revisión de categoría antes de enviar una plantilla de Utilidad: motivos en vivo y confirmación con el costo si Meta puede pasarla a Marketing (§5). Formulario de WhatsApp Cloud: dónde está cada ID y el error del código 100 (§10). |
| 1.3 | 2026-11-16 | Variables de plantilla (§4.1): fuente «dato del lead» (producto, ciudad, cita, sede), decisión obligatoria si falta el dato (respaldo o no enviarle), cobertura antes de lanzar, y fin del «-» en mensajes con datos vacíos. Migración `20261116120000`. |
| 1.4 | 2026-11-16 | Ver la audiencia de «Leads que ya escribieron» y quitar leads a mano (§4.2). Migración `20261116150000`. |
| 1.5 | 2026-11-20 | Campañas por correo, en el mismo módulo y con las mismas tablas: manual aparte en [`CAMPANAS_POR_CORREO.md`](CAMPANAS_POR_CORREO.md). Arreglo de la importación de Excel: la restricción única `(campaign_id, phone_e164)` ya no es un índice parcial (§6). Migración `20261120120000`. |
| 1.7 | 2026-12-17 | Campañas de asesor (§7 bis): `campaigns.advisor_user_id`, cola `campaign_recipients.advisor_route_*` y asignación de las respuestas a los «Leads por atender» del asesor; `reconcile_campaign_replies` cruza también por correo. Migración `20261217200000` (sin aplicar). |
| 1.8 | 2026-12-26 | «Enviar plantilla» desde la conversación con la ventana de 24 h cerrada (§7 ter): una campaña de un destinatario con `campaigns.origin = 'conversation'`, `start_conversation_template_send` y las acciones `list_conversation_templates` / `send_conversation_template` de `campaigns-api`. Migración `20261226150000` (en pruebas; a producción con «a producción»). |
| 1.6 | 2026-11-24 | `/campanas` en dos niveles: cuatro módulos (Seguimiento automático, WhatsApp y chats, Correo, Historial) con subpestañas dentro de WhatsApp y de Correo; «Costos» pasa a «WhatsApp y chats». Las ocho pestañas en una fila se montaban unas sobre otras. `?tab=` no cambió (§1). |

## 1. Qué es

`/campanas` se navega en dos niveles. Arriba hay cuatro módulos; «WhatsApp y chats» y «Correo» tienen subpestañas debajo. Antes eran ocho pestañas en una sola fila, y en pantallas normales los textos se montaban unos sobre otros.

`?tab=` guarda la subpestaña, no el módulo, así que los enlaces de siempre siguen abriendo lo mismo. `?tab=whatsapp` abre la primera subpestaña de su módulo, y un valor desconocido cae a «Seguimiento automático». Al volver a un módulo se abre la última subpestaña que se vio. Fuente única: `src/features/campaigns/model/campaignsTabs.ts`, probada en `tests/features/campaignsTabs.test.mjs`.

| Módulo | Subpestaña | `tab` | Qué hace |
|---|---|---|---|
| Seguimiento automático | — | `seguimiento` | Recordatorios automáticos al lead que dejó de responder. Manual aparte: [`CAMPANAS_DE_SEGUIMIENTO.md`](CAMPANAS_DE_SEGUIMIENTO.md). |
| WhatsApp y chats | Ventana abierta (‑24 h) | `ventana` | Contador en vivo de quién tiene la ventana abierta y tandas de texto libre por Chatwoot (WhatsApp, Instagram, Facebook, TikTok y Telegram). |
| WhatsApp y chats | Fuera de ventana (+24 h) | `plantilla` | Campañas con plantilla aprobada de WhatsApp, a leads que ya escribieron o a una lista de Excel. Lista «No contactar». |
| WhatsApp y chats | Plantillas de WhatsApp | `plantillas` | Cuenta de WhatsApp Cloud del negocio y plantillas de Meta: crear, editar, eliminar, ver estado y categoría. |
| WhatsApp y chats | Costos | `costos` | Gasto estimado de WhatsApp: lo gastado y lo que falta, con filtros de fechas, país, categoría, tipo y campaña, más las tarifas vigentes. Manual aparte: [`COSTOS_Y_TARIFAS_WHATSAPP.md`](COSTOS_Y_TARIFAS_WHATSAPP.md). |
| Correo | Campañas / Plantillas | `correo`, `plantillas-correo` | Manual aparte: [`CAMPANAS_POR_CORREO.md`](CAMPANAS_POR_CORREO.md). |
| Historial | — | `historial` | Todas las campañas de los dos canales: activas, pausadas, borradores, terminadas y eliminadas, con su detalle y un filtro por canal. |

### Ventana por canal

Fuente única: `src/domain/campaigns/channelWindows.ts`, con espejo SQL (`campaign_channel_kind`, `campaign_channel_window_hours`, `campaign_channel_supports_window`) y prueba de paridad.

| Canal | Dentro de ventana | Fuera de ventana |
|---|---|---|
| WhatsApp | Texto libre, < 24 h | Solo plantilla aprobada |
| Instagram | Texto libre, < 24 h | Bloqueado para campañas |
| Facebook | Texto libre, < 24 h | Bloqueado para campañas |
| TikTok | Texto libre, < 48 h | Bloqueado |
| Telegram | Texto libre | No caduca |
| Sitio web | No admite campañas: el widget solo entrega cuando el visitante vuelve | — |

El reloj corre desde el último mensaje **entrante** del lead (`cw.messages_v2`, `message_direction = 'incoming'`, no privado). Lo que escribe el asistente o un asesor no reabre la ventana.

## 2. Arquitectura

**Postgres decide, un worker en código envía.** Es la misma regla que el seguimiento automático, pero el envío no está en n8n.

```
UI (/campanas) ──lee──► PostgREST (RLS can_access_organization_data)
      │
      └──escribe──► campaigns-api (rol, plan, transiciones, límites, Graph API de plantillas)
                         │
                         ▼
             campaigns / campaign_recipients (tandas con scheduled_for)
                         │
pg_cron 4-59/5 ──► campaign-dispatch-worker
                         ├─ claim_campaign_recipients()  ← decide qué sale
                         ├─ ventana  → POST Chatwoot /conversations/{id}/messages
                         ├─ plantilla → POST Graph /{phone_number_id}/messages + nota privada en Chatwoot
                         ├─ refresca plantillas PENDING (cada 10 min por plantilla)
                         ├─ reconcile_campaign_replies() ← ¿respondió?
                         └─ complete_finished_campaigns()
```

### Por qué no n8n (decisión 2026-11-09)

- El flujo de seguimiento (`ATNXwyxqaiQCwUWG`) atiende a todos los negocios en un solo flujo, porque cada ítem trae su propia URL y token de Chatwoot. Su techo no es el número de negocios sino el rendimiento: `claim_due_followups(200)` cada 5 min da unos **2 400 mensajes por hora en total**.
- n8n corre en un VPS de 2 vCPU y 4 GB, compartido con los cinco Chatwoot de prueba y con el bot conversacional ([capacidad](../architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md)). Una tanda de miles de mensajes competiría con el bot, que es lo que cobra.
- En código, el envío queda cubierto por `deno check`, por pruebas y por el latido de cron, sin sumar carga al servidor de n8n.
- Del flujo de referencia `yeu4xXiGq8bFwopH` (recordatorios por plantilla de otro proyecto) se tomó el cuerpo `type: template` con `components.body.parameters`, y la idea de registrar la entrega antes de enviar y marcarla `sent`/`error` con el `messages[0].id`.

### Por qué las plantillas salen por Graph y no por Chatwoot

El SaaS no debe depender de Chatwoot para el registro. La plantilla se envía con el token del negocio y queda en `campaign_recipients`. Si el número ya tiene conversación en Chatwoot, el worker deja una **nota privada** con el texto enviado, para que el asesor tenga contexto. Cuando la persona responde, la conversación nace o sigue en Chatwoot como siempre.

## 3. Datos

Migración `20261109190000_campaigns_window_and_templates.sql`. Todas las tablas tienen `organization_id` con `on delete cascade`, así que `purge_organization_data` las borra solas. La UI solo tiene `select` (RLS `can_access_organization_data`); escribe únicamente `service_role`, por `campaigns-api` o por el worker.

| Tabla | Para qué |
|---|---|
| `organization_whatsapp_cloud_accounts` | Phone Number ID, WABA, número y nombre verificado. El **token** va en Vault (`organization_integration_secrets`, clave `whatsapp_cloud_access_token`). |
| `whatsapp_templates` | Copia local de cada plantilla: estado de Meta, categoría pedida (`category_requested`) y asignada (`category`), motivo de rechazo, componentes, variables con ejemplo y `origin` (`simplialeads` o `meta`). Borrado lógico (`deleted_at`). |
| `campaigns` | Cabecera: `kind` (`window`/`template`, o `email` para las de correo), `audience_source` (`conversations`/`import`), estado, mensaje o plantilla, `variable_mapping`, `audience_filters`, tandas y fechas. Borrado lógico. |
| `campaign_imports` | Cada archivo cargado: columnas, columna del celular (o del correo), código de país usado y conteos (válidos, inválidos, repetidos, excluidos). |
| `campaign_recipients` | Un destinatario por campaña: celular E.164, conversación o correo, `source_data` (la fila del Excel), tanda (`batch_number`, `scheduled_for`), estado, `provider_message_id`, `rendered_text` (lo que recibió), y `replied_at`, `reply_conversation_id` y `first_reply_preview`. |
| `campaign_suppressions` | «No contactar»: números (y, desde 2026-11-20, correos) que nunca reciben campañas. |

El claim de WhatsApp (`claim_campaign_recipients`) nunca toma un destinatario de una campaña `email`: su condición exige `kind = 'window'` o una plantilla de Meta aprobada. Lo vigila `campaignsParity`, y las de correo tienen su propio claim ([`CAMPANAS_POR_CORREO.md`](CAMPANAS_POR_CORREO.md) §6).

**Evidencia que sobrevive a Chatwoot:** si alguien borra el contacto en Chatwoot, la reconciliación de inventario borra también sus `cw.messages_v2` (tombstone en cascada). Lo que la campaña guardó —a quién, qué texto, cuándo, si respondió y su primera respuesta— queda en `campaign_recipients`. La conversación completa solo se ve mientras exista. Se decidió no tocar la purga de `cw.*` (2026-11-09).

**La audiencia importada no va a `cw.*`.** Los destinatarios del Excel son audiencia de una campaña, no leads: viven solo en `campaign_recipients`. (Los leads de «Importar leads» y la venta manual sí van a `cw.*` con ids negativos; desde 2026-12-08 la reconciliación de inventario ya no los borra, migración `20261208100000`.)

### RPC

| Función | Quién | Qué hace |
|---|---|---|
| `campaign_conversation_candidates(org, mode, filters)` | UI (conteo) y servidor | `open`: ventana abierta en canales que la admiten. `closed`: WhatsApp con ventana cerrada y celular conocido. Filtros: `channels`, `includeLabels`, `excludeLabels` (por defecto `["desinteresado"]`) y `lastIncomingFrom`/`lastIncomingTo`. |
| `campaign_window_audience(org, filters, limit, offset)` | UI | Contador en vivo: total, vencen en < 1 h y < 6 h, por canal, y las filas que vencen primero. |
| `campaign_stats(org, ids)` | UI | Conteos por campaña: total, en cola, enviados, fallidos, omitidos, respondieron, próxima tanda. |
| `campaign_materialize_conversation_recipients(id, max)` | `campaigns-api` al lanzar | Copia los candidatos a `campaign_recipients`: un número, un mensaje; excluye «No contactar». |
| `campaign_schedule_batches(id, start)` | `campaigns-api` al lanzar, editar programada o reanudar | Reparte los pendientes en tandas desde `start`. |
| `claim_campaign_recipients(limit)` | worker | Pasa programadas a `sending`, falla los reclamos de más de 15 min, omite ventanas cerradas y excluidos, y reclama con `FOR UPDATE SKIP LOCKED`. Solo plan `paid`, `can_run_organization_automation` y plantilla `APPROVED`. |
| `release_campaign_recipient(...)` | worker | `sent`, `failed`, `skipped` o `retry`; `retry` vuelve a la cola en 5 min y a los 3 intentos queda `failed`. |
| `reconcile_campaign_replies(limit)` | worker | Busca el primer mensaje entrante posterior a `sent_at`, por conversación o por celular (dígitos de `cw.contacts_current_v2.phone_number`). Revisa 30 días. |
| `complete_finished_campaigns()` | worker | Cierra las campañas sin pendientes. |

## 4. Ciclo de una campaña

Fuente única: `src/domain/campaigns/campaignModel.ts` ↔ `_shared/campaign-model.ts`.

| Acción | Desde | A |
|---|---|---|
| Editar | borrador, programada, pausada | — (tipo y origen de la audiencia no cambian) |
| Lanzar | borrador | `scheduled` si tiene fecha futura; si no, `sending` |
| Pausar | programada, enviando | `paused` |
| Reanudar | pausada | `sending`, con las tandas pendientes reprogramadas desde ahora |
| Cancelar | borrador, programada, enviando, pausada | `cancelled`; la cola pasa a `skipped: campaign_cancelled` |
| Eliminar | todo menos enviando | Borrado lógico; sigue en Historial como «Eliminada» |

**Lanzar** toma la audiencia en ese momento. En `conversations`, los filtros se evalúan al lanzar y después la lista ya no cambia. En `import`, la lista es la que se cargó.

**A lo sumo una vez:** un destinatario reclamado que no se confirma en 15 min queda `failed` y no se reintenta. Solo los errores transitorios (429, 5xx, códigos de límite de Meta) vuelven a la cola.

### 4.1 Variables de la plantilla: de dónde sale cada dato y qué pasa si falta

Cada `{{dato}}` de una plantilla se llena por persona al enviar. En el editor de campaña, para cada uno se elige:

**1. De dónde sale** (`CampaignVariableSource` en `campaignModel.ts`):

| Fuente | De dónde | Disponible en |
|---|---|---|
| Nombre de la persona (`lead_name`) | Primer nombre del contacto. Un «nombre» que es solo un número cuenta como faltante. | Leads y Excel |
| Dato del lead (`lead_field`) | Lo que guardó el asistente en Chatwoot: producto, ciudad, fecha y hora de su cita, sede (`CAMPAIGN_LEAD_FIELDS`). `public.campaign_lead_fields` lee la columna del sync y, si no está, los atributos del contacto o de la conversación. | Solo «Leads que ya escribieron» |
| Columna del Excel (`column`) | La celda de esa persona. | Solo lista importada |
| Texto igual para todos (`fixed`) | El mismo texto para todos; nunca falta. | Ambos |

Al elegir la plantilla, el editor sugiere la fuente por el nombre de la variable (`suggestVariableSource`). `{{nombre}}` se llena con su nombre; `{{producto}}`, `{{ciudad}}`, `{{fecha}}`, `{{hora}}` y `{{sede}}` con el dato del lead. En una lista de Excel, se sugiere la columna que se llame igual.

**2. Qué hacer si a alguien le falta** (`ifMissing`), obligatorio para toda fuente salvo el texto fijo. Lo exige `validateCampaignDraft` en la UI y en `campaigns-api`:
- **Usar este texto** (respaldo). Ejemplo: quien no tiene producto recibe «nuestros servicios». Hay que escribirlo.
- **No enviarle el mensaje.** El worker lo deja `skipped: missing_variable` y no se cobra.

**Nunca se envía un hueco.** Meta rechaza un parámetro vacío. Hasta el 2026-11-16, un dato faltante sin respaldo salía como «-» («Hola -,»). Ahora el worker comprueba con `findMissingRecipientValues` antes de llamar a Graph y omite a esa persona.

**Cobertura antes de lanzar.** `public.campaign_variable_coverage` cuenta, con la misma regla, cuántos destinatarios no tienen cada dato. El editor lo muestra («28 de 28 no tienen producto: recibirán “nuestros servicios”»). La vista previa alterna entre «Tiene los datos» y «Le faltan datos».

**Los datos se congelan al lanzar.** `campaign_materialize_conversation_recipients` guarda `source_data.__lead` con lo que hay en ese momento. Si el asistente aprende el producto después, esa campaña no lo usa.

**Dato medido (2026-11-16).** De 432 conversaciones de todos los negocios, solo 31 tenían `producto` (7 %) y 19 `ciudad`. En el negocio con más conversaciones, ninguno de los 28 leads fuera de ventana tenía producto. Una plantilla que dependa de `{{producto}}` necesita un respaldo que se lea bien, o «No enviarle».

### 4.2 Ver la audiencia y quitar leads a mano

En «Leads que ya escribieron» (ventana abierta o plantilla), junto al contador está **«Ver y elegir los leads»**.
- **Qué muestra.** La lista de quienes cumplen los filtros (`CampaignAudiencePicker.tsx`): nombre, celular, canal, etiquetas, último mensaje suyo y la conversación.
  - El número de conversación abre el dashboard → Conversaciones (`/?tab=chats&conversation=<id>`) en la **misma pestaña**. Una pestaña nueva perdería «Entrar como administrador», que vive solo en memoria (`adminViewContext`).
  - El borrador sin guardar se pierde al salir del editor; la lista lo advierte.
  - Si la conversación aún no está sincronizada, el dashboard lo avisa en lugar de no hacer nada. Se puede buscar por nombre o celular, y va paginada de 50 en 50.
- **Quitar a alguien.** Se desmarca y se aplica.
- **Dónde se guarda.** En `campaigns.audience_filters.excludeConversationIds`. `campaigns-api` acepta solo enteros positivos, sin repetidos y hasta 5 000.
- **Dónde se aplica.** En la única función de candidatos, `public.campaign_conversation_candidates` (migración `20261116150000`). Por eso el contador, el costo estimado, la cobertura de variables y el lanzamiento respetan la misma exclusión.
- **La lista del selector se pide sin las exclusiones,** para que el excluido siga visible y desmarcado, y se pueda volver a incluir.
- **Al lanzar,** la audiencia se toma con los filtros de ese momento, sin los excluidos. Un lead nuevo que cumpla los filtros entra; uno que se quitó a mano, no.
- **Un número con varias conversaciones** recibe un solo mensaje, igual que antes.

## 5. Plantillas de WhatsApp

- **Cuenta:** se guarda sola al conectar o reconectar WhatsApp en `/integraciones` (`organization-integrations-api` → `rememberWhatsappCloudAccount`), o se escribe a mano en la pestaña. Al guardar se comprueba contra Meta: `GET /{phone_number_id}` y `GET /{waba}/message_templates`. Este último exige el permiso `whatsapp_business_management`.
- **Crear:** `POST /{waba}/message_templates` con `parameter_format: NAMED`. El negocio escribe `{{nombre}}` en vez de `{{1}}`, y cada variable lleva su ejemplo, que Meta exige. Reglas validadas antes de enviar, en `whatsappTemplate.ts` ↔ `_shared/whatsapp-template.ts`:
  - Nombre en minúsculas y guiones bajos.
  - Cuerpo de hasta 1 024 caracteres, sin variable al inicio o al final y sin variables seguidas.
  - Encabezado con una variable como máximo; pie sin variables.
  - Hasta 3 botones (respuesta rápida o URL `https`).
- **Estado:** Meta no avisa a esta app por webhook, porque el webhook del número pertenece a la app conectada a Chatwoot. El worker consulta cada plantilla `PENDING` o `IN_APPEAL` como mucho cada 10 min. La UI vuelve a leer cada minuto mientras alguna esté en revisión, y está el botón «Actualizar estado». Si Meta cambia la categoría (pediste Utilidad y la puso en Marketing), la tarjeta lo dice.
- **Utilidad o Marketing: revisión antes de enviar** (`src/domain/campaigns/templateCategoryRisk.ts`, prueba `tests/domain/templateCategoryRisk.test.mjs`).
  - **Cómo decide Meta.** Desde abril de 2025, una plantilla pedida como Utilidad que Meta considera promocional se **aprueba como Marketing** (no se rechaza) y cada envío se cobra a la tarifa de Marketing. Meta no tiene una API que lo prediga.
  - **Qué hace la app.** Aplica las reglas que Meta publica:
    - Utilidad es un aviso sobre una transacción o cuenta concreta del cliente: su cita, su pedido, su pago.
    - Cualquier promoción o invitación la vuelve Marketing, igual que un texto genérico sin datos de esa transacción.
    - Mientras se escribe, muestra bajo «Categoría» el nivel de riesgo y sus motivos.
    - Si el riesgo es medio o alto, «Enviar a Meta» abre una confirmación (como la de la interfaz de Meta) con los motivos, las tarifas de Utilidad y de Marketing del país del negocio y cómo apelar.
    - Es una estimación: Meta tiene la última palabra.
  - **Caso real (Prodeseg Test, 2026-11-11).** Las 3 plantillas pedidas como Utilidad quedaron en Marketing:
    - `seguimiento_test_saas` hablaba de un «lanzamiento» y una «última invitación»: es promoción.
    - `recordatorio_test` («Hola {{nombre}} Este es un test de recordatorio de prueba de flujo») no menciona ninguna cita, pedido ni dato concreto. El único dato es el nombre y dice «test», así que Meta lo ve como un mensaje genérico que podría ir a cualquiera.
    - La versión que sí pasa como Utilidad: «Hola {{nombre}}, te recordamos tu cita del {{fecha}} a las {{hora}} en {{sede}}. Si necesitas cambiarla, responde a este mensaje.»
- **Editar:** `POST /{template_id}` con los componentes. Nombre e idioma no se pueden cambiar en Meta. La plantilla vuelve a `PENDING`.
- **Eliminar:** `DELETE /{waba}/message_templates?name=&hsm_id=`. Se rechaza si una campaña programada, enviando o pausada la usa. Meta no deja reutilizar el nombre durante 30 días.
- **Sincronizar:** «Traer de Meta» importa las creadas en Business Manager (`origin = 'meta'`, incluidas las posicionales `{{1}}`) y marca como eliminadas las que desaparecieron.
- **Si Meta pausa o rechaza una plantilla a mitad de campaña,** `claim_campaign_recipients` deja de reclamar esos destinatarios sin consumirlos. La campaña queda detenida y la tarjeta lo avisa.

## 6. Importar un Excel

- Se lee en el navegador con el lector del módulo Importar (`readLeadImportFile`, vía `@/lib/leadImport`): xlsx, xls o csv, primera hoja.
- El **celular es obligatorio**; nombre y demás columnas son opcionales y sirven para las variables. Hay un botón para descargar una plantilla de Excel con las columnas de la plantilla elegida.
- **Teléfonos:** `src/domain/phone/phoneNormalization.ts` ↔ `_shared/phone.ts` normaliza a E.164. Un número local se completa con el código de país por defecto, que sale del número de WhatsApp del negocio (`inferCallingCode`) y es editable. No hay reglas de país escritas en el código.
- Se envía en trozos de 500 a `add_import_rows`. El servidor vuelve a normalizar, deduplica (restricción única `campaign_id, phone_e164`), aplica «No contactar» y el límite.
- **Trampa (arreglada en `20261120120000`):** la deduplicación era un índice único **parcial** (`where phone_e164 is not null`). El `upsert(..., { onConflict: 'campaign_id,phone_e164' })` de PostgREST genera `ON CONFLICT (campaign_id, phone_e164)` sin predicado, y Postgres no puede usar un índice parcial como árbitro así: falla con 42P10. Ahora es una restricción única completa, que es equivalente porque los NULL no chocan entre sí. Toda restricción que use un `onConflict` debe ser completa.

## 7. ¿Respondió?

`reconcile_campaign_replies()` corre en cada pasada del worker:

1. Si el destinatario tiene conversación (campañas desde conversaciones): primer mensaje entrante en esa conversación después de `sent_at`.
2. Si no (Excel): busca contactos de Chatwoot cuyo `phone_number`, en dígitos, coincide con el celular, y el primer mensaje entrante de sus conversaciones después de `sent_at`.
3. Si el destinatario tiene correo (campañas de correo): lo mismo, cruzando por el `email` del contacto en minúsculas.

Guarda `replied_at`, `reply_conversation_id` y los primeros 280 caracteres de la respuesta. «No respondió» = `sent` sin `replied_at`. En el detalle, «Ver conversación» abre el historial en la misma página (`CampaignConversationDialog`, con `loadConversationHistory`), no con el enlace `/?tab=chats&conversation=`, que solo encuentra conversaciones dentro de la ventana de fechas del dashboard.

### 7 bis. Campaña de asesor (2026-12-17)

Una campaña, de WhatsApp o de correo, puede hacerse **para un asesor**. En la sección «Respuestas» del editor, quien la arma (propietario o administrador) elige a un miembro activo; vacío = campaña normal. Se guarda en `campaigns.advisor_user_id` y `campaigns-api` rechaza a quien no sea miembro activo del negocio.

- **Qué pasa con una respuesta:** `reconcile_campaign_replies` la deja en `campaign_recipients.advisor_route_state = 'pending'`. En la misma pasada, `campaign-dispatch-worker` llama a `routeCampaignAdvisorReplies`: reclama la cola (`claim_campaign_advisor_routes`), lee el lead vivo y, si está libre, lo asigna al asesor (`gestion_humana`, `assigned_by = 'admin'`), de modo que aparece en **su** «Leads por atender». El administrador lo sigue viendo todo.
- **Qué NO hace:** no le quita el lead a otro asesor (`kept_owner`), no toca un lead que ya está en el Historial (rige §6 de `BANDEJAS_Y_APROBACIONES.md`: vuelve o abre un lead extra) ni una cita que agendó el asistente (`booked`). El motivo de cada fila queda en `advisor_route_outcome`; un error de Chatwoot devuelve la fila a la cola y a los 5 intentos queda `failed`.
- **Correo:** el cruce se hace por el correo del contacto (índice `contacts_current_v2_email_lower_idx`), porque la campaña de correo no guarda celular. La app no lee el buzón del negocio: solo se detecta la respuesta si entra a un inbox de Chatwoot con ese correo.
- Guardas: `campaignAdvisorRoutingSql.test.mjs` (PGlite) y `leadReentryAndFollowup.test.mjs`. Funciones a redesplegar: `campaigns-api`, `campaign-dispatch-worker`.

### 7 ter. Plantilla desde la conversación (2026-12-26)

Decisión del dueño (2026-12-26, «Mostrar, priorizar y plantilla»): cuando pasaron más de 24 horas desde el último mensaje del cliente, WhatsApp solo deja escribirle con una plantilla aprobada. En vez de esperar a que el cliente vuelva a escribir, quien atiende puede enviarle una desde la misma conversación.

- **Dónde:** en las ventanas de historial de Conversaciones y Seguimiento. En Calidad no: su historial es solo para ver (decisión del dueño, 2026-12-29). Con la ventana cerrada, el bloque ámbar del panel de atención (`ConversationComposer`) muestra **«Enviar plantilla»**. Solo aparece en WhatsApp, con plan de pago y para quien puede usar el panel.
- **La ventana** (`SendTemplateDialog`, presentacional, con el hook `useConversationTemplateSend`):
  - lista las plantillas `APPROVED` del negocio (las de «WhatsApp y chats» → «Plantillas»), cada una con su categoría y el costo de este envío (`campaign_cost_category` + `whatsapp_message_price`, según el país del número);
  - llena solas las variables de nombre (`nombre`, `name`, `cliente`, `first_name`, `primer_nombre`) con el primer nombre del cliente; el resto lo escribe quien envía, con el ejemplo de la plantilla como guía;
  - muestra lo que recibirá el cliente (`renderTemplatePreview`) y no deja enviar mientras falte un dato;
  - si el negocio no tiene WhatsApp Cloud conectado, no tiene plantillas aprobadas o el cliente pidió no recibir campañas (`campaign_suppressions`), lo explica y no deja enviar.
- **El envío** (`campaigns-api` → `send_conversation_template`, código en `campaigns-api/conversation-template.ts`):
  1. Valida la conversación (solo `Channel::Whatsapp`), el número (`cw.contacts_current_v2.phone_number`, si no `celular`), la plantilla, las variables, la baja y las credenciales. Nada de eso llega a Graph si falla.
  2. `public.start_conversation_template_send` crea **una campaña de un solo destinatario**: `kind = 'template'`, `status = 'completed'`, `origin = 'conversation'`, y su destinatario ya `claimed`. Por eso `campaign-dispatch-worker` nunca lo toma y no cuenta en «Campañas activas a la vez».
  3. Envía por Graph con el token del negocio, igual que una campaña (`sendTemplateMessage` + `buildTemplateSendComponents`).
  4. Libera el destinatario con `release_campaign_recipient`: `sent` congela su costo como el de cualquier campaña. Si falla, queda `failed` de dos maneras:
     - **Rechazo de Meta** (una respuesta de error 4xx): la plantilla seguro no salió. La función responde con el código `template_not_sent` y la pantalla prepara otra solicitud, así que el siguiente clic la vuelve a enviar.
     - **Entrega sin confirmar** (tiempo agotado, red caída o un 5xx): Meta pudo haberla entregado y la respuesta se perdió. El destinatario guarda «Entrega sin confirmar…» y la función responde `template_delivery_unknown`. La pantalla conserva la solicitud y pide revisar la conversación antes de volver a enviar. Reintentar solo podría mandarla y cobrarla dos veces (revisión de Codex, PR #153).
  5. Deja la nota privada en Chatwoot (no bloquea si falla) y, salvo que envíe Simplia en «Entrar como administrador», escribe `lead_human_replies`: el lead pasa de «Sin responder» a «Activo».
  6. Devuelve el costo congelado, que la pantalla muestra en el aviso.
- **Doble clic:** cada apertura de la ventana lleva un `requestId` (índice único `campaigns_conversation_request_key`). Repetirlo nunca manda otra plantilla: la función responde `duplicate` con el estado del intento anterior (`previousStatus`), y la pantalla solo lo cuenta: ya salió, se está enviando o no se pudo confirmar. **La pantalla nunca reenvía por su cuenta.** Solo cambia de solicitud tras un rechazo confirmado (`template_not_sent`) o un rechazo antes de llegar a Meta (400, 403, 404, 409). Para volver a enviar después de una entrega sin confirmar, la persona cierra la ventana y la abre otra vez, una vez que comprobó que no llegó.
- **Dónde queda:** en Campañas → Historial, como «Desde una conversación · …», con su costo en «Costos». No se edita, no se relanza y no se borra: es el registro de ese mensaje y su costo (`assertCampaignOriginEditable` en la función y los botones ocultos en `CampaignBoard`). La respuesta del cliente la cruza `reconcile_campaign_replies` por la conversación, como en cualquier campaña.
- **Quién:** los roles que responden desde el panel de atención (`CONVERSATION_TEMPLATE_ROLES`): propietario, administrador, administrador de proyecto y asesor (Conversaciones y Seguimiento). Marketing y `viewer` no: marketing solo ve Calidad, que desde el 2026-12-29 es solo para ver. Las demás acciones de Campañas siguen siendo solo de propietario y administrador. En prueba gratuita está bloqueado (403), como todo Campañas.
- **Límites:** no aplican los de campañas (5 000 destinatarios, 5 activas, tandas): es un mensaje a una persona, como responder en el chat.
- Guardas: `conversationTemplateSend.test.mjs` (reglas, el envío con base y Graph simulados, roles y pantalla) y `conversationTemplateSendSql.test.mjs` (PGlite, con las tablas y `release_campaign_recipient` reales). Función a redesplegar: `campaigns-api`.

## 8. Planes, costos y límites

- **Prueba gratuita:** todo Campañas bloqueado (`TrialLockedFeature: "campaigns"` + `PlanLockedOverlay`). El contador «En ventana ahora» sí se ve, como adelanto. El candado real está en `campaigns-api` (`isTrialOrganization` → 403, salvo `get_limits`) y en `claim_campaign_recipients` (`organization_plan_tier = 'paid'`). Simplia en «Entrar como administrador» no tiene el candado, como en el resto de la app.
- **Pago:** todo habilitado.
- **Costos** (detalle en [`COSTOS_Y_TARIFAS_WHATSAPP.md`](COSTOS_Y_TARIFAS_WHATSAPP.md)):
  - Los mensajes con ventana abierta salen por Chatwoot y cuentan en la cuota de WhatsApp del plan (`count_whatsapp_messages`), igual que el seguimiento automático. **Además**, desde el 2026-10-01 Meta los cobra como mensajes de servicio, con 1 000 gratis al mes por número. Instagram, Facebook, TikTok y Telegram no tienen costo de Meta.
  - Las plantillas las cobra **Meta directamente** a la cuenta de WhatsApp del negocio, según la categoría y el país del número que recibe. No consumen la cuota del plan.
  - El editor muestra el costo estimado antes de lanzar (`campaign_cost_estimate`). Cada envío guarda su precio (`campaign_recipients.cost_*`), y «WhatsApp y chats» → «Costos» suma lo gastado y lo que falta.
- **Límites:** son datos, no código (`billing_settings.campaign_limits`, se cambian con un `UPDATE`):

  | Límite | Valor |
  |---|---|
  | Destinatarios por campaña | 5 000 |
  | Filas por importación | 5 000 |
  | Campañas activas a la vez | 5 |
  | Tamaño máximo de tanda | 500 |
  | Minutos entre tandas | 5–1 440 |
  | Largo del mensaje con ventana | 2 000 |

- **Rol:** gestionan campañas `company_owner` y `company_admin` (la ruta ya estaba restringida a ellos). «Enviar plantilla» desde la conversación lo puede usar quien responde desde el panel de atención (§7 ter).

## 9. Despliegue (hecho) y QA (pendiente)

1. `supabase db push` de `20261109190000_campaigns_window_and_templates.sql`, ensayada antes en una transacción con `rollback`. Hecho. Tipos regenerados con `node scripts/gen-database-types.mjs`: un `supabase gen types` directo rompía 16 funciones, porque pierde el `| null` de `record_cron_heartbeat` (el script ahora lo reaplica).
2. Desplegar con `--yes`:
   - `campaigns-api` y `campaign-dispatch-worker` con `verify_jwt` por defecto. El worker además exige el claim `service_role` con `isServiceRoleRequest`. Eso solo es seguro porque corre con `verify_jwt = true`: el gateway ya verificó la firma. Con `--no-verify-jwt` tendría que pasar a `verifyServiceCaller` ([seguridad](../operacion/ENTORNO_DE_PRUEBAS.md) §9).
   - `organization-integrations-api` **con `--no-verify-jwt`**: corre así en vivo (comprobado el 2026-11-09 con `GET /v1/projects/{ref}/functions`).
3. Primer latido de `campaign-dispatch-worker` en `cron_job_heartbeats`: hecho.
4. QA en vivo: la hace el dueño con **Prodeseg Test** (pasado de Chatwoot autoalojado a Chatwoot Cloud, que ya tiene WhatsApp conectado). Cualquier corrida desde una sesión de agente necesita aprobación explícita del costo. Una respuesta del lead despierta al bot, que gasta tokens (CLAUDE.md, regla de costo):
   1. Conectar WhatsApp Cloud de prueba y crear una plantilla Utilidad; ver `PENDING` → `APPROVED`.
   2. Tanda con ventana abierta a 2–3 números propios; comprobar las filas en `campaign_recipients` y el mensaje en Chatwoot.
   3. Campaña con plantilla desde un Excel de 2 números; comprobar `provider_message_id`, la nota privada y, al responder, `replied_at`.

## 10. Runbook

```sql
-- ¿Qué está en cola y cuándo sale?
select c.name, r.status, count(*), min(r.scheduled_for)
from public.campaign_recipients r join public.campaigns c on c.id = r.campaign_id
where c.organization_id = '<org>' group by 1, 2 order by 1, 2;

-- ¿Por qué falló?
select phone_e164, attempts, error_message from public.campaign_recipients
where campaign_id = '<campaña>' and status = 'failed';

-- Latido del worker
select * from public.cron_job_heartbeats where job_name = 'campaign-dispatch-worker';
```

`claim_campaign_recipients` **no es de solo lectura**: reclama de verdad. Para inspeccionarla, `begin; … rollback;`.

**«Comprobar y guardar» de WhatsApp Cloud falla con el código 100 de Meta** (caso real, Prodeseg Test, 2026-11-10):
- **Qué significa.** El código 100 dice «ese ID no existe o tu token no tiene acceso». No distingue un ID equivocado de un token sin permiso.
- **Qué muestra la app** (`campaigns-api` v2):
  - El mensaje nombra el campo que falló (Phone Number ID o WABA) y adjunta el texto literal de Meta.
  - El detalle completo (`Graph <status> code=… subcode=…`) queda en `organization_action_log.error_message` y en los logs de la función:

    ```sql
    select created_at, error_message from public.organization_action_log
    where action = 'save_whatsapp_cloud_config' order by created_at desc limit 5;
    ```

- **Causa más común: el WABA ID equivocado.**
  - El correcto es el `asset_id` de la URL de WhatsApp Manager, o el «WhatsApp Business Account ID» de Meta for Developers → WhatsApp → Configuración de la API.
  - No sirven el `business_id` (portafolio) ni el ID de la app.
- **Si el ID es correcto, el problema es el token.** El usuario del sistema debe tener esa cuenta de WhatsApp asignada como activo.

## 11. Pendiente

- La QA en vivo (§9).
- La QA en vivo de «Enviar plantilla» desde la conversación (§7 ter): cuesta un mensaje de Meta, así que se hace con el visto bueno del dueño, en Prodeseg Test o Test 100 y a un número propio.
- Opt-out automático: hoy «No contactar» es manual. Detectar «BAJA» en la respuesta queda pendiente.
- Encabezados con imagen, video o documento, y botones con variable en la URL.
- Estados de entrega y lectura de Meta (necesitan el webhook del número, que hoy es de Chatwoot).
- Varias cuentas de WhatsApp Cloud por negocio: hoy hay una (`organization_id` es la clave).
- Que el bot sepa que el lead responde a una plantilla: la memoria del bot (`n8n_chat_histories`) no incluye el mensaje enviado por Graph. Tocarla exige revisar todos sus lectores y pasa por QA conversacional con aprobación.
