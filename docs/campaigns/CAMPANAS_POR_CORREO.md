# Campañas por correo (desde el buzón del negocio)

**Versión:** 1.5
**Fecha:** 2026-12-17
**Estado:** **En producción desde el 2026-11-23** (migración, secreto, funciones y frontend; §10). **Falta la QA en vivo**, que hará el dueño en Prodeseg Test.

## Control del documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-11-20 | Primera versión: campañas por correo desde el Gmail o Microsoft 365 del negocio, plantillas por bloques con vista previa, audiencia desde el dashboard o Excel, cupo diario con calentamiento, baja en un clic y pausa automática si la conexión falla. Migración `20261120120000`. |
| 1.1 | 2026-11-23 | Desplegado: migración ensayada con `rollback` y aplicada, tipos regenerados (solo cambió el orden de una relación), secreto creado y las cinco funciones desplegadas (§10). Estado inicial de los negocios de prueba en §10. |
| 1.2 | 2026-11-24 | El correo pasa a ser un módulo propio de `/campanas`, «Correo», con las subpestañas «Campañas» y «Plantillas». Las ocho pestañas en una sola fila se montaban unas sobre otras. Los valores de `?tab=` no cambiaron. |
| 1.3 | 2026-11-25 | Nota en §2: por qué este módulo no puede migrar a los servidores MCP de Google (el toolset de Gmail MCP no tiene herramienta de envío y no admite encabezados, así que no hay forma de poner `List-Unsubscribe`), y que el techo real del módulo es el cupo del buzón, no la cuota de la API. Ver [`MANDATO_MCP_GOOGLE_WORKSPACE_2027.md`](../integraciones/MANDATO_MCP_GOOGLE_WORKSPACE_2027.md). |
| 1.5 | 2026-12-17 | Campaña de asesor: una campaña de correo puede enviar las respuestas a los «Leads por atender» de un asesor (§8). El cruce de respuestas ahora también es por el correo del contacto. Migración `20261217200000` (sin aplicar). |
| 1.4 | 2026-12-15 | El cupo diario del buzón se reparte entre el asistente y las campañas: reserva del asistente, conteo de lo que gasta cada uno y tarjeta «Límites de tu correo» con citas vs reuniones y qué pasa al agotarse (§2). Migración `20261215150000`. |

## 1. Qué es y quién envía

`/campanas` tiene un módulo **«Correo»**, al lado de «WhatsApp y chats» ([`CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md`](CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md) §1), con dos subpestañas:

| Subpestaña | `tab` | Qué hace |
|---|---|---|
| Campañas | `correo` | Requisitos («Para usar esto primero…»), «Límites de tu correo», campañas en curso y «No contactar por correo». |
| Plantillas | `plantillas-correo` | Plantillas por bloques con vista previa de escritorio y de celular, y «Enviarme una prueba». |

«Historial» (módulo propio) muestra también las de correo, con un filtro por canal. «Costos» vive dentro de «WhatsApp y chats» y las deja fuera porque no cuestan por envío.

**Decisión del dueño (2026-11-20): los correos salen SOLO del buzón del negocio**, es decir, del Gmail o Microsoft 365 que ya conectó en `/integraciones?tab=correo`. Es la misma conexión que usa el asistente para confirmar citas y reuniones. Si ya está conectada, no se pide ninguna credencial nueva. Por qué:

- **Costo $0.** El envío va incluido en el plan de Google o Microsoft del negocio.
- **Las respuestas llegan a la bandeja real del negocio.**
- **La reputación es del negocio**, igual que en WhatsApp con Meta.
- **La cuenta SES de Simplia no corre riesgo.** Por ella salen el inicio de sesión, las facturas y los avisos de todos los negocios.

**Hallazgo negativo: no se usa SES, y no se planea.** Se evaluó enviar por Amazon SES con el dominio propio de cada negocio: US$0,10 por cada 1 000 correos à la carte, o US$0,16 en el plan Essentials vigente desde julio de 2026, más volumen. Se descartó por tres motivos:

- Una campaña con quejas pone en riesgo la cuenta SES compartida. El aislamiento por inquilino de SES (*tenant management*) no quita ese riesgo.
- Cada negocio tendría que configurar DNS.
- Simplia pagaría y respondería por la reputación de todos.

Un negocio que necesite más volumen sube de plan con Google o Microsoft.

## 2. Límites y costo

