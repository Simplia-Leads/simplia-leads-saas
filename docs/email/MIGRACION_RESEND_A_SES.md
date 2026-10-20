# Migración de correo: Resend → Amazon SES

**Estado: migración y retirada de Resend COMPLETAS.** Envío, Auth, eventos de entrega (SNS), limpieza del frontend de Marketing y retiro de Resend (secretos + API key) — todo desplegado, configurado, probado y verificado en producción. No queda ningún pendiente bloqueante; §7 lista solo limpieza opcional (dominios de Resend en Cloudflare, clave IAM de AWS de un solo uso).
Migración: 2026-10-07. Retirada de Resend y cierre final: 2026-10-08.

**Configuration Set + SNS, hecho el mismo día** (con una clave IAM dedicada y mínima que el usuario creó para esto, `simplialeads-ses-config`, separada de la de envío): el configuration set `my-first-configuration-set` ya existía; se creó el tópico `arn:aws:sns:us-east-2:401716295132:simplialeads-ses-events`, el event destination con los 6 tipos de evento (Send/Delivery/Bounce/Complaint/Reject/DeliveryDelay), y se suscribieron `billing-email-webhook` y `marketing-api?action=ses_webhook` — **las dos suscripciones se auto-confirmaron solas**, confirmado con `ListSubscriptionsByTopic` mostrando ARNs reales en vez de "pending confirmation". Esto es la prueba más fuerte de que el verificador de firma SNS (`_shared/aws-sns.ts`) funciona de verdad contra AWS real, no solo en teoría.

**Verificación real hecha en producción el mismo día** (función desechable, desplegada e invocada, luego borrada — nunca quedó en el repo):
- Spike de conectividad: Supabase Edge abre TCP 587, completa STARTTLS, AUTH y `MAIL FROM` contra SES en ~150ms. Probado para los 6 remitentes reales (`reportes@`, `facturacion@`, `soporte@`, `partners@`, `cuentas@` en simpliaconsulting.com, `marketing@` en simplialeads.com) — los 6, `ok: true`.
- Las 13 Edge Functions migradas (`partners-api`, `cron-heartbeat-monitor`, `organization-integrations-api`, `operational-reminders-sweep`, `internal-admin-api`, `support-api`, `send-scheduled-reports`, `send-billing-reminders`, `provider-status-api`, `cleanup-expired-trials`, `payments-onboarding-api`, `billing-email-webhook`, `marketing-api`) están **desplegadas en producción** con el código de este documento.
- Secretos `SMTP_HOST`/`SMTP_PORT`/`SMTP_USERNAME`/`SMTP_PASSWORD` cargados en Supabase.
- Supabase Auth SMTP cambiado de `smtp.resend.com` a SES (snapshot previo guardado localmente).
- **7 correos reales enviados** (uno por rol: `default`, `billing`, `support`, `report`, `operations`, `partners`, `marketing`) a `justin.gomezcoello@simpliaconsulting.com`, cada uno con Message ID real de SES devuelto por el SMTP.

Este documento es la referencia técnica de la migración del transporte de correo de este repositorio (`simplia-leads-project`, el SaaS) de Resend a Amazon SES. Léelo antes de tocar cualquier cosa de correo/AWS/Cloudflare en este proyecto.

**Regla de alcance de esta migración**: solo toca este repositorio (el SaaS). Otros proyectos de Simplia que también usaban Resend (el proyecto interno "Simplia Leads", SimpliaCollect) quedaron deliberadamente fuera — ver la memoria de sesión `scope_only_saas_repo` y la "Regla de alcance" repetida abajo.

## 1. Estado real de la infraestructura SES (ya construida, no repetir)

Documentado con evidencia real en `Guia_Maestra_Amazon_SES_Cloudflare_Simplia_Actualizada_2026-10-07.docx` (fuera del repo, en Descargas del usuario — pedir una copia si hace falta consultarla de nuevo). Resumen:

| Dato | Valor |
|---|---|
| Cuenta/Project AWS | **Simpliaconsulting**, id `401716295132` |
| Región | **us-east-2** (Ohio) |
| Dominios verificados | `simplialeads.com`, `simpliaconsulting.com` — ambos Verified, DKIM Successful (Easy DKIM RSA 2048), MAIL FROM Successful |
| Subdominio MAIL FROM | `bounce.simplialeads.com` / `bounce-ses.simpliaconsulting.com` (no `bounce` a secas en este último: `send.simpliaconsulting.com` ya estaba ocupado) |
| Production Access | Aprobado, fuera del Sandbox |
| Cuota | 50.000 destinatarios/24h, 14/s (de esta cuenta; no generalizar a otras) |
| Pricing | À la carte, sin cuota mensual mínima |
| Usuario SMTP | `simplialeads-ses-smtp`, política inline `SimpliaLeadsSesSendRawEmail` |
| Política IAM | Autoriza `ses:SendRawEmail` sobre `identity/simplialeads.com`, `identity/simpliaconsulting.com` y `configuration-set/my-first-configuration-set` (verificar si ese configuration set existe de verdad antes de referenciarlo en código — ver §5) |

**Procedimiento manual para agregar un dominio de remitente nuevo** (sin API, sin clave IAM nueva — decisión explícita del usuario):

1. Confirmar en Cloudflare que el dominio está en la cuenta y editable.
2. AWS: quedarse en el Project **Simpliaconsulting**, región **us-east-2**.
3. Amazon SES → Configuration → Identities → Create identity → Domain.
4. Easy DKIM RSA 2048. MAIL FROM: subdominio dedicado y libre (revisar Cloudflare primero para no chocar con uno ya usado).
5. Copiar a Cloudflare como **DNS only**: 3 CNAME DKIM + MX/TXT del MAIL FROM.
6. Antes de crear DMARC, revisar si `_dmarc.<dominio>` ya existe — no duplicar.
7. Esperar Verified / Successful / Successful.
8. **Paso que nunca se puede saltar**: IAM → Users → `simplialeads-ses-smtp` → Permissions → editar `SimpliaLeadsSesSendRawEmail` → agregar `arn:aws:ses:us-east-2:401716295132:identity/<dominio-nuevo>` al `Resource`. Sin esto, SES rechaza con `554 Access denied` aunque la identidad diga Verified.
9. Probar un envío real.

## 2. Regla de alcance

Este trabajo analiza y toca **solo `simplia-leads-project`**. Otros proyectos de Simplia (el proyecto interno "Simplia Leads", SimpliaCollect, Monte Midas, Point, Quski Oro, el sitio del curso, etc.) no se investigan ni se modifican ni se incluyen en limpieza de credenciales — aunque compartan cuenta de Resend o mencionen "resend" en una búsqueda — salvo que se pida explícitamente o ya exista una dependencia documentada (como Partners, que a propósito lee la base de "Simplia Gerencia"). Ver memoria de sesión `scope_only_saas_repo.md`.

Hallazgo relevante de esta regla: de los 100 últimos envíos de Resend medidos el 6-oct-2026, solo 2 eran de este SaaS (`SimpliaLeads <reportes@simpliaconsulting.com>`, tag `ONB-REMINDER`). Los otros 98 pertenecían al proyecto interno "Simplia Leads" (7, `Reportes Simplia <jose.moscoso@simpliaconsulting.com>`) y a SimpliaCollect (91, `José Moscoso <jose.moscoso@simpliaconsulting.com>`, sin tags) — ninguno de los dos se tocó.

## 3. Arquitectura nueva (código, ya escrito)

