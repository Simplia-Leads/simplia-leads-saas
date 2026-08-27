# Marketing interno de SimpliaLeads — Fase E del RBAC interno

**Versión:** 1.0
**Fecha:** 2026-08-28
**Estado:** Desplegado y verificado en producción.

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-28 | Primera versión — Fase E completa (esquema, backend, frontend), verificada en producción. |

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

**Hoy el proyecto tiene un valor de PRUEBA en `RESEND_WEBHOOK_SECRET`** (generado durante la verificación en vivo de esta fase, nunca compartido con Resend) — reemplázalo por el secreto real en cuanto se cree el endpoint en Resend, o los webhooks reales de Resend se rechazarán por firma inválida (fail-closed, nunca fail-open).

### 6.2 `marketing-api` está desplegada con `--no-verify-jwt`

Igual que `onboarding-bre-api`. Tiene dos rutas genuinamente públicas que nunca llevan una sesión de Supabase: el enlace de baja (`GET ?action=public_unsubscribe`, verificado por firma HMAC propia) y el webhook de Resend (`POST ?action=resend_webhook`, verificado por firma Svix). Todas las demás acciones (`admin_*`-style, aunque sin ese prefijo) siguen exigiendo `platform_admin` + la capacidad correspondiente **dentro del código de la función** — desactivar la verificación de JWT de la plataforma no afecta esa capa, exactamente como ya funciona `onboarding-bre-api`.

## 7. Frontend

`/admin` → pestaña **Marketing**, visible con `manage_marketing`/`operate_marketing`/`approve_marketing_campaign`/`view_analytics`. Cinco secciones (`src/features/admin/ui/marketing/`):

- **Bases** (`ContactsPanel.tsx`) — contactos (crear, importar en bloque pegando líneas `correo,nombre,apellido,empresa`, cambiar estado) + Consentimiento/Supresión (suprimir/quitar manualmente — quitar solo funciona sobre entradas `manual`, nunca sobre un rebote/queja/baja real).
- **Segmentos** (`SegmentsPanel.tsx`) — reglas simples (fuentes, estados, etiquetas, texto libre) combinadas con Y, con botón de previsualización que avisa si resultaría una campaña masiva.
- **Plantillas** (`TemplatesPanel.tsx`) — asunto + HTML + variables (`{{firstName}}`, `{{lastName}}`, `{{companyName}}`, `{{email}}`).
- **Remitentes** (`SenderDomainsPanel.tsx`, solo `manage_marketing`) — crear + marcar verificado.
- **Campañas** (`CampaignsPanel.tsx` + `CampaignDetailDialog.tsx`) — crear, enviar prueba, solicitar envío (con `StepUpDialog`, igual que toda acción sensible del RBAC interno desde la Fase D), decidir una aprobación pendiente, cancelar, ver mensajes y resumen de eventos.

## 8. Verificación

**Backend**: 34/34 comprobaciones en producción con datos y usuarios 100% desechables — envío de prueba real, envío inmediato no masivo real, campaña forzada a masiva (umbral bajado a propósito) bloqueada hasta aprobación de OTRA persona (con auto-aprobación del propio solicitante rechazada), enlace de baja real que suprime al contacto, webhook con firma Svix válida aceptado y firma inválida rechazada, cron de campañas programadas aceptando solo un JWT de `service_role` real. Un bug real encontrado y corregido: la respuesta de envío inmediato traía `sent: true` y el spread del resultado lo pisaba en silencio con el conteo numérico de mensajes enviados (`sentNow` es la bandera correcta ahora).

**Frontend**: recorrido con Playwright real contra el dev server — usuario de prueba `platform_admin` + `marketing_admin`, enrolamiento de 2FA real (TOTP calculado desde el secreto mostrado en pantalla, sin dispositivo físico), las 5 sub-pestañas y el diálogo de nueva campaña renderizan sin errores de consola, capturas revisadas visualmente.

Limpieza completa sin filas huérfanas en ambas verificaciones (confirmado con un barrido SQL después de cada corrida).

## 9. Qué queda deliberadamente fuera de esta versión

- **Atribución automática de conversiones** — `record_conversion` es un registro manual; construir un modelo de atribución completo (qué campaña llevó a qué alta/pago) es un proyecto aparte.
- **Verificación de dominio DNS/DKIM propia** — `mkt_sender_domains.is_verified` es una bandera administrada a mano; la verificación real de DNS sigue siendo el dashboard de Resend.
- **Segmentación avanzada** — las reglas son deliberadamente simples (fuente/estado/etiqueta/texto), no un query builder genérico.
- **Pixel de apertura/redirección de clic propios** — se depende enteramente del webhook de Resend para `opened`/`clicked`, que ya los rastrea si esa opción está activada en la cuenta de Resend.