> **Por qué esto no puede ir por los servidores MCP de Google** (mandato del 1-feb-2027, [análisis](../integraciones/MANDATO_MCP_GOOGLE_WORKSPACE_2027.md)): el toolset de Gmail MCP **no tiene herramienta de envío** — solo `create_draft` — y acepta únicamente campos estructurados, sin MIME crudo ni encabezados personalizados, así que no hay forma de poner `List-Unsubscribe` ni `List-Unsubscribe-Post`. Sin ellos no sale ningún correo, por diseño (§7). Además su cupo Standard es de 5.000 solicitudes/día, por debajo de lo que permite REST. **El techo real de este módulo nunca fue la cuota de la API sino el buzón** (los cupos de abajo): la cuota REST de Gmail son 80 millones de unidades/día por proyecto, unos 800.000 envíos, que el límite del buzón agota unas 400 veces antes.

Investigado el 2026-11-20. El cupo de SimpliaLeads queda **por debajo** del tope del proveedor porque **ese mismo buzón envía las confirmaciones del asistente**: si el proveedor lo bloquea, también se caen las citas. Todos los números viven en `billing_settings.campaign_limits.email` (datos, no código) y se editan sin desplegar.

| Cuenta conectada | Tope del proveedor | Cupo de SimpliaLeads (`dailyCap`) | Ritmo (`perMinute`) | Costo |
|---|---|---|---|---|
| Gmail gratuito (`@gmail.com`, `@googlemail.com`) | 500 correos/día | 300/día | 15/min | $0 |
| Google Workspace (dominio propio) | 2 000/día (500 en una prueba de Workspace) | 1 500/día | 20/min | $0, incluido en Workspace |
| Microsoft 365 | 10 000 destinatarios/día y 30 mensajes/min por buzón; el inquilino de prueba tiene 5 000 externos/día | 3 000/día | 20/min | $0, incluido en M365 |

- **Tipo de cuenta:** sale del dominio de la cuenta conectada (`email_campaign_readiness`). Si no se sabe qué cuenta es (una conexión de Google anterior al permiso `openid email`), se aplica el cupo más bajo hasta que el negocio reconecte. No hay forma de detectar un Workspace en prueba, y la pantalla lo dice.
- **Calentamiento:** desde el primer envío de campaña, el cupo diario es 50, 100, 200, 400 y 800 en los días 1 a 5 (`warmup`). Después queda el cupo completo. Un buzón que de golpe manda 1 500 correos termina en spam.
- **Ventana móvil de 24 h**, igual que la de Google y Microsoft. Cuentan los enviados, los reclamados y los correos de prueba. Lo que no cabe hoy sale mañana, solo; el editor lo estima con `estimateEmailDelivery`.
- **El buzón lo comparten el asistente y las campañas** (2026-12-15). El asistente manda desde el mismo Gmail o Outlook la confirmación al cliente y el aviso al negocio de cada reserva (`Send appointment confirmation` / `Send business appointment notification` en `citas`, y los equivalentes de `reuniones`), así que el cupo se reparte:

  ```text
  reserva    = min(cupo, max(min, ceil(cupo × percent / 100)))        # 20 %, mínimo 10 (assistantReserve)
  apartado   = min(cupo, max(reserva, consumo del asistente))
  campañas   = max(0, cupo − enviados por campañas y pruebas − apartado)
  ```

  `cupo` es el `dailyCap` del día (calentamiento incluido). Las campañas nunca tocan la reserva, y lo que el asistente gasta por encima de ella le resta a las campañas. **`remainingToday` de `email_campaign_readiness` ya es el cupo de las campañas:** por eso `claim_email_campaign_recipients`, `estimateEmailDelivery` y «Enviarme una prueba» lo respetan sin cambios. La aritmética está en `public.email_campaign_quota_split` (una sola fuente) y su espejo es `splitEmailQuota` (`emailCampaignQuota.ts`); `tests/features/emailQuotaAssistantReserve.test.mjs` corre el SQL en PGlite y lo compara con el espejo.