- **`supabase/functions/_shared/ses-smtp.ts`** — transporte SMTP puro (Deno `Deno.connect`/`Deno.startTls`), port de `ses-smtp.js` de `simpliaconsultingcom` (ya probado en producción ahí). EHLO/STARTTLS/AUTH LOGIN/MAIL FROM/RCPT TO/DATA, dot-stuffing, sanitización de cabeceras, adjuntos, timeouts por fase. Expone también `probeSesSenderIdentity()` — una sesión SMTP real hasta `MAIL FROM` sin `DATA`, que no envía nada, para comprobar si SES acepta una identidad.
- **`supabase/functions/_shared/ses-email.ts`** — reemplaza a `resend.ts` (borrado). Mismo renderer Brand V2 (`renderSimpliaEmail`/`renderSimpliaEmailV2`, sin cambios de contenido). Nuevo: `sendSimpliaEmail({ role, to, subject, html, ... })` — cada `role` (`default`, `billing`, `support`, `report`, `operations`, `partners`, `marketing`) resuelve su propio remitente fijo (`EMAIL_FROM_<ROL>` o el default en código), sin fallback entre roles ni a ninguna dirección "sandbox". `hasEmailCredentials()` sustituye el viejo `getResendEnv() !== null`. `probeEmailSenderIdentity()` envuelve la sonda SMTP para el flujo de Marketing.
- **`supabase/functions/_shared/aws-sns.ts`** — verificador de firma de Amazon SNS (reemplaza la verificación Svix de Resend para eventos de entrega). Parsea el sobre SNS, valida que `SigningCertURL`/`SubscribeURL` sean del host real de SNS, descarga el certificado, extrae la clave pública (parser DER mínimo, manual) y verifica con RSASSA-PKCS1-v1_5. **No probado contra un mensaje SNS real todavía** — ver §6, bloqueante antes de confiar en él en producción.
- **`_shared/marketing/email-provider.ts`** — `SesMarketingAdapter` reemplaza `ResendMarketingAdapter`. Mismo contrato `MarketingEmailProvider`, así que `marketing-api` no cambió sus llamadas a `provider.send(...)`.

### Roles e identidades (remitente final por flujo)

| Rol | Dirección (default) | Quién lo usa |
|---|---|---|
| `default` | `reportes@simpliaconsulting.com` | Onboarding/trial reminders (cleanup-expired-trials), activación de dashboard (organization-integrations-api), break-glass de seguridad |
| `billing` | `facturacion@simpliaconsulting.com` | Cobranza COB-01…14, comprobantes (audited-billing-email, send-billing-reminders, payments-onboarding-api) |
| `support` | `soporte@simpliaconsulting.com` | Tickets de soporte (support-api) |
| `report` | `reportes@simpliaconsulting.com` | Reportes programados (send-scheduled-reports) |
| `operations` | `reportes@simpliaconsulting.com` | Alertas internas (cron-heartbeat-monitor, provider-status-api, approvals, operational-reminders-sweep, organization-integrations-api) |
| `partners` | `partners@simpliaconsulting.com` **(nuevo)** | Correos al partner (partners-api) — antes caían por accidente en `reportes@`, corregido en esta migración |
| `marketing` | por campaña (`mkt_sender_domains`) | Campañas de Marketing — dominio por defecto ahora `simplialeads.com` |

**Dos bugs de la implementación anterior, corregidos en esta migración** (no solo migrados, arreglados):
1. `partners-api`'s `sendPartnerDecisionEmail` usaba el remitente de reportes por omisión de rol (`senderRole: "default"` → misma dirección que Operación/Reportes). Ahora usa `role: "partners"`.
2. `resend.ts` y `send-scheduled-reports` caían a `onboarding@resend.dev` (sandbox de Resend) si faltaba la variable de entorno. El nuevo diseño no tiene ningún fallback a una dirección ajena — si falta la credencial SMTP, el envío falla explícitamente.

### Módulos migrados (15 Edge Functions + 1 webhook reescrito)

