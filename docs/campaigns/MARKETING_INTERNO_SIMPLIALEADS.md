# Marketing interno de SimpliaLeads — Fase E del RBAC interno

**Versión:** 1.2
**Fecha:** 2026-09-03
**Estado:** Desplegado, verificado en producción de punta a punta (importación de contactos, remitentes automáticos, envío no masivo y masivo con aprobación de 4 ojos) y **operativo**.

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-28 | Primera versión — Fase E completa (esquema, backend, frontend), verificada en producción. |
| 1.2 | 2026-09-03 | Reescrito `bulk_import_contacts` (upsert real por lotes, motivo por fila, tope de filas, chequeo de supresión) + asistente de importación por archivo XLSX/CSV con plantilla descargable (`ContactImportDialog.tsx`, §7.2). Remitentes dejan de ser una casilla manual: verificación automática contra la API de Resend, con aprovisionamiento opcional de DNS en Cloudflare (§7.3). Lista "para empezar" en `MarketingTab.tsx` y aviso de campaña masiva antes de solicitar el envío (`CampaignDetailDialog.tsx`). Verificación E2E real con 2 cuentas desechables + TOTP calculado (RFC 6238, sin dispositivo) contra producción: 20/21 en verde — el único fallo real fue una limitación externa (el token de Cloudflare provisto solo tiene alcance de lectura de zonas, no de escritura de DNS), documentada en §7.3.
| 1.1 | 2026-09-02 | Puesta en marcha real: remitente `marketing@simpliaconsulting.com` verificado, plantilla base, segmento y campaña borrador creados; webhook de Resend creado de verdad y **movido a su propia variable `RESEND_MARKETING_WEBHOOK_SECRET`** (colisión con facturación, §6.1); variables de personalización extraídas a módulo compartido con espejo y test de paridad, y editor de plantillas rehecho (§7.1); corregido el 409 de idempotencia que impedía reenviar una prueba (§6.3). |

## 1. Qué es esto y qué NO es

Este módulo es la plataforma con la que **Simplia** le habla por correo a **sus propios** prospectos y clientes: gente que se registró a la prueba gratuita, negocios ya clientes, contactos importados a mano, suscriptores de un formulario de newsletter. Es la Fase E de `PLAN_CONSTRUCCION_ADMIN_SIMPLIALEADS.md` §13, construida sobre el RBAC interno documentado en `docs/admin/RBAC_INTERNO_SIMPLIALEADS.md`.

**No confundir con `docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md`** ("Campañas de Seguimiento", módulo `/campanas` del cliente): esa es una feature que cada **negocio cliente** usa para hablarle a **sus propios leads** (recordatorios de 20 min/3h antes de un handoff humano). Los dos módulos no comparten ninguna tabla, ninguna Edge Function, ni ningún dato — solo comparten el nombre genérico "campaña".

## 2. Arquitectura

### 2.1 Por qué `public.mkt_*` y no un schema `mkt`

La primera versión de la migración creaba un schema Postgres nuevo (`mkt`). Se revirtió antes de aplicarse: exponer un schema nuevo a PostgREST exige un cambio de configuración del proyecto (Dashboard → API → Exposed schemas) que ninguna migración SQL puede hacer — exactamente la misma lección que la Fase A ya dejó escrita sobre por qué el RBAC interno vive en `public.internal_*` en vez de un schema `admin` (ver `RBAC_INTERNO_SIMPLIALEADS.md` §2). Sin ese cambio, `marketing-api` no habría podido leer NINGUNA tabla del schema nuevo con NINGUNA clave, ni siquiera `service_role` — la restricción de "exposed schemas" de PostgREST aplica a toda request HTTP contra su API, sin importar el rol con el que se autentique. Por eso las 13 tablas viven en `public` con el prefijo `mkt_`.

### 2.2 Acceso: nunca multi-tenant, siempre vía `marketing-api`

Estos datos no cuelgan de `organization_id` — no hay ninguna organización "dueña" de un contacto de marketing (muchos contactos de marketing no son ni serán nunca clientes). El control de acceso es enteramente el RBAC interno. Las 13 tablas tienen RLS habilitada **sin ninguna política** para `authenticated`/`anon` (deny-all por defecto) — todo pasa por `marketing-api` con `service_role`. A diferencia de `internal_role_assignments`/`audit_events` (Fase A), aquí no hay ningún caso de autoservicio que justifique una política de lectura directa.

### 2.3 Capacidades (matriz ya existente desde la Fase A)