- **Cuánto gastó el asistente es una estimación.** Nadie registra cada correo que sale del buzón (ni n8n ni `scheduled_appointments`: sus columnas `reminder_5h_*` y `pre_meeting_email_*` no las escribe nada). La mejor señal disponible: reservas guardadas en `scheduled_appointments` en las últimas 24 h × `assistantEmailsPerBooking` (2: cliente + negocio). Una reserva cancelada también envió su correo, así que cuenta. Los recordatorios y las cancelaciones no entran. Si algún día se registra cada envío del asistente, se cambia solo ese `count(*)` en `email_campaign_readiness`.
- **El asistente no tiene tope propio.** `resolveSchedulingMode` (`_shared/scheduling-integration.ts`) solo mira si el correo está conectado: ni el cupo ni las campañas lo mandan a `no_email`. El asistente se frena solo si el proveedor rechaza el envío por su propio tope (columna «Tope del proveedor»), y por eso el cupo de SimpliaLeads queda por debajo. Qué pasa entonces, leído del flujo versionado: en `citas` la reserva ya está guardada (`create new appointment` va antes de `Send appointment confirmation`); en `Send appointment confirmation` el envío por Microsoft captura el error (`sent: false`), pero el de Gmail **no** tiene `try/catch` ni `onError`, así que un rechazo de Gmail hace fallar el nodo y se pierde lo que sigue en esa ejecución (aviso al negocio y respuesta al cliente de ese turno; lo atrapa `Technical Support`, que avisa a Simplia, no al negocio). En `reuniones`, si falla `Create an event` rige `CALENDAR_FAILURE` (la reunión se guarda igual, se avisa y queda `calendar_failure`, `N8N_WORKFLOW.md` §77). **No es la degradación automática a «sin correo»**; endurecer ese envío de Gmail en n8n queda en §13.
- **Qué dice la pantalla** («Límites de tu correo», `EmailCampaignsTab.tsx`): una barra de 24 h con campañas, asistente y apartado sin usar («Asistente: N de M reservados»); la explicación de citas vs reuniones (un negocio de citas puede agendar sin correo, pero para que el asistente confirme por correo y para enviar campañas debe conectar el suyo; uno de reuniones ya lo tiene, porque lo necesita para el calendario); y qué pasa al agotarse (las campañas se pausan y siguen mañana; el asistente no se detiene).
- **Ritmo:** el worker envía en serie por negocio, a `60/perMinute` segundos entre correos, y en cada corrida reclama a lo sumo `perMinute × runSeconds / 60` (30 con 20/min y 90 s). El techo de 30/min es el de Exchange Online.
- **Pruebas:** hasta `testEmailsPerDay` (10) al día, y cuentan en el cupo.

Fuentes:

- Límites de Gmail en Workspace: <https://knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace>
- Límites de Gmail gratuito: <https://support.google.com/mail/answer/22839>
- Cuotas de la API de Gmail: <https://developers.google.com/gmail/api/reference/quota>
- Reglas para remitentes masivos (baja en un clic, spam < 0,3 %, DMARC): <https://support.google.com/a/answer/14229414>
- Permisos de Gmail (`gmail.send` es sensible, no restringido): <https://developers.google.com/workspace/gmail/api/auth/scopes>
- Límites de Exchange Online: <https://learn.microsoft.com/en-us/defender-office-365/outbound-spam-sending-limits-troubleshoot>
- Cancelación del límite de 2 000 externos por buzón (enero de 2026): <https://techcommunity.microsoft.com/blog/exchange/exchange-online-canceling-the-mailbox-external-recipient-rate-limit/4483498>
- Límite por inquilino: <https://techcommunity.microsoft.com/blog/exchange/introducing-exchange-online-tenant-outbound-email-limits/4372797>
- High Volume Email de Microsoft (solo interno, no para marketing): <https://techcommunity.microsoft.com/blog/microsoft_365blog/high-volume-email-is-now-available-in-exchange-online/4505302>
- Precios de Amazon SES (descartado): <https://aws.amazon.com/ses/pricing/>

## 3. Requisitos («Para usar esto primero…»)

`emailCampaignRequirements` (`src/domain/campaigns/emailCampaignQuota.ts`) arma la lista de la pestaña a partir de `public.email_campaign_readiness`:

| Requisito | Bloquea | Cómo se cumple |
|---|---|---|
| Plan completo | Sí | La prueba gratuita queda bloqueada igual que WhatsApp: `PlanLockedOverlay` en la UI, 403 en `campaigns-api` y `organization_plan_tier = 'paid'` en el claim. |
| Correo del negocio conectado | Sí | `integration_project_ids.metadata.status = 'connected'` del proveedor activo (`organization_integration_providers.email_provider`) **y** sus secretos en Vault. Botón a `/integraciones?tab=correo`. |
| Cuenta remitente identificada | No, solo avisa | `metadata.connectedMailbox`. Sin ella se aplica el cupo de Gmail gratuito y se sugiere reconectar. |
| Conexión funcionando | Sí | `organization_email_sending_state.block_reason` no es `email_auth_failed` ni `email_blocked`. Se limpia al reconectar: lo hacen los dos callbacks de OAuth. |