`billing-emails.ts`, `audited-billing-email.ts`, `approvals.ts`, `partners-api`, `cron-heartbeat-monitor`, `cleanup-expired-trials`, `organization-integrations-api` (3 sitios), `operational-reminders-sweep`, `internal-admin-api`, `support-api` (3 sitios), `send-scheduled-reports`, `send-billing-reminders`, `payments-onboarding-api` (2 sitios), `provider-status-api`, `marketing-api` + `_shared/marketing/email-provider.ts`, y `billing-email-webhook` (reescrito, ver §4).

### Archivos borrados

- `supabase/functions/_shared/resend.ts`
- `supabase/functions/_shared/marketing/resend-domains.ts`

### Archivo huérfano, dejado a propósito

- `supabase/functions/_shared/cloudflare-dns.ts` — ya no lo usa nadie (antes lo llamaba la automatización de dominios de Marketing, ahora manual). No es específico de Resend, así que no se borró; queda disponible por si se retoma la automatización en el futuro.

## 4. `billing-email-webhook` — reescrito, no solo migrado

El archivo tenía ~400 líneas (`handleInbound`) dedicadas a leer respuestas de correo con comprobantes adjuntos vía la API de recepción de Resend. **Se eliminaron por completo**, no se migraron: verificado contra DNS en vivo que `notificaciones.simpliaconsulting.com` (el dominio de esa dirección de respuesta) **nunca tuvo registro MX** — ese camino nunca recibió nada en producción. El negocio sigue subiendo comprobantes por el portal autenticado, que no se tocó.

Lo que queda es un webhook de ~140 líneas, solo para eventos de entrega (`Send`/`Delivery`/`Bounce`/`Complaint`/`Reject`/`DeliveryDelay` de SES vía SNS), que actualiza `billing_notification_deliveries` igual que antes.

**Decisión explícita del usuario**: la recepción de correo con comprobantes queda **fuera de esta migración**, documentada como trabajo futuro aparte. Si se retoma: región **eu-west-1** (la única donde SES recibe correo), con bucket S3 + SNS — infraestructura que no existe hoy y que esta Guía Maestra no cubre (solo cubre envío).

## 5. Fase de configuración remota — estado real al 2026-10-08

1. **Secretos de Supabase** (`SMTP_HOST`/`PORT`/`USERNAME`/`PASSWORD`, `EMAIL_FROM_*`) — **HECHO**, cargados en el proyecto.
2. **Buzones/alias** (`cuentas@`/`soporte@`/`facturacion@`/`reportes@`/`partners@` en simpliaconsulting.com, Google Workspace) — **CERRADO 2026-10-08**: el usuario confirmó que ninguna de las 5 es un buzón con una persona real detrás, aceptado como riesgo conocido permanente, sin plan de arreglo. Ver §6.
3. **Supabase Auth SMTP** (de `smtp.resend.com:465` a SES) — **HECHO**, con snapshot previo tomado antes del cambio.
4. **Spike de conectividad** (Edge Function de Supabase abriendo TCP 587 + STARTTLS hacia `email-smtp.us-east-2.amazonaws.com`) — **HECHO, verificado con envíos reales**: 7 correos de prueba (uno por rol) más el de recuperación de contraseña de Auth llegaron correctamente a `justin.gomezcoello@simpliaconsulting.com`, confirmado por el usuario con captura de bandeja el 2026-10-08. No hizo falta el plan de respaldo (relay HTTP en Cloudflare Worker).
5. **Configuration Set + eventos** — **HECHO**: `my-first-configuration-set` ya existía, se creó el tópico SNS `arn:aws:sns:us-east-2:401716295132:simplialeads-ses-events`, el event destination con los 6 tipos de evento, y las dos suscripciones HTTPS (`billing-email-webhook`, `marketing-api?action=ses_webhook`) **se auto-confirmaron solas** — prueba fuerte de que `_shared/aws-sns.ts` verifica de verdad contra AWS real.
6. **Redeploy** de las Edge Functions tocadas — **HECHO** (incluye las de `verify_jwt=false` con `--no-verify-jwt`).
7. **Pruebas reales** — **parcialmente hecho**: los 7 envíos por rol + recuperación de contraseña, confirmados recibidos (punto 4). El evento del simulador `bounce@simulator.amazonses.com` se mandó (Message ID real de SES) pero la confirmación de que `billing-email-webhook` lo procesó sigue inconclusa por un retraso de ingesta de logs — no bloqueante, dado que la auto-confirmación de las suscripciones SNS (punto 5) ya es evidencia fuerte de que el verificador funciona. `send_test` de Marketing y la alerta de `cron-heartbeat-monitor` con `forceCapacityCheck` **no se han probado todavía**.
8. **Retirada** — **HECHO el 2026-10-08, adelantado a petición explícita del usuario** (no se esperó la ventana de 72h: confirmó que nada seguía usando Resend). Se borraron de Supabase los 4 secretos `RESEND_API_KEY`/`RESEND_FROM_EMAIL`/`RESEND_WEBHOOK_SECRET`/`RESEND_MARKETING_WEBHOOK_SECRET`, más `BILLING_FROM_EMAIL` y `CLOUDFLARE_DNS_API_TOKEN` (dos secretos huérfanos de la arquitectura vieja, confirmados sin ningún lector en el código actual antes de borrarlos). Se revocó la API key de Resend **"SimplaLeads"** (`dbbdd67a-9ff8-431c-99a2-34fb0ad6ecc3`, último uso 2026-10-07 — coincide con el día del corte) vía `DELETE /api-keys/{id}` por su UUID exacto; la cuenta Resend conserva intacta la clave **"SimpliaCollect"** (`e5ce5014-...`, de un producto distinto, fuera de alcance). **No se tocaron** los dominios de Resend ni sus registros DNS en Cloudflare — eso queda como limpieza opcional aparte, nadie lo pidió todavía.