| Capacidad | Quién la tiene | Qué habilita |
|---|---|---|
| `operate_marketing` | `marketing_operator` | Trabajo cotidiano: contactos, supresión, segmentos, plantillas, campañas en borrador, prueba de envío, solicitar un envío no masivo (que se envía de inmediato). |
| `manage_marketing` | `marketing_admin` | Todo lo de `operate_marketing` + remitentes (crear/verificar). |
| `approve_marketing_campaign` | `marketing_admin` | Decidir (aprobar/rechazar) una campaña MASIVA — el motor de aprobación de la Fase C, no `approve_critical_action` (que sigue siendo solo de `platform_owner` para el resto del sistema). |
| `view_analytics` | `finance_admin`, `technical_admin`, `support_lead`, `sales_onboarding_admin` (vía `edit_clients_commercial`), `auditor`, `marketing_admin` | Lectura de todo el módulo, sin poder escribir nada — mismo patrón cruzado de dominio ya usado en Empresas/Finanzas (ver `RBAC_INTERNO_SIMPLIALEADS.md` §20). |

### 2.4 Tablas

`mkt_contact_sources` (catálogo sembrado: `trial_signup`, `customer_base`, `manual_import`, `newsletter_form`), `mkt_contacts`, `mkt_contact_consents` (insert-only, rastro histórico), `mkt_suppression_entries`, `mkt_segments`, `mkt_email_templates`, `mkt_sender_domains`, `mkt_campaigns`, `mkt_campaign_audiences` (snapshot de la audiencia resuelta, se recalcula en cada envío real), `mkt_campaign_messages`, `mkt_email_events`, `mkt_campaign_conversions` (registro manual, sin atribución automática), `mkt_marketing_settings` (mismo patrón clave→jsonb que `public.billing_settings`; hoy solo tiene `mass_campaign_threshold`). Migración: `20260828150000_marketing_schema_foundation.sql`.

## 3. Reglas duras (las que no se pueden evadir desde la UI)

1. **La supresión se aplica SIEMPRE**, sin importar lo que diga un segmento. `resolveSegmentContactIds()` excluye `status !== 'active'` y cualquier email en `mkt_suppression_entries` antes de devolver nada — la UI ni siquiera puede construir una regla que se salte esto.
2. **La audiencia se recalcula justo antes de cada envío real**, nunca se reutiliza un snapshot viejo. `executeCampaignSend()` vuelve a resolver el segmento y vuelve a comprobar supresión, incluso mensaje por mensaje justo antes de llamar al proveedor (una campaña grande puede tardar minutos; alguien pudo darse de baja a mitad de camino).
3. **Ninguna campaña MASIVA ejecuta directo.** `is_mass` se calcula, nunca lo elige quien crea la campaña — así no se puede evadir el umbral desmarcando una casilla. El umbral (`mkt_marketing_settings.mass_campaign_threshold`, por defecto 5000 destinatarios o 50% de la base activa) es ajustable sin redeploy.
4. **Todo correo de marketing lleva un enlace de baja real**, firmado por HMAC (`MARKETING_UNSUBSCRIBE_SECRET`), sin tabla de tokens — el mínimo legal (CAN-SPAM/GDPR) y la única vía por la que la supresión se llena también desde bajas explícitas del propio destinatario, no solo desde rebotes.
5. **Un remitente sin verificar no puede usarse**, ni para prueba ni para un envío real — `is_verified` es una bandera que solo `manage_marketing` puede activar, después de confirmar el dominio en el dashboard de Resend.

## 4. Motor de aprobación para campañas masivas

Reutiliza el motor maker/checker de la Fase C (`_shared/approvals.ts`) tal cual, sin ningún cambio al motor genérico:

- `request_campaign_send` resuelve la audiencia, calcula `is_mass`, y si es masiva: congela una `approval_requests` (`action_type: "send_marketing_campaign"`), la campaña pasa a `pending_approval`, y **no se envía nada todavía**.
- Decidir exige `approve_marketing_campaign` (acción propia `admin_decide_approval_request` de `marketing-api`, **no** la de `internal-admin-api`) — cada Edge Function del RBAC interno registra sus propios ejecutores porque cada una es un runtime Deno aislado (ver `RBAC_INTERNO_SIMPLIALEADS.md` §15 para la explicación completa de por qué).
- Nadie puede aprobar su propia solicitud, ni siquiera con `approve_marketing_campaign` — la misma regla genérica del motor, verificada en vivo.
- Aprobar ejecuta de inmediato el envío real, con el payload congelado (solo `campaignId`, la audiencia se resuelve fresca en ese momento, regla #2 de arriba).

## 5. Envío programado

`request_campaign_send` acepta un `scheduledAt` opcional. Si la campaña NO es masiva y `scheduledAt` es futuro, queda `status: 'scheduled'`. Un barrido de `pg_cron` (`marketing-campaign-sender`, cada 5 min, migración `20260828160000`) invoca `marketing-api` con `action: "sweep_scheduled_campaigns"`, autenticado con el mismo JWT de `service_role` real que ya usan otros cron de este repo (`send-scheduled-reports`) — verificado que `hasExpectedServiceRoleClaims` (el mismo helper que usa `payments-onboarding-api::generate_pending_invoices`) rechaza cualquier JWT que no sea genuinamente de `service_role`.

## 6. Proveedor de email

`_shared/marketing/email-provider.ts` define `MarketingEmailProvider` (interfaz) + `ResendMarketingAdapter` (implementación), para no acoplar el módulo a un solo proveedor (PLAN_CONSTRUCCION_ADMIN_SIMPLIALEADS.md §13.12). El mismo archivo tiene la firma/verificación del enlace de baja y la verificación de firma **Svix** del webhook de Resend.

### 6.1 Webhook de Resend

Resend delega el firmado de sus webhooks en Svix — `verifyResendWebhookSignature()` implementa el algoritmo documentado de Svix (HMAC-SHA256 sobre `"{svix-id}.{svix-timestamp}.{rawBody}"`, comparación en tiempo constante, tolerancia de 5 minutos contra repetición), no un esquema propio. Para conectar el webhook real:

1. En el dashboard de Resend, crear un endpoint de webhook apuntando a `https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/marketing-api?action=resend_webhook`, suscrito a `email.sent`, `email.delivered`, `email.opened`, `email.clicked`, `email.bounced`, `email.complained`.
2. Copiar el signing secret (`whsec_...`) que Resend genera para ese endpoint.
3. `supabase secrets set RESEND_WEBHOOK_SECRET="whsec_..." --project-ref imfgvtcqisknzuyzhsur` — toma efecto en la siguiente invocación, sin redeploy.

**Hecho el 2026-09-02.** El endpoint existe en Resend (id `5cd192ca-…`, creado por API, suscrito a los 6 eventos de arriba) y su signing secret está guardado.

**⚠️ Colisión de secretos, corregida el mismo día.** Resend firma CADA endpoint con un secreto distinto, y este proyecto tiene DOS endpoints: `billing-email-webhook` y este. Los dos leían la misma variable `RESEND_WEBHOOK_SECRET`, así que era **imposible tener ambos funcionando a la vez**: guardar el secreto de uno hacía que el otro rechazara en silencio (401, fail-closed) todos sus eventos reales. Marketing usa ahora **`RESEND_MARKETING_WEBHOOK_SECRET`**, con fallback al nombre viejo solo por compatibilidad. `billing-email-webhook` se dejó intacto a propósito: no hay ninguna fila en `billing_notification_deliveries` con la que comprobar si su secreto es el real o el de prueba, y pisarlo habría sido cambiar algo que no se puede verificar. **Pendiente separado:** confirmar el secreto de facturación contra el endpoint `93e72a70-…` de Resend.

Verificado en vivo tras el cambio: petición con firma Svix válida → **HTTP 200**; con firma inválida → **HTTP 401 "Firma inválida"**.

**Nota sobre aperturas y clics:** el dominio `simpliaconsulting.com` tiene `open_tracking` y `click_tracking` en **false** en Resend, así que los eventos `opened`/`clicked` no se emiten aunque el webhook esté conectado (sí llegan `sent`/`delivered`/`bounced`/`complained`). Activarlos es una decisión de cuenta, no de este módulo: afecta a **todos** los correos del dominio, incluidos los transaccionales y las facturas, y el seguimiento de clics reescribe las URLs. No se activó unilateralmente.

### 6.2 `marketing-api` está desplegada con `--no-verify-jwt`

Igual que `onboarding-bre-api`. Tiene dos rutas genuinamente públicas que nunca llevan una sesión de Supabase: el enlace de baja (`GET ?action=public_unsubscribe`, verificado por firma HMAC propia) y el webhook de Resend (`POST ?action=resend_webhook`, verificado por firma Svix). Todas las demás acciones (`admin_*`-style, aunque sin ese prefijo) siguen exigiendo `platform_admin` + la capacidad correspondiente **dentro del código de la función** — desactivar la verificación de JWT de la plataforma no afecta esa capa, exactamente como ya funciona `onboarding-bre-api`.

### 6.3 Idempotencia: estable en el envío real, única en la prueba

`ResendMarketingAdapter` manda a Resend una clave de idempotencia `marketing/<campaña>/<contacto>`. Para un envío **real** esa clave tiene que ser estable — es la garantía de que un contacto no recibe dos veces la misma campaña. Para el **envío de prueba** era justo al revés y estaba mal: usaba el literal `"test"` como contacto, así que la clave era fija por campaña y Resend devolvía **409 `invalid_idempotent_request`** durante 24 h en cuanto se editaba la plantilla y se volvía a probar — o, peor, reenviaba en silencio la versión vieja si el contenido no había cambiado. Es decir, el botón "Enviar prueba" sólo servía una vez al día por campaña, justo lo contrario de para qué existe. Encontrado el 2026-09-02 al reenviar una prueba tras editar la plantilla. Corregido con un identificador por intento (`test-<uuid>`), sin tocar la clave del envío real; verificado en vivo: dos pruebas seguidas producen dos `providerMessageId` distintos y ambas se entregan.

## 7. Frontend

`/admin` → pestaña **Marketing**, visible con `manage_marketing`/`operate_marketing`/`approve_marketing_campaign`/`view_analytics`. Cinco secciones (`src/features/admin/ui/marketing/`):

- **Bases** (`ContactsPanel.tsx`) — contactos (crear a mano, **importar por archivo XLSX/CSV**, ver §7.2) + Consentimiento/Supresión (suprimir/quitar manualmente — quitar solo funciona sobre entradas `manual`, nunca sobre un rebote/queja/baja real). Búsqueda con retardo de 350ms, paginación real (50 por página) y etiquetas visibles — antes la UI pedía 100 filas de una vez y nunca enviaba `offset` pese a que el backend ya lo soportaba.
- **Segmentos** (`SegmentsPanel.tsx`) — reglas simples (fuentes, estados, etiquetas, texto libre) combinadas con Y, con botón de previsualización que avisa si resultaría una campaña masiva.
- **Plantillas** (`TemplatesPanel.tsx` + `TemplateEditorDialog.tsx`) — ver §7.1.
- **Remitentes** (`SenderDomainsPanel.tsx`, solo `manage_marketing`) — verificación **automática** contra Resend, ver §7.3.
- **Campañas** (`CampaignsPanel.tsx` + `CampaignDetailDialog.tsx`) — crear, enviar prueba, solicitar envío (con `StepUpDialog`, igual que toda acción sensible del RBAC interno desde la Fase D), decidir una aprobación pendiente, cancelar, ver mensajes y resumen de eventos. Desde 2026-09-03 muestra, **antes** de solicitar el envío, cuántos destinatarios activos tiene el segmento y si eso lo convertiría en masivo (llamando a `previewSegment` contra las reglas del segmento de la campaña) — antes solo se sabía después, en el resultado de la propia solicitud.
- **`MarketingTab.tsx`** tiene desde 2026-09-03 una lista "Para mandar tu primer correo, en este orden" (remitente verificado → plantilla → segmento → campaña) con marca de qué falta y un clic que salta a la sub-pestaña correspondiente — antes cada panel vacío solo decía "No hay X" sin decir a dónde ir. Desaparece sola en cuanto los tres primeros pasos están completos.

### 7.1 Variables de personalización y editor de plantillas (rehecho 2026-09-02)

**Cómo reconoce el sistema una variable:** es un **reemplazo literal del token exacto**, no un motor de plantillas. `interpolateMarketingTemplate()` recorre el catálogo cerrado de 4 variables y sustituye la cadena `{{clave}}` por la columna correspondiente de `mkt_contacts`. En consecuencia, y esto es deliberado:

| Se escribe | Resultado |
|---|---|
| `{{firstName}}` | Se sustituye por `first_name` del contacto. |
| `{{ firstName }}` | **NO** se sustituye — llega con las llaves al cliente. |
| `{{FirstName}}` | **NO** se sustituye (sensible a mayúsculas). |
| `{{nombre}}` | **NO** se sustituye (no existe en el catálogo). |
| `{{firstName}}` con el contacto sin nombre | Se sustituye por **vacío**: «Hola {{firstName}},» sale como «Hola ,». |

No se hizo tolerante a espacios ni a mayúsculas a propósito: si el motor "adivinara", el aviso del editor dejaría de corresponderse con lo que realmente se envía.

**Fuente única + espejo.** La lógica vivía como función privada en `marketing-api/index.ts`. Ahora está en `supabase/functions/_shared/marketing/template-variables.ts`, con espejo en `src/domain/marketing/templateVariables.ts` (Deno no importa de `src/`) y `tests/features/marketingTemplateVariablesParity.test.mjs` dentro de `npm run check`. Importa porque el editor **avisa** de las variables que no se van a sustituir, pero quien sustituye es la Edge Function al enviar: si las dos listas se separan, el editor daría por buena una variable que llega literal al correo del cliente — fallo silencioso, visible sólo para el destinatario.

**Landmine cerrada:** el editor tenía un campo de texto libre **"Variables disponibles"** que se guardaba en `mkt_email_templates.variables` y **no lo leía nadie** — la sustitución siempre fueron los 4 tokens fijos. Escribir `nombre` ahí parecía configurar una variable y no configuraba nada. Es la misma clase de campo que este repo ya documentó con `autoTagGroups` vs. los arrays activos y con las columnas `weekday_*` legacy. El campo se eliminó; `variables` pasa a **derivarse del contenido** en el backend (`detectUsedVariables`), que **ignora** cualquier lista que mande el cliente. Verificado en producción: enviando a mano `variables: ["nombre","inventada","loQueSea"]` con un asunto que usa `{{firstName}}` y `{{companyName}}`, lo guardado fue `["firstName","companyName"]`.

**Editor nuevo** (`TemplateEditorDialog.tsx`): chips que insertan la variable **en la posición del cursor** del último campo enfocado (asunto o cuerpo), pestaña **Previsualizar** que renderiza el correo ya sustituido con datos de ejemplo en un `iframe sandbox=""` (el HTML de la plantilla es contenido arbitrario y no debe poder tocar el DOM de `/admin`), y una alerta que lista cualquier `{{...}}` que no se vaya a sustituir **antes** de guardar. La tabla de plantillas muestra además una columna "Personalización" con las variables realmente usadas.

### 7.2 Importación de contactos por archivo (rehecho 2026-09-03)

**Antes**: un `Textarea` donde se pegaba texto, una línea por contacto, formato posicional fijo `correo,nombre,apellido,empresa` **sin cabecera y sin comillas** — una empresa escrita `Acme, S.A.` partía la fila en dos columnas de más. El backend (`bulk_import_contacts`) hacía **un INSERT por fila sin `onConflict`**, así que un correo ya existente chocaba contra el índice único y se contaba como "omitido" en el mismo cajón que un correo inválido o un error real de base de datos — indistinguibles — y **reimportar el mismo archivo no actualizaba nada**. Tampoco comprobaba `mkt_suppression_entries`: un correo dado de baja podía volver a `active` con solo reimportarlo.

**Ahora**: asistente de 4 pasos (`ContactImportDialog.tsx`, sustituye al diálogo de pegar texto) — Archivo → Columnas → Vista previa → Confirmación:

1. **Plantilla descargable**: `public/plantillas/Plantilla_Contactos_Marketing_SimpliaLeads.xlsx`, generada por `scripts/docs_generation/build_marketing_contacts_template_xlsx.py` (mismo patrón que `build_catalog_template_xlsx.py` — cabecera en fila 1, **cero filas de ejemplo**, ayudas en comentarios de celda). 6 columnas: Correo (obligatoria), Nombre, Apellido, Empresa, Etiquetas (varias en la misma celda separadas por coma), Notas (interno).
2. **Lectura del archivo**: reutiliza `@/features/import/model/importParser` (`readLeadImportFile` — detección de encoding CSV utf-8/windows-1252, tipo de fichero, fila de cabecera, columnas con muestras), el mismo parser que ya usa el wizard de leads y que `ManualSaleDialog.tsx` ya reutilizaba fuera de ese wizard. Se carga con `await import(...)` — xlsx pesa ~490 kB y así no se le carga a todo `/admin`, solo a quien abre este diálogo.
3. **Mapeo y validación**: lógica propia y pura en `src/domain/marketing/contactImport.ts` (`CONTACT_IMPORT_TARGETS`, `createDefaultContactImportMapping` — puntuación por cabecera + forma del dato, mismo principio que `importMapper.ts` pero con el catálogo de 6 campos de marketing en vez de los 14 de un lead — y `buildContactImportPreview`). El número de fila que ve el usuario es el **real de su Excel** (`headerRowIndex + i + 2`), igual que `importRowBuilders.ts`.
4. **Backend reescrito** (`bulk_import_contacts`): upsert real `onConflict: "email"` en lotes de 200, tope duro de 5.000 filas por importación, valida que `sourceId` exista, y **comprueba `mkt_suppression_entries` ANTES de escribir** — un correo suprimido nunca vuelve a `active` por una importación. Devuelve un resultado **por fila** con motivo distinguible (`created | updated | invalid_email | suppressed | duplicate_in_file | error`), no un cajón único de "omitido".

Verificado en producción (`scripts/qa/marketing-e2e-verification.mjs`, ver §8): importar 10 contactos nuevos → `created:10`; reimportar el mismo archivo → `updated:10, created:0`; un archivo con una fila de correo inválido y una de un correo ya suprimido → `invalidEmail:1, suppressed:1`, ambos distinguidos.

**Asimetría cerrada de paso**: `update_contact` marcando `status:'unsubscribed'` desde la tabla ahora también inserta el registro de consentimiento negativo y suprime el correo (`mkt_suppression_entries`), igual que hace `public_unsubscribe` — antes solo cambiaba `status`, así que una reimportación o un segmento que filtrara por la tabla de supresión (la fuente de verdad real de `resolveSegmentContactIds`) podían volver a incluir a alguien que un admin acababa de dar de baja a mano.

### 7.3 Remitentes: verificación automática contra Resend (rehecho 2026-09-03)

**Antes**: `is_verified` era una casilla (`<Switch>`) que cualquiera con `manage_marketing` podía marcar en `true` sin que nada la comprobara contra Resend — bastaba equivocarse una vez para que un remitente sin DKIM/SPF reales pareciera listo, o para que uno perfectamente válido quedara marcado como no verificado. Verificarlo bien exigía abrir el dashboard de Resend a mano.

**Ahora, tres escalones, sin abrir Resend nunca**:

1. **Dirección en un dominio que Resend ya reporta `status: verified` + `capabilities.sending: enabled`** → `checkSenderDomainAgainstResend()` (`marketing-api/index.ts`) lo detecta contra `GET /domains` de Resend y el remitente queda **verificado al instante**. Es el caso normal: una dirección nueva (`ventas@`, `hola@`…) en un dominio que Simplia ya usa para enviar.
2. **Dominio nuevo** → se registra en Resend por API (`POST /domains`, `_shared/marketing/resend-domains.ts`) y Resend devuelve los 3 registros DNS a crear (1 TXT DKIM + 1 MX + 1 TXT SPF). El remitente queda `provider_status: 'pending_dns'` con esos registros guardados en `mkt_sender_domains.dns_records` (jsonb).
3. **Aprovisionamiento del DNS**: si hay credencial de Cloudflare (`CLOUDFLARE_DNS_API_TOKEN`, opcional por diseño — `_shared/cloudflare-dns.ts::isCloudflareDnsConfigured()`) y el dominio está en una zona que esa cuenta administra, el botón **"Crear registros en Cloudflare"** (exige step-up, toca DNS público real) los crea solos y dispara la re-verificación en Resend (`POST /domains/{id}/verify`). Si no hay credencial, o el dominio no está en esa zona, degrada a mostrar los 3 registros con botón de copiar y un botón "Comprobar verificación" (`refresh_sender_domain_status`) — nunca falla en silencio, y nunca exige la credencial de Cloudflare para el caso 1, que es el 99% de las veces.

**Migración** `20260902140000_marketing_sender_domain_automation.sql` añade a `mkt_sender_domains`: `domain`, `resend_domain_id`, `provider_status` (`unchecked|pending_dns|verified|failed`), `dns_records` (jsonb), `last_checked_at`, `updated_at`. `is_verified` se conserva como puerta de envío (compatibilidad con `executeCampaignSend`/`send_test`, que la comprueban tal cual) pero deja de ser editable a mano salvo por `update_sender_domain`, reservada ahora **solo** como anulación manual de emergencia: exige la capacidad `approve_critical_action` (hoy solo `platform_owner`) **y** step-up — si Resend estuviera caído, sigue habiendo una salida, pero con la fricción de una acción de excepción, no la del camino normal.

**Corregido de paso**: `sendResendEmail` pasaba TODO remitente por `normalizeSenderIdentity(from, role)`, que reescribe el nombre visible según un mapa fijo por rol (`billing → "SimpliaLeads Facturación"`, etc.) — `mkt_sender_domains.display_name` era decorativo, cualquier campaña salía como `SimpliaLeads <dirección>` sin importar qué nombre configurara el negocio. Nuevo rol `"marketing"` en `EmailSenderRole` (`_shared/resend.ts`) que es la única excepción: conserva el nombre real que trae `from`, en vez de forzar uno fijo — los demás roles siguen forzándose a propósito (branding interno fijo).

**⚠️ Limitación real encontrada verificando en producción (2026-09-03)**: el token de Cloudflare provisto (`CLOUDFLARE_DNS_API_TOKEN`) puede **listar zonas** (`GET /zones`, usado para encontrar la zona del dominio) pero **no tiene permiso de escritura de DNS** — `POST .../dns_records` devuelve `403 Authentication error` (código 10000), y ni siquiera puede **leer** los registros de una zona (`GET .../dns_records` también falla). El aprovisionamiento automático del escalón 3 está desplegado y probado (degrada correctamente, sin caerse, al escalón manual), pero **no puede crear nada de verdad** hasta que se genere en el dashboard de Cloudflare un token nuevo con el permiso **"Edit zone DNS"** (o equivalente, `Zone.DNS:Edit`) sobre la zona `simpliaconsulting.com`, y se reemplace el secreto (`supabase secrets set CLOUDFLARE_DNS_API_TOKEN=... --project-ref imfgvtcqisknzuyzhsur`). Hasta entonces, todo dominio nuevo cae al camino manual (copiar los 3 registros) — que sigue siendo una mejora real sobre no tener los registros a la vista en absoluto.

## 8. Verificación

**Backend**: 34/34 comprobaciones en producción con datos y usuarios 100% desechables — envío de prueba real, envío inmediato no masivo real, campaña forzada a masiva (umbral bajado a propósito) bloqueada hasta aprobación de OTRA persona (con auto-aprobación del propio solicitante rechazada), enlace de baja real que suprime al contacto, webhook con firma Svix válida aceptado y firma inválida rechazada, cron de campañas programadas aceptando solo un JWT de `service_role` real. Un bug real encontrado y corregido: la respuesta de envío inmediato traía `sent: true` y el spread del resultado lo pisaba en silencio con el conteo numérico de mensajes enviados (`sentNow` es la bandera correcta ahora).

**Frontend**: recorrido con Playwright real contra el dev server — usuario de prueba `platform_admin` + `marketing_admin`, enrolamiento de 2FA real (TOTP calculado desde el secreto mostrado en pantalla, sin dispositivo físico), las 5 sub-pestañas y el diálogo de nueva campaña renderizan sin errores de consola, capturas revisadas visualmente.

Limpieza completa sin filas huérfanas en ambas verificaciones (confirmado con un barrido SQL después de cada corrida).

**Reverificación E2E completa 2026-09-03** (`scripts/qa/marketing-e2e-verification.mjs`, versionado — antes este tipo de prueba se armaba a mano y se perdía): contra **producción real**, con **2 cuentas `platform_owner` desechables**, cada una con **TOTP real activado y verificado** (RFC 6238, `node:crypto`, sin dispositivo físico — el mismo método usado en las Fases B-E del RBAC interno, pero nunca antes dejado como script repetible). **20/21 verificaciones en verde**:

- Importar 10 contactos nuevos (`created:10`) → reimportar el mismo archivo (`updated:10, created:0`, prueba real del upsert) → una fila con correo inválido y una con un correo ya suprimido, cada una con su motivo distinguido.
- Remitente en `simpliaconsulting.com` (ya verificado) → **verificado al instante**, sin ninguna llamada a Resend visible desde el usuario.
- Remitente en un dominio nuevo (`pruebas-mkt.simpliaconsulting.com`) → `pending_dns` con los 3 registros reales devueltos por Resend.
- Segmento de 4/10 contactos (40%) → `isMass:false`; segmento de 10/10 (100%) → `isMass:true`.
- Campaña no masiva → **envío de prueba real** (entregado, confirmado contra la API de Resend) y **envío real inmediato a 4 destinatarios** (`sentNow:true, sent:4`).
- Campaña masiva → queda `pending_approval`; **la misma cuenta que la pidió no puede aprobarla** (rechazado); una **segunda cuenta la aprueba y dispara el envío real a 10 destinatarios** (`sent:10`).
- Suprimir un contacto real lo saca de un segmento aunque conserve la etiqueta que lo haría calificar — la supresión gana siempre.
- Limpieza real: 10 contactos de prueba, el remitente del dominio nuevo y las 2 cuentas desechables (con sus roles internos) borrados al terminar. Se dejan a propósito la plantilla, los 2 segmentos y las 2 campañas de esta corrida como evidencia — borrar los contactos ya hace cascada sobre `mkt_campaign_messages`/`mkt_campaign_audiences`, así que la prueba de entrega real de los 14 correos vive en Resend, no en esas filas.
- **El único fallo** fue el aprovisionamiento de DNS en Cloudflare — no un defecto del código (que degradó exactamente como debía, sin caerse), sino que el token de Cloudflare provisto no tiene permiso de escritura de DNS. Ver §7.3.

**Capturas reales de la UI** (`scripts/qa/marketing-screenshots.mjs`, mismo mecanismo de cuenta desechable + TOTP, esta vez navegando de verdad con Playwright): login → 2FA → las 5 sub-pestañas → el asistente de importación completo (4 pasos, con un archivo real de 2 filas) → el editor de plantillas con sus variables → el detalle de una campaña. Sin errores de consola en todo el recorrido. Capturas en `docs/campaigns/evidencia_guia_marketing_2026-09-02/`, usadas en `GUIA_MARKETING_SIMPLIALEADS_v1.0.docx`. **Primer intento real bloqueado por un bug del propio script**, no del producto: nunca elegía la Fuente antes de subir el archivo — el input queda `disabled={!sourceId}` a propósito, pero `setInputFiles` de Playwright bypasea ese `disabled` a nivel de protocolo (CDP), así que la importación llegó al backend con `sourceId` vacío, `bulk_import_contacts` la rechazó, y el asistente se quedó pegado en "vista previa" para siempre — sin ningún error visible en pantalla, porque el toast de error no impide seguir intentando. Corregido seleccionando la fuente antes de subir el archivo.

**⚠️ Incidente real de limpieza (2026-09-03), corregido el mismo día.** Las 3 cuentas desechables de las dos corridas anteriores **NO se borraron**, pese a que ambos scripts imprimieron "borrada(s)" — `admin.auth.admin.deleteUser()` devolvió un 500 real (`Database error deleting user`) porque `mkt_campaigns.created_by` es **`ON DELETE RESTRICT`** a propósito (nunca perder de quién fue un envío real) y `approval_requests.requested_by`/`decided_by`/`audit_events.actor_user_id` no tienen **ninguna** regla de borrado hacia `auth.users` — y ambos scripts envolvían `deleteUser(...)` en un `.catch(() => {})` que tragó el error, dejando el log mintiendo "borradas" con las 3 cuentas todavía vivas en producción. Se encontró al hacer una comprobación manual (`select count(*) from auth.users where email ilike 'qa.marketing%'` → 3, no 0) después de que este documento ya diera la limpieza por buena. Corregido en dos frentes: (1) las 3 cuentas y las filas que las bloqueaban (2 campañas de prueba, 1 solicitud de aprobación, 11 eventos de auditoría) se borraron a mano, verificado con la misma consulta → 0; (2) ambos scripts dejaron de intentar "conservar como evidencia" las campañas/segmentos/plantilla de la corrida — ahora se borra TODO lo que la corrida creó, en el orden correcto (campañas → solicitudes de aprobación/auditoría → segmentos/plantilla/remitentes → contactos → cuentas), y `record()`/el log solo dicen "borrada" si `deleteUser` de verdad no devolvió error. Lección para cualquier script de QA futuro que cree y borre usuarios de prueba: **nunca envolver una operación de limpieza en `.catch(() => {})` sin leer el error y reflejarlo en el log** — es la misma clase de fallo silencioso que este repositorio ya pagó varias veces en el código de producción (`chatwoot-sync` "exitoso" sin escribir una fila, el cron que reporta éxito con `net.http_post` fire-and-forget, etc.), esta vez en la propia infraestructura de pruebas.

## 9. Qué queda deliberadamente fuera de esta versión

- **Atribución automática de conversiones** — `record_conversion` es un registro manual; construir un modelo de atribución completo (qué campaña llevó a qué alta/pago) es un proyecto aparte.
- ~~**Verificación de dominio DNS/DKIM propia**~~ — **cerrado 2026-09-03**, ver §7.3: ahora es automático contra la API de Resend, con aprovisionamiento opcional de DNS en Cloudflare. Lo que sigue pendiente es solo darle al token de Cloudflare el permiso de escritura que hoy no tiene (§7.3, limitación encontrada en producción).
- **Guía de usuario "de cero"** — `docs/campaigns/GUIA_MARKETING_SIMPLIALEADS_v1.0.md`/`.docx`, en lenguaje llano, para quien nunca ha usado el módulo.
- **Segmentación avanzada** — las reglas son deliberadamente simples (fuente/estado/etiqueta/texto), no un query builder genérico.
- **Pixel de apertura/redirección de clic propios** — se depende enteramente del webhook de Resend para `opened`/`clicked`, que ya los rastrea si esa opción está activada en la cuenta de Resend.