## 4. Recorrido de una campaña

Editor: `src/features/campaigns/ui/EmailCampaignEditorDialog.tsx`.

1. **Nombre.**
2. **¿A quién?**
   - **Leads del dashboard:** conversaciones de **cualquier canal** (WhatsApp, Instagram, Facebook, TikTok, Telegram, widget) que tienen correo. Usan los mismos filtros que WhatsApp: canal, etiquetas (con `desinteresado` excluida por defecto) y fechas del último mensaje del lead. Se pueden quitar leads a mano. El conteo dice cuántos cumplen, cuántos tienen correo y cuántos correos distintos lo reciben. El correo se toma igual que `getLeadEmail()` del dashboard: `conversations_current_v2.correo` → `contacts_current_v2.email` → `meta.sender.email`. No hay ventana de 24 h.
   - **Excel:** se descarga la plantilla `plantilla_campana_correo.xlsx`, con las columnas `correo`, `nombre` y una por variable. La vista previa muestra válidos, repetidos, inválidos y posibles errores de escritura (`gmial.com` → `gmail.com`, sin corregir solo). **Hay una casilla obligatoria:** «Confirmo que estas personas aceptaron recibir correos de mi negocio», que queda en `campaign_imports.consent_attested_by/at`.
3. **Correo:** se elige la plantilla y de dónde sale cada variable. Se usa el mismo `VariableMappingEditor` de WhatsApp: datos del lead, columna del Excel o texto fijo, con la decisión obligatoria si falta un dato (texto de respaldo o «No enviarle»). `{{negocio}}` se sugiere como texto fijo con el nombre del negocio. La vista previa permite elegir «Tiene los datos» o «Le faltan datos».
4. **Remitente:**
   - Nombre visible, por defecto el nombre del negocio, sin comillas ni saltos de línea (`validateSenderName`).
   - Dirección fija: la cuenta conectada. Para usar otra se conecta esa otra, y entonces el asistente también la usa.
   - «Responder a» es opcional.
   - **No hay varios remitentes:** listar los alias de Gmail exige un permiso restringido con auditoría anual (CASA), y los buzones compartidos de Microsoft piden otro permiso.
5. **Envío:** ahora o programado, con la estimación de días según el cupo. No se muestran tandas: el ritmo lo pone el buzón (`batch_size` y el intervalo quedan en los valores máximo y mínimo de `campaign_limits`).

Al lanzar, `campaigns-api`:

1. Comprueba que el buzón esté conectado y sin bloqueo.
2. Congela la plantilla en `campaigns.email_snapshot`, así que editar la plantilla después no cambia la campaña.
3. Con «Leads del dashboard», toma la audiencia en ese momento (`campaign_materialize_email_recipients`): un correo recibe un solo envío aunque tenga varias conversaciones, y se omiten los que están en «No contactar».

## 5. Plantillas por bloques

Fuente única: `src/domain/campaigns/emailTemplate.ts`, con copia exacta en `supabase/functions/_shared/email-template.ts` y paridad en `campaignsParity`. **La vista previa y el envío usan la misma función, `renderEmailTemplate`.** En la base se guardan los bloques (`email_templates.blocks`), nunca HTML.

- **Bloques:**
  - Título.
  - Párrafo, con un markdown mínimo: `**negrita**` y `[texto](https://…)`.
  - Botón (texto y enlace https, `mailto:` o `tel:`).
  - Imagen (https, descripción y enlace opcional).
  - Separador.
- **Diseño:** color de botones y enlaces (`#RRGGBB`; el texto del botón se vuelve oscuro si el color es claro), logo y firma.
- **Límites:** 25 bloques, 3 botones, 3 imágenes, asunto de 120 caracteres y vista previa de 150.
- **Variables:** `{{clave}}` en minúsculas, en el asunto, la vista previa, los textos, la descripción de la imagen y la firma. **Nunca en una URL**, para no romper enlaces.
- **Seguridad:** el markdown se interpreta **antes** de poner las variables, así que un dato del lead nunca se vuelve enlace ni HTML. Todo valor se escapa. La vista previa va en un `<iframe sandbox="">`.
- **Pie legal:** lo agrega el renderizador y no se puede quitar. Lleva «Recibes este correo porque te comunicaste con {negocio}» (o «…porque aceptaste recibir información…» para un Excel) y el enlace de baja. El HTML usa tablas, CSS en línea, 600 px, Arial y una versión de texto plano, con la marca **del negocio** y no la de SimpliaLeads.
- **Avisos que no bloquean** (`assessEmailContentRisk`): asunto todo en mayúsculas, palabras que vigilan los filtros, muchos «!», acortadores de enlaces, correo casi solo de imagen, asunto largo y falta de vista previa.
- **Imágenes:**
  - Se comprimen en el navegador a 1 200 px y 1 MB.
  - `upload_email_asset` valida el tipo por los primeros bytes (JPG, PNG, GIF o WEBP), con un máximo de 300 por negocio.
  - Se guardan en el bucket **público** `campaign-email-assets`, en `{org}/{uuid}.ext`, con fila en `campaign_email_assets` para que el borrado de negocio las encuentre.