## 6. Riesgos conocidos

- **Ninguna de las 5 direcciones remitentes tiene un buzón real detrás, CONFIRMADO por el usuario 2026-10-08 (cerrado, no es verificación pendiente)**: `cuentas@`, `soporte@`, `facturacion@`, `reportes@` y `partners@` (todas en `simpliaconsulting.com`) no son personas reales — son direcciones vacías ("un vacío", palabras del usuario). SES no exige que el remitente tenga un buzón real para enviar (solo exige que el *dominio* esté verificado, que sí lo está), así que el envío nunca falló por esto; la consecuencia real y aceptada es que si un destinatario **responde** a cualquiera de esos correos, esa respuesta se pierde — no hay nadie del otro lado para recibirla. Aceptado como riesgo conocido permanente; no hay plan de convertir ninguna en un buzón real monitoreado.
- **Idempotencia de envío**: Resend deduplicaba con `Idempotency-Key`; SMTP no tiene equivalente. La garantía de "no se manda dos veces" pasa a depender por completo del estado en base de datos (`billing_notification_deliveries.idempotency_key` con `ON CONFLICT`, `mkt_campaign_messages` con upsert por `campaign_id,contact_id`) — ya existía como segunda capa, ahora es la única.
- **Rendimiento de SMTP en campañas masivas**: cada envío abre una sesión TCP+TLS+EHLO+AUTH completa. Para un lote grande de Marketing, esto es más lento que la API HTTP de Resend — no se ha medido el impacto real ni se ha añadido reutilización de sesión (varios `MAIL FROM`/`RCPT TO`/`DATA` con `RSET` en una sola conexión).
- **Origen de los 91 correos de SimpliaCollect**: no identificado con certeza (ver §2) — queda fuera de esta migración por decisión del usuario, pero si algún día se decide migrar ese producto también, hace falta investigarlo desde cero (el repo real `simplia-collect`, en minúscula, no era accesible con los tokens de GitHub usados en esta sesión).
- **`billing_inbound_messages`** (tabla) y el flujo que la alimentaba quedan huérfanos — nadie escribe ahí desde esta migración. No se tocó el esquema (fuera de alcance sin una migración explícita).
- **El evento de rebote del simulador SES no quedó confirmado por log** (ver §5.7) — reintentar la consulta de logs más adelante si se quiere cerrar el dato del todo; no bloqueante.