- **«Enviarme una prueba»:**
  - Solo va a la cuenta de quien la pide o al buzón conectado.
  - Lleva `[Prueba]` en el asunto y valores de ejemplo.
  - Cuenta en el cupo y queda en `campaign_email_test_sends`.

## 6. Envío

Postgres decide y el worker envía, igual que WhatsApp. **No se agregó ningún cron.**

- **Claim:** `claim_email_campaign_recipients(p_total)` pasa a `sending` las programadas cuya hora llegó y marca `failed` los reclamos de más de 15 minutos (a lo sumo una vez). También omite a los que se dieron de baja después de cargarse la lista. Por cada negocio exige plan pagado, `can_run_organization_automation`, buzón conectado, ningún `blocked_until` vigente y que quede cupo. Entonces reclama `least(perRun, remainingToday)`. **El cupo se calcula en un solo lugar, `email_campaign_readiness`**, que es lo mismo que muestra la pantalla.
- **`claim_campaign_recipients` (WhatsApp) nunca reclama un correo:** su condición exige `kind = 'window'` o una plantilla de Meta aprobada. Lo vigila `campaignsParity`.
- **Worker:** `campaign-dispatch-worker/email-dispatch.ts` es un segundo bucle **en paralelo** al de WhatsApp, con el mismo tope de tiempo. Atiende hasta 4 negocios a la vez, envía en serie dentro de cada uno y pide un token por negocio y por corrida. Para cada destinatario:
  1. Toma la plantilla congelada y le pone las variables.
  2. Si falta un dato, lo omite (`skipped/missing_variable`).
  3. Arma el MIME con la baja en un clic.
  4. Lo envía por Gmail o Graph.
  5. Lo libera con `release_campaign_recipient`.
- **MIME para los dos proveedores** (`_shared/email-mime.ts`):
  - `From: "Nombre" <cuenta>` (sin cuenta conocida se omite y el proveedor pone la suya), `Reply-To`, asunto en RFC 2047 y `multipart/alternative`.
  - `List-Unsubscribe` y `List-Unsubscribe-Post: List-Unsubscribe=One-Click`.
  - Gmail recibe `raw` en base64url. **Graph recibe el MIME en base64 con `Content-Type: text/plain`** en `POST /me/sendMail`, porque el JSON de Graph solo acepta encabezados `x-` y se perdería `List-Unsubscribe`. Esto **no** contradice la regla de n8n («el correo a Microsoft usa JSON plano», `N8N_WORKFLOW.md` §10): esa regla prohíbe mandarle a Graph el JSON de Gmail con `{raw}`.
- **Errores del proveedor** (`classifyMailboxError`):

| Tipo | Ejemplos | Qué pasa |
|---|---|---|
| `invalid_recipient` | `Invalid To header`, `ErrorInvalidRecipients` | Ese envío queda `failed` y el correo entra a «No contactar» con motivo `invalid_address`. |
| `transient` | 5xx, sin respuesta | `retry`: vuelve a la cola en 5 minutos, con un máximo de 3 intentos. |
| `rate` | 429, `userRateLimitExceeded`, `ApplicationThrottled` | `pause_email_sending('rate_limited')`: buzón bloqueado 1 h, sin pausar campañas. |
| `daily` | `dailyLimitExceeded`, `ErrorQuotaExceeded` | `pause_email_sending('daily_limit')`: bloqueado 24 h, sin pausar campañas. |
| `auth` | `invalid_grant`, 401, `AADSTS700082`, secreto de Azure vencido | `pause_email_sending('email_auth_failed', infinity)`: **pausa** las campañas de correo del negocio y avisa. |
| `blocked` | API de Gmail deshabilitada, `550 5.7.708`, `ErrorMessageSubmissionBlocked` | `pause_email_sending('email_blocked', infinity)`: **pausa** y avisa. |

`pause_email_sending` devuelve los reclamados a la cola **sin gastar un intento**. El aviso al negocio es `CMP-EMAIL-PAUSED`: lo envía el SES de Simplia con el rol `operations` a `error_email`, o si no a `bot_events_email`, o si no al dueño, y solo cuando de verdad se pausó alguna campaña. Después de reconectar, el negocio presiona «Reanudar».

Si falta `CAMPAIGN_UNSUBSCRIBE_SECRET` no sale ningún correo, porque sin baja firmada no se envía. Si además hay una campaña de correo programada o enviándose, la corrida falla para que `cron-heartbeat-monitor` avise.

## 7. Baja

- **Token:** `{recipientId}.{HMAC-SHA256}`, en `_shared/campaign-unsubscribe.ts`, con el secreto global `CAMPAIGN_UNSUBSCRIBE_SECRET`. La URL no lleva el correo. **No se rota sin motivo:** al cambiarlo dejan de servir los enlaces de los correos ya enviados.
- **Botón de Gmail («Anular suscripción»):** el cliente de correo hace un POST con `List-Unsubscribe=One-Click` a la función pública `campaign-email-unsubscribe` (RFC 8058).
- **Enlace del pie:** abre la página pública **`/baja?t=…`** (`src/pages/UnsubscribePage.tsx`), que muestra el negocio y pide confirmar con un botón. **Un GET nunca da de baja**, porque los escáneres de enlaces de las empresas abren los enlaces de los correos. Por eso un GET a la función redirige a `/baja`.
- **La baja es por negocio:** queda en `campaign_suppressions` (correo, `unsubscribed`, `source_campaign_id`) y en `campaign_recipients.unsubscribed_at`. Se aplica al lanzar, al importar y en cada claim.
- Una prueba lleva `/baja?prueba=1`, y la página explica que es un correo de prueba.

## 8. Datos

Migración `20261120120000_email_campaigns.sql`:

| Objeto | Qué es |
|---|---|
| `campaigns.kind = 'email'`, más `email_template_id`, `email_snapshot`, `sender_name`, `reply_to` y `pause_reason` | La campaña de correo. `pause_reason` queda en `null` si la pausó una persona. |
| `campaign_recipients.email`, `unsubscribed_at` | Destinatario de correo (`channel = 'email'`). Restricción única `(campaign_id, email)`. |
| `campaign_imports.email_column`, `consent_attested_by/at` | Lista de Excel con correos y la declaración de consentimiento. |
| `campaigns.advisor_user_id`, `campaign_recipients.advisor_route_*` | Campaña de asesor (migración `20261217200000`): las respuestas pasan a «Leads por atender» de esa persona. Detalle en [`CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md`](CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md) §7 bis. **Límite:** la app no lee el buzón del negocio, así que la respuesta solo se detecta si entra a un inbox de Chatwoot con el mismo correo del contacto; el editor lo avisa. |
| `campaign_suppressions.email`, `source_campaign_id` | «No contactar» por correo. `phone_e164` pasa a ser nullable y la restricción única es `(organization_id, email)`. |
| `email_templates` | Plantillas por bloques. Se borran con `deleted_at`, y el nombre es único por negocio. |
| `campaign_email_assets` + bucket `campaign-email-assets` | Imágenes de las plantillas (bucket público, 1 MB). |
| `campaign_email_test_sends` | Pruebas enviadas: cuentan en el cupo y tienen tope diario. |
| `organization_email_sending_state` | Calentamiento (`first_campaign_send_at`) y bloqueos (`blocked_until`, `block_reason`). |
| `email_campaign_readiness(org)` | Requisitos y cupo. **Fuente única** para la UI y el claim. |
| `campaign_email_audience` / `_candidates` / `_audience_stats` / `_variable_coverage` | Audiencia del dashboard con correo. |
| `campaign_materialize_email_recipients`, `claim_email_campaign_recipients`, `pause_email_sending` | Lanzamiento y envío (solo `service_role`). |
| `billing_settings.campaign_limits.email` | `{tiers: {gmail_consumer, google_workspace, microsoft_365: {providerDailyLimit, dailyCap, perMinute}}, warmup: [...], runSeconds, testEmailsPerDay, assistantReserve: {percent, min}, assistantEmailsPerBooking}`. Sin `assistantReserve` (o roto) valen 20, 10 y 2. |
| `email_campaign_quota_split(...)` | Reparto del cupo entre el asistente y las campañas (migración `20261215150000`, §2). Más el índice `scheduled_appointments_org_created_idx`, que usa el conteo de reservas. |