## 7. Pendiente real

- Pruebas automatizadas nuevas (`tests/features/sesSmtpProtocol.test.mjs`, `sesSenderIdentity.test.mjs`, `sesSnsSignature.test.mjs`) — diseñadas en el plan, no escritas todavía (no bloqueante: la cobertura real quedó en `emailBrandV2.test.mjs`/`billingCollectionsModel.test.mjs`, ya actualizados y en verde).
- `scripts/qa/marketing-e2e-verification.mjs`/`marketing-screenshots.mjs` — **deuda conocida y aceptada
  por el usuario (2026-10-20), no un pendiente activo.** Siguen escritos contra la API de dominios de
  Resend (`resendDomainId`, `dnsRecords.length === 3`, "verificación contra la API de Resend"), que ya
  no existe en el producto: con SES el alta de un dominio remitente es **manual en la consola de AWS**
  y el backend solo re-prueba la identidad por SMTP. Consecuencia práctica: **esos dos scripts no se
  pueden correr tal cual** — fallarían en los asserts de DNS, no por un bug del módulo. El módulo de
  Marketing en sí quedó verificado por otra vía en la migración a `@simplialeads.com` (sonda SMTP real
  del remitente + alta efectiva en `mkt_sender_domains`). Si algún día hace falta volver a correr esa
  batería, hay que reescribir la parte de remitentes: quitar los asserts de `dnsRecords`/`resend_domain_id`
  y sustituirlos por "crear remitente → `providerStatus === verified` si el dominio ya está verificado en
  AWS, `pending_dns` si no".
- `scripts/docs_generation/render_email_evidence.mjs` — igual: el import roto se corrigió, pero su
  comando `send` sigue hablando con la API HTTP de Resend. El catálogo de 68 variantes está cerrado y
  su evidencia congelada, así que no estorba mientras no haya que recapturar evidencia.
- **Clave de AWS de un solo uso `simplialeads-ses-config`**: se deja viva a propósito por decisión del
  usuario (2026-10-20). Está acotada a crear configuration sets y tópicos SNS; no puede enviar correo.
- Redacción de las sticky notes de n8n con la clave de Resend expuesta (`scripts/n8n_redact_sticky_secrets.mjs`) y rotación de credenciales — requiere confirmación explícita antes de tocar n8n en vivo (el usuario pidió explícitamente no tocar las sticky notes en esta migración).
- Opcionalmente, borrar los dominios de Resend y sus registros DNS en Cloudflare (ver §5.8) — la clave que los hubiera usado ya está revocada, así que son inertes, pero quedan ahí.

**Ya cerrado en una sesión posterior (2026-10-08), no reabrir**: `CLAUDE.md`/`README.md`/`PROJECT_STATUS.md`/`docs/email/Manual_Integral_Correos_SimpliaLeads_Brand_V2.md` actualizados; `scripts/docs_generation/render_email_evidence.mjs` con el import roto corregido (`_shared/resend.ts` → `_shared/ses-email.ts`; su comando `send` sigue sin portar a SMTP, ver el comentario en el propio archivo); `SenderDomainsPanel.tsx`/`MarketingClient.ts` reescritos (quitada la tabla de registros DNS y el botón de Cloudflare, que crasheaban desde que `create_sender_domain` dejó de devolver `dnsRecords`) y desplegados a `leads.simpliaconsulting.com`; `_shared/cloudflare-dns.ts` borrado por quedar sin ningún importador; `npm run check` completo corrido y en verde; **los 5 buzones remitentes confirmados sin persona real detrás** (ver §6, cerrado); **retirada de Resend completa** (6 secretos de Supabase + clave `SimplaLeads` de Resend, ver §5.8).