La RLS es igual que en el resto de Campañas: el negocio lee con `can_access_organization_data`, y solo `service_role` escribe. Las tablas nuevas nunca se purgan por antigüedad (`logRetentionPolicy`). El borrado de negocio devuelve también las rutas de `campaign-email-assets` (§12 y [`BORRADO_DE_NEGOCIO.md`](../operacion/BORRADO_DE_NEGOCIO.md)).

**Cuenta conectada de Google:** desde esta versión, `buildGoogleCalendarAuthUrl` pide además `openid email` (permisos no sensibles), y `google-calendar-oauth-callback` guarda `connectedMailbox`, como ya hacía Microsoft.

## 9. Legal y consentimiento

- Cada correo lleva baja visible y en un clic. Gmail exige la baja en un clic para quien envía más de 5 000 correos al día; aquí va siempre.
- **Leads del dashboard:** son personas que escribieron al negocio. La base sería el interés legítimo con derecho de oposición (LOPDP de Ecuador, art. 16). **Está pendiente la consulta legal**, en `PROJECT_STATUS.md`. No hay reglas por país en el código.
- **Excel:** el negocio declara el consentimiento y queda registrado quién y cuándo. La acción `add_campaign_import_rows` se audita en `organization_action_log`.

## 10. Despliegue (hecho, 2026-11-23) y QA (pendiente)

Lo autorizó el dueño:

1. **Migración:** `20261120120000`, ensayada antes en producción dentro de una transacción con `rollback` (`supabase db query --remote -f …`, terminando en `rollback;`) y aplicada con `supabase db push`. Tipos regenerados con `node scripts/gen-database-types.mjs`: frente al parche manual solo cambió el orden de una relación.
2. **Secreto:** `CAMPAIGN_UNSUBSCRIBE_SECRET` creado con un valor aleatorio de 32 bytes. Nadie conoce su valor y no hace falta: si se pierde, se crea otro, pero los enlaces de baja de los correos ya enviados dejan de servir. `APP_BASE_URL` ya existía.
3. **Funciones**, con el `verify_jwt` leído del proyecto vivo:

   | Función | `verify_jwt` | Versión |
   |---|---|---|
   | `campaigns-api` | sí | 6 |
   | `campaign-dispatch-worker` | sí | 4 |
   | `google-calendar-oauth-callback` | no (`--no-verify-jwt`) | 57 |
   | `microsoft-oauth-callback` | no (`--no-verify-jwt`) | 12 |
   | `campaign-email-unsubscribe` (nueva) | no (`--no-verify-jwt`) | 1 |

   Comprobado en vivo: un GET sin token redirige (302) a `https://simplialeads.com/baja`, y un POST con un token inválido responde 400 «El enlace de baja no es válido o está incompleto», lo que confirma que el secreto está cargado.
4. **Frontend:** `npm run deploy:prod`.

**Estado inicial de los negocios de prueba** (`email_campaign_readiness`, 2026-11-23):

| Negocio | Proveedor | Cuenta identificada | Tipo | Cupo hoy (día 1 de calentamiento) | Cupo completo |
|---|---|---|---|---|---|
| Prodeseg Test | Google | No (conectado antes de `openid email`) | Gmail gratuito, asumido | 50 | 300 |
| Test 3 Leads SaaS | Google | No | Gmail gratuito, asumido | 50 | 300 |
| Test 4 | Microsoft 365 | Sí (`…@simplia9182.onmicrosoft.com`) | Microsoft 365 | 50 | 3 000 |

Prodeseg (el cliente real) usa Microsoft 365 con su dominio: 50 el primer día y 3 000 al terminar el calentamiento. Para que un negocio de Google muestre su cuenta y su cupo real (1 500 si es Workspace), tiene que reconectar el correo en Integraciones → Correo.

**QA en vivo:** Test 3 o Test 4, que tienen correo conectado. Antes hay que comprobar en la base su proveedor y `scheduling_mode`. Solo se envía a direcciones internas de Simplia. No llama a ningún modelo, así que no tiene costo de OpenAI.

1. Plantilla con imagen y botón, y «Enviarme una prueba». En Gmail, «Mostrar original»: SPF y DKIM en `pass`, `List-Unsubscribe` y `List-Unsubscribe-Post`.
2. Excel de 4 filas: una inválida, una repetida y una con una variable faltante. Comprobar `campaign_recipients`.
3. Baja con el botón de Gmail y con `/baja`, y comprobar `campaign_suppressions`. Al relanzar, debe salir `skipped/suppressed`.
4. Bajar `dailyCap` a 2 en `billing_settings`: la campaña se reparte en días. Después **restaurar** el valor.
5. Revocar el acceso en la cuenta de prueba: la campaña debe quedar `paused`, debe llegar `CMP-EMAIL-PAUSED` y, al reconectar y reanudar, debe seguir.
6. Si algún negocio de prueba usa Microsoft, repetir el paso 1 con Graph. Es el riesgo de §12: si Exchange quita `List-Unsubscribe`, se documenta como hallazgo negativo, y el enlace del pie sigue cumpliendo.

El reporte va en `docs/qa/REPORTE_QA_CAMPANAS_CORREO_<fecha>.md`.

## 11. Runbook

```sql
-- Requisitos y cupo de un negocio (lo mismo que ve la pantalla).
select public.email_campaign_readiness('<organization_id>');

-- Quitar a mano un bloqueo (por ejemplo, después de que el negocio arregló su cuenta y no reconectó).
update public.organization_email_sending_state
set blocked_until = null, block_reason = null
where organization_id = '<organization_id>';

-- Quiénes se dieron de baja de un negocio.
select email, reason, source_campaign_id, created_at
from public.campaign_suppressions
where organization_id = '<organization_id>' and email is not null
order by created_at desc;
```

`claim_email_campaign_recipients` **no es de solo lectura**: para inspeccionarlo, usa `begin; … rollback;`.

## 12. Hallazgos y trampas

- **La importación de Excel de WhatsApp podía fallar con 42P10.** `upsert(..., { onConflict: 'campaign_id,phone_e164' })` de PostgREST no puede usar un índice único **parcial** como árbitro sin el predicado. La migración lo reemplaza por una restricción única completa, que es equivalente porque los NULL no chocan entre sí. Las restricciones nuevas de correo nacen completas por lo mismo.
- **Apps de Google en estado «Testing»:** sus tokens de refresco vencen a los 7 días, y eso corta también los correos del asistente. La guía de Gmail no lo decía. Ahora el paso 6 pide elegir «Interno» en Workspace, o «Externo» y «Publicar app» con un Gmail, y en la app se ve como `email_auth_failed`.
- **No se ven rebotes ni respuestas:** con `gmail.send` no se puede leer la bandeja, y leerla exige un permiso restringido con CASA. Solo se detectan los errores que la API da al enviar. Los rebotes y las respuestas llegan a la bandeja del negocio.
- **No se miden aperturas ni clics, a propósito:** un píxel o un redirector desde un buzón personal empeoran la entrega. «Volvió a escribir» cuenta solo a los leads del dashboard que escribieron otra vez por chat.
- **Graph y `List-Unsubscribe`:** falta confirmar con un envío real que Exchange conserva el encabezado cuando va en MIME (QA §10, paso 6).
- **Imágenes y egress:** el bucket es público y está en el plan gratuito de Supabase. Si el egress crece, la salida es moverlas a R2, como los videos.
- **Borrado de negocio:** la lógica completa sigue en `purge_organization_data_legacy_20260820`. El contenedor `purge_organization_data` lee las rutas de `campaign_email_assets` **antes** de llamarla, porque la cascada borra esa tabla.

## 13. Pendiente

- Registrar cada correo que envía el asistente (hoy se estima por reservas, §2) y envolver en `try/catch` el envío de Gmail de `Send appointment confirmation` en `citas` para que un rechazo degrade a «sin correo» como el de Microsoft. Es un parche de n8n (`scripts/n8n_guarded_deploy.mjs`), no hecho.
- Varios remitentes (alias de Gmail o buzones compartidos de Microsoft): exige permisos más amplios.
- Ver rebotes y respuestas dentro de la app: exige un permiso restringido de Gmail con CASA.
- Mover las imágenes a R2 si el egress lo pide.
- Consulta legal sobre la base para escribirles a los leads del dashboard.
- QA en vivo (§10).
- Sumar el aviso `CMP-EMAIL-PAUSED` al catálogo de correos (`docs/email/email-catalog.json`), con su captura de evidencia. Lo genera `scripts/docs_generation/build_email_catalog.mjs`, que necesita un envío real.
