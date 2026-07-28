# Estado del proyecto — SimpliaLeads SaaS

Documento de referencia completo: qué es este proyecto, cómo está construido, qué se hizo en la migración a SaaS multi-tenant, y qué queda pendiente/fuera de alcance a propósito. Pensado para retomar el contexto completo sin tener que releer el historial de commits o de conversaciones.

> Para instrucciones operativas del día a día (comandos, cómo levantar el proyecto) ver [README.md](README.md). Este documento es el "por qué" y el "hasta dónde".

---

## 1. Qué es este proyecto

SimpliaLeads es un **sistema de control comercial operativo** que se monta sobre Chatwoot (CRM conversacional) y Supabase (backend). No es un dashboard de BI estático: controla leads, analiza el embudo de conversión, hace seguimiento manual, scoring, y reportes automáticos.

Está en transición activa de **single-tenant** (un solo negocio, credenciales horneadas en `.env`) a **SaaS multi-tenant real**: cualquier negocio se registra solo, verifica su correo, pasa por un onboarding con IA que analiza su presencia pública (sitio web, redes sociales) para generar un bot de atención, conecta su propia cuenta de Chatwoot, e invita a su equipo — todo aislado de los demás negocios de la plataforma.

---

## 2. Proyecto Supabase activo

- **Producción**: `imfgvtcqisknzuyzhsur` ("Simplia Leads SaaS Production") — `https://imfgvtcqisknzuyzhsur.supabase.co`. Este es el único proyecto que se usa; el repo está vinculado a él (`supabase/.temp/project-ref`).
- Hubo dos proyectos anteriores (`hnvnkzbybdsgjfgugfce` "Simplia Leads Project" y `knsmqbkdsfhttizaepzv` "Simplia Leads") de una migración previa — están descartados, no se usan ni se referencian en código.
- El esquema completo (44 migraciones a la fecha) se reprodujo desde cero en el proyecto nuevo vía `supabase db push` — no hubo datos reales que migrar (el proyecto anterior tenía 0 usuarios reales).

---

## 3. Arquitectura

### 3.1 Frontend — Feature-Sliced Design + Clean Architecture

```
src/
├── app/            → Composición global: providers, router (AppRouter.tsx)
├── features/       → Slices de producto (ver tabla abajo)
├── domain/         → Tipos y reglas de negocio puras (sin React, sin Supabase)
├── application/    → Contratos de casos de uso (puertos)
├── infrastructure/ → Adaptadores: Chatwoot, Supabase, IndexedDB, mappers
├── shared/         → UI presentacional pura, sin lógica de negocio
├── components/     → Shell de la app (DashboardLayout, ProtectedRoute)
├── context/        → AuthContext, DashboardDataContext (estado global)
├── pages/          → Login, Register, ForgotPassword, ResetPassword, Team, NotFound
└── services/       → StorageService (IndexedDB), ChatwootService
```

Regla de oro: las dependencias solo fluyen hacia abajo (`features` puede usar `domain`/`application`/`infrastructure`/`shared`, nunca al revés). Ver tabla completa de reglas en `CLAUDE.md`.

| Feature | Qué hace |
|---|---|
| `dashboard` | KPIs ejecutivos, embudo, eficiencia operativa, tendencias, comparación por canal/campaña/owner |
| `followup` | Cola de acción priorizada de leads que necesitan contacto humano |
| `scoring` | Motor de scoring de leads, distribución, perfiles de riesgo |
| `reporting` | Exportación manual CSV/Excel, reportes programados con envío por correo (IA) |
| `conversations` | Vista sincronizada de conversaciones de Chatwoot |
| `import` | Importación masiva de leads desde Excel |
| `meta-ads` | Insights de campañas de Meta Ads, configuración de CAPI |
| `manual-sale` | Registro manual de prospectos/ventas |
| `onboarding-bre` | Onboarding con IA: scraping público + generación de bot (ver sección 6) |
| `admin` | Portal interno de Simplia (`/admin`, solo `platform_admin`), reorganizado 2026-07-14 en 4 módulos: Suscripciones, Activaciones, Facturas, Planes — más "Ver dashboard" de cualquier negocio (ver secciones 13.5 y 14) |

### 3.2 Backend — Supabase multi-schema

| Schema | Tablas | Propósito | Acceso |
|---|---|---|---|
| `public` | 11 | Identidad, tenancy (`organizations`, `organization_members`, `organization_invitations`), vault de secretos por-negocio, integraciones n8n | RLS por organización para `authenticated`; `service_role` sin restricción |
| `cw` | 42 | Estado operativo de Chatwoot: conversaciones, contactos, mensajes, reportes, métricas, config de Meta Ads/CAPI, + 5 tablas de archivo histórico del bot de n8n (`n8n_*`, `scheduled_appointments`, `archive_watermarks` — ver sección 11) | RLS por Chatwoot account → organización (Fase 2, ver sección 7) |
| `bre` | 24 | Onboarding BRE: AI Brain, scraping, prompts candidatos, matcher determinístico, revisión técnica | Sin acceso directo a `authenticated`/`anon` — **solo** vía `onboarding-bre-api` con `service_role` |

Las 3 quedan expuestas en PostgREST (`db_schema`), pero solo `public` y `cw` tienen políticas RLS que le dan algo a `authenticated`; `bre` depende 100% de que el Edge Function use `service_role`.

### 3.3 Edge Functions (Deno, `supabase/functions/`)

| Función | Qué hace | Quién la llama |
|---|---|---|
| `chatwoot-sync` | Sincronización periódica de conversaciones/contactos desde Chatwoot hacia `cw.*` | `pg_cron` job `sync-chatwoot-diario`, `1 5 * * *` (diario, 05:01 UTC) |
| `chatwoot-repair-conversations` | Reparación de datos de conversaciones desincronizadas | manual |
| `chatwoot-label-webhook` | Recibe webhooks de Chatwoot (labels, mensajes, conversaciones) y actualiza `cw.*` en tiempo real. Verifica firma HMAC **por organización** (no un secreto global) | Chatwoot (público, sin JWT) |
| `chatwoot-proxy` | Proxy autenticado: el frontend nunca llama a Chatwoot directamente. Resuelve el token de Chatwoot del vault según la organización del usuario y hace la llamada server-side | Frontend (`ChatwootClient.ts`) |
| `generate-ai-report` | Genera un reporte con IA (PDF/Excel) bajo demanda | Frontend |
| `send-scheduled-reports` | Revisa qué reportes programados están vencidos y los envía por correo (Resend) | `pg_cron` job `send-scheduled-reports`, `*/5 * * * *` (cada 5 min) |
| `meta-capi` / `meta-campaign-insights` | Integración con Meta Ads (Conversions API, insights de campañas) | Frontend |
| `onboarding-bre-api` | Toda la lógica del onboarding BRE: gestión de proyecto, fuentes, scraping (coordinación con el worker Python), contexto, generación de bot | Frontend + worker Python (`x-bre-worker-secret`) |
| `organization-integrations-api` | Guarda/valida credenciales de Chatwoot (solo `admin_*`, ver sección 13.3) y OpenAI/Meta por organización; al guardar Chatwoot crea automáticamente **dos** webhooks vía su API: el de sincronización ("SimpliaLeads Sync", hacia `chatwoot-label-webhook`) y, si ya hay un objetivo operativo guardado, el del bot de n8n (ver sección 6.1). También hospeda casi todas las acciones `admin_*` del portal `/admin` — suscripciones, activación de Chatwoot, períodos de facturación, planes, descuentos (ver sección 13.5). Honra `x-admin-view-organization` (ver sección 14) para que `/admin` → "Ver dashboard" opere sobre el negocio correcto | Frontend (`ConnectStep`, `/admin`, panel de reportes) |
| `payments-onboarding-api` | El "payment gate" previo al registro: checkout público sin login (elegir plan, aceptar T&C, pagar por **transferencia** con comprobante o por **PayPhone** con tarjeta —Botón por redirección + Confirm, webhook `NotificacionPago` aprobado—, consultar estado), más las acciones `admin_*` de revisión de pago (aprobar/rechazar/pedir información) que usa `/admin` → Activaciones/Facturas. Ver sección 13.7 | Frontend público (`/checkout*`, `/register/:token`) + `/admin` |
| `invite-organization-member` | Invita usuarios al equipo de una organización (`supabase.auth.admin.inviteUserByEmail`), lista miembros/invitaciones pendientes. Honra `x-admin-view-organization` | Frontend (`/team`) |
| `archive-onboarding-live-data` | Copia lo nuevo de `public.n8n_*`/`scheduled_appointments` (la data "en vivo" que usa el bot de n8n) hacia `cw.*` (archivo histórico), por negocio, en su propio fin de día local | `pg_cron`, cada hora en el minuto 59 (ver sección 11) |

> Van 13 Edge Functions en total (más `_shared/`, que no es una función desplegable). `chatwoot-proxy` y `generate-ai-report` también honran `x-admin-view-organization` — ver sección 14.

### 3.4 Identidad de marca (auth + correo transaccional)

`Login`/`Register`/`ForgotPassword`/`ResetPassword` (rediseñados julio 2026) comparten un lenguaje visual único: header/panel navy `#152252` con el wordmark "Simplia**Leads**" (el "Leads" en ámbar `hsl(45,93%,58%)`), área de contenido blanca, `font-display` (DM Sans) en títulos. Las cards de plan en `Register` muestran `included_qualified_leads`/`included_whatsapp_messages` como diferenciador principal, no solo el precio. Los correos de Resend comparten plantilla HTML (`renderSimpliaEmail`, `supabase/functions/_shared/resend.ts`); los propios correos de Supabase Auth (confirmación, recuperación, invitación, magic link, cambio de correo) tienen el mismo look — se configuraron una sola vez vía la Management API (`PATCH /v1/projects/{ref}/config/auth`, campos `mailer_templates_*_content`), **no existe registro en una migración SQL**; para cambiarlos hay que volver a llamar esa API.

---

## 4. Multi-tenancy: cómo se aísla cada negocio

### 4.1 Identidad y organización
- `public.organizations`: una fila por negocio. `public.organization_members`: rol de cada usuario dentro de su organización (`platform_admin`, `company_owner`, `company_admin`, `project_admin`, `marketing`, `operator`, `viewer`).
- Trigger `handle_new_user()`: al registrarse, crea automáticamente la organización y asigna `company_owner`/`company_admin` al que se registró. Si el usuario viene de una invitación (`invited_organization_id` en los metadatos), se une a la organización existente con el rol invitado en vez de crear una nueva.

### 4.2 Vault de secretos por-negocio
`public.organization_integration_secrets` guarda solo el `id` que devuelve Supabase Vault (`vault.create_secret`) — el valor cifrado nunca toca una columna en texto plano. Se accede vía dos funciones `security definer` restringidas a `service_role`:
- `public.set_organization_secret(org_id, key, value)`
- `public.get_organization_secret(org_id, key)`

Claves usadas hoy: `chatwoot_api_token`, `chatwoot_webhook_secret` (generado automáticamente por Chatwoot al crear el webhook, no lo inventa el sistema), `openai_api_key` (por-negocio, obligatoria desde el onboarding — sección 6.4 — para reportes y para el bot de n8n; la del onboarding BRE/AI Brain es global, ver sección 8).

`public.has_organization_secret(org_id, key)` es la única función expuesta a `authenticated` (para que el frontend sepa "¿ya está configurado?" sin poder leer el valor).

### 4.3 Aislamiento de datos operativos (`cw.*`)
`public.organization_chatwoot_accounts` mapea `chatwoot_account_id ↔ organization_id` (1:1, columna `unique`). Todas las tablas de `cw` con exposición a `authenticated` tienen política `tenant_isolation` usando el helper `public.is_member_of_chatwoot_account(chatwoot_account_id)`.

**Hallazgo de la auditoría (ya corregido)**: antes de la Fase 2, todas las políticas RLS de `cw` eran `using (true)` — cualquier usuario logueado de cualquier negocio veía los datos de todos los demás. Se verificó y cerró creando dos organizaciones/cuentas de Chatwoot falsas y confirmando aislamiento real vía REST API (no solo revisando el SQL).

### 4.4 El token de Chatwoot nunca llega al navegador
Antes, `VITE_CHATWOOT_API_TOKEN` estaba horneado en el build (inviable en un SaaS con un solo build para todos los negocios). Ahora `ChatwootClient.ts` llama a `chatwoot-proxy`, que resuelve las credenciales del vault server-side. Verificado con Playwright interceptando tráfico de red real: 0 solicitudes del navegador contienen el token, 0 llamadas directas a `app.chatwoot.com`.

---

## 5. Flujo de usuario completo

```
/checkout (público, sin login)  →  elige plan (Starter/Growth/Scale,
   mensual o anual, sección 13) y opción de cuota del fee de onboarding →
   datos del negocio (RUC validado client+server) → acepta T&C (versión
   vigente, sección 13.7) → genera el pago por transferencia bancaria →
   sube 1-3 comprobantes → envía a revisión
   ↓
/checkout/status/:token — sin login, consulta el estado (poll cada 10s
   mientras está "pendiente de revisión"); si Simplia rechaza o pide más
   información, puede volver a subir comprobante desde ahí mismo
   ↓
Simplia aprueba el pago desde /admin → Activaciones → "Revisión de pago"
   (sección 13.5/13.7) — esto es lo que antes hacía handle_new_user solo,
   ahora es un gate previo y manual
   ↓
Correo con enlace de registro (magic link de un solo uso, 14 días) →
/register/:token  →  correo administrativo ya viene fijo desde el checkout
   aprobado (no editable), solo se define la contraseña  →  correo de
   verificación (Resend, plantilla de marca)  →  /login
   ↓
handle_new_user (trigger) exige un checkout_token en los metadatos del
   signup resolviendo a un checkout_intents con status='approved' y
   correo coincidente — si falta o no coincide, el signup entero se
   revierte (RAISE EXCEPTION, sin cuentas a medias). En una sola
   transacción crea: organization, user_profile (company_admin),
   organization_members, organization_subscriptions (plan/ciclo del
   checkout, initial_payment_approved_at) y organization_billing_profiles
   (RUC, ya validado en el checkout) — ver sección 13.7 para el detalle
   completo de esta rama
   ↓
ProtectedRoute: ¿suscripción suspendida/cancelada? → pantalla de bloqueo.
¿pago inicial aprobado? (`has_approved_initial_payment`, debería ser
siempre true a esta altura del flujo — la pantalla `PaymentRequired`
solo se ve en el caso raro de que esto regrese después de crear la
cuenta). ¿onboardingCompleted? (= ¿tiene chatwoot_api_token guardado?)
   ↓ no
/onboarding-bre  →  si el negocio no tiene ningún proyecto BRE todavía,
   "Nombra tu proyecto" (un solo campo) crea el primero — ya no se
   autocrea en silencio ni genera ninguna cuenta extra (ver sección 13.4,
   "cuenta de soporte" fue removida). Si ya existe un proyecto, se resuelve
   directo (sigue sin lista ni permitir crear otro para roles que no sean
   platform_admin — ver sección 9.2)
   ↓
Wizard BRE: Fuentes (LinkedIn deshabilitado, "Próximamente") → Análisis →
Contexto → Faltantes → Datos internos → Objetivo (dispara la creación
automática del webhook del bot de n8n, ver sección 6.3) → Sedes/Agenda →
Datos del lead → Estilo → Generación → Revisión (platform_admin) →
"Activa tu dashboard" — el negocio configura sus 3 integraciones
obligatorias (API key de OpenAI propia, Meta Ads Insights, Meta CAPI —
Meta se guarda en staging porque Chatwoot aún no existe, ver sección 13.4);
NUNCA ve Chatwoot. Al completar las 3: se avisa a Simplia por correo
(idempotente) y la pantalla queda en espera
   ↓
Simplia crea la cuenta de Chatwoot y la conecta desde /admin (sección 13.5)
→ el staging de Meta se copia a las tablas reales → correo de activación
al negocio → onboardingCompleted = true, sin necesidad de volver a iniciar
sesión
   ↓
ProtectedRoute deja pasar a "/"
   ↓
Dashboard  →  botón "Equipo" (solo company_owner/company_admin/platform_admin)
   →  /team: invitar usuarios (correo + rol), correo de verificación, cambio
      de contraseña, "olvidé mi contraseña" — mismo mecanismo de Supabase Auth
```

### RBAC (`src/domain/auth/permissions.ts`)

| Rol | Alcance |
|---|---|
| `platform_admin` | Simplia — gestiona múltiples negocios, ve todos los proyectos BRE |
| `company_owner` | Dueño del negocio (quien se registró) — acceso completo, invita usuarios |
| `company_admin` | Administrador del negocio — mismo nivel que owner en la práctica actual |
| `project_admin` | Rol invitable, alcance más acotado (definido para el futuro multi-proyecto) |
| `marketing` | Tabs de funnel/tendencias/calidad/reportes |
| `operator` | Solo seguimiento y rendimiento humano |
| `viewer` | Solo lectura de overview/funnel/operación/rendimiento/tendencias |

---

## 6. Onboarding BRE — proyecto, webhooks automáticos, conexión obligatoria y worker Python

### 6.1 Un proyecto por negocio, nombrado por el usuario

`SingleProjectRedirect` (`src/features/onboarding-bre/ui/OnboardingBreRoute.tsx`) ya no autocrea un proyecto en silencio la primera vez que alguien entra a `/onboarding-bre`. Si la organización todavía no tiene ningún proyecto BRE, se muestra un formulario mínimo ("Nombra tu proyecto") y el proyecto se crea recién cuando el usuario confirma un nombre — `onboardingBreApiClient.createProject({ name, assignedUserIds: [] })` → acción `create_project` de `onboarding-bre-api`. Si ya existe un proyecto, se resuelve y se entra directo (sigue sin lista ni opción de crear otro para roles que no sean `platform_admin`, ver sección 9.2).

### 6.2 (Removida) Cuenta de soporte interna por proyecto

Hasta julio 2026, `create_project` generaba automáticamente una cuenta `company_admin` sintética por proyecto (`email = password = slug(nombre del negocio)@accounts.simpliaconsulting.com`) para que soporte de Simplia pudiera "entrar como" ese negocio. Se **eliminó por completo** (código y llamada) por ser un riesgo de seguridad real: credenciales predecibles derivables del nombre público del negocio. Se verificó en la base de datos productiva que no existía ninguna cuenta de este patrón antes de borrar el código (nada que limpiar). Reemplazo: el portal `/admin` → "Ver dashboard" (sección 13.5/14) — acceso real, auditable, sin credenciales adicionales que filtrar.

### 6.3 Webhooks automáticos hacia Chatwoot (sincronización y bot de n8n)

Dos webhooks se crean solos, sin que nadie los pegue a mano en Chatwoot:

1. **"SimpliaLeads Sync"** — hacia `chatwoot-label-webhook` (mantiene `cw.*` al día en tiempo real). Se crea en `organization-integrations-api`, acción `save_chatwoot_credentials`, justo cuando el negocio guarda su API token + account ID de Chatwoot.
2. **"SimpliaLeads Bot"** — hacia el workflow de n8n (ver [N8N_WORKFLOW.md](N8N_WORKFLOW.md)). La URL es una de **dos fijas y compartidas** (`N8N_BOT_WEBHOOK_URLS` en `onboarding-bre-api/index.ts`), elegida automáticamente según el objetivo operativo que el negocio ya haya elegido en el wizard (`appointments` → citas, `meetings` → reuniones) — nunca se pide ni se pega a mano. `ensureN8nBotWebhook(project, objective)` se dispara en dos momentos posibles, lo que ocurra primero:
   - Al guardar el objetivo operativo en el wizard (acción `save_operational_objective`), si Chatwoot ya estaba conectado.
   - Al conectar Chatwoot en `organization-integrations-api`, si el objetivo ya se había guardado antes (lee la fila pendiente que `ensureN8nBotWebhook` dejó en `public.integration_project_ids`).

Ambos creadores usan el mismo helper compartido `supabase/functions/_shared/chatwoot-webhooks.ts` (`ensureChatwootWebhook`), que es idempotente por URL (no duplica el webhook si ya existe) y, si la respuesta de creación de Chatwoot no trae `secret` (le pasa a veces), reintenta obteniéndolo vía `GET /webhooks` antes de darse por vencido — evita el falso aviso "Chatwoot creó el webhook pero no devolvió un secreto de firma" que salía incluso con datos correctos.

**Además de los webhooks, la activación siembra el catálogo estándar (desde 2026-07-17):** el mismo flujo de conexión de credenciales crea de forma idempotente los **10 labels + 18 contact attributes** de SimpliaLeads (`supabase/functions/_shared/chatwoot-provisioning.ts`, catálogo + planners puros con test en `tests/features/chatwootProvisioning.test.mjs`). Se crean en **tandas paralelas con timeout de 15s por request** (la versión secuencial inicial tardaba ~64s en una instancia self-hosted chica y parecía colgada). Fallos = warnings, no bloquean la activación (igual que los webhooks).

**Chatwoot self-hosted (desde 2026-07-17):** un negocio puede correr su **propia instancia** de Chatwoot (URL propia). En `/admin` → Conexión Chatwoot se pega la URL de la cuenta (`parseChatwootConnectionUrl` saca base + account id); la base se guarda en `public.organization_chatwoot_accounts.chatwoot_base_url` (migración `20260717170000`) y se usa para validar + crear webhooks/labels/atributos contra la instancia del negocio, y para que el bot de n8n resuelva `url_chatwoot` por-negocio (ver [N8N_WORKFLOW.md](N8N_WORKFLOW.md), nodo Resolve Business). **Pendiente (Fase 2):** `chatwoot-proxy`/`chatwoot-sync`/`chatwoot-repair-conversations` aún usan la `CHATWOOT_BASE_URL` global, así que el dashboard leyendo datos de una instancia self-hosted todavía no fluye; y falta el re-key por colisión de `account_id` entre instancias.

### 6.4 Paso final "Activa tu dashboard": 3 integraciones del negocio, Chatwoot es de Simplia

Rehecho por completo en julio 2026 (Opción B): el negocio ya **no ve Chatwoot en absoluto**. `ConnectStep` (`src/features/onboarding-bre/ui/OnboardingBreRoute.tsx`) muestra al negocio 3 integraciones obligatorias — el botón "Ir al dashboard" no existe para él hasta que Simplia active Chatwoot; en su lugar, al completar las 3 ve un estado de espera:

| Integración | Qué pide | Dónde se guarda |
|---|---|---|
| API key de OpenAI (propia) | Una key por negocio — Opción B: cada cliente paga su propio consumo de IA | Vault (`openai_api_key`), vía `organization-integrations-api` (acción `save_reports_openai_key`) |
| Meta Ads Insights | Account ID + token de larga duración | **Staging**: `public.organization_pending_meta_configs` (la cuenta de Chatwoot no existe todavía, así que no hay `account_id` real donde guardarlo) |
| Meta CAPI | Mismo token + dataset ID | Mismo staging; `event_source_url`/`system_name` se derivan solos del proyecto |

Al completar las 3, el frontend llama a `request_activation` (acción de `organization-integrations-api`, idempotente vía `organizations.metadata.activation_requested_at`) que envía un correo a Simplia (`billing_settings.admin_notification_email`, hoy `simplia.social@gmail.com`) avisando que el negocio está listo para el paso manual. La pantalla queda mostrando "Todo listo de tu parte, nuestros técnicos están configurando tu dashboard" con polling cada 30s.

**Chatwoot lo conecta Simplia desde `/admin`** (sección 13.5): al guardar token + account ID ahí, `admin_save_chatwoot_credentials` (a) valida y guarda el secreto + crea los 2 webhooks (igual que antes, sección 6.3), (b) **copia el staging de Meta a las tablas reales** `cw.meta_ads_configs`/`cw.meta_capi_configs` usando el `account_id` que recién se acaba de fijar, (c) marca `bre.technical_review_queue` como `approved`, y (d) envía el correo de activación al negocio. El gate del dashboard (`onboardingCompleted` = existe el secret `chatwoot_api_token`) se resuelve solo, sin re-login (`refreshOnboardingStatus` en un `useEffect` que observa `chatwootConfigured`).

`platform_admin` ve una variante distinta de este mismo paso: en vez del formulario de 3 integraciones, un aviso "Se gestiona desde el portal interno" con enlace a `/admin`, más su tarjeta técnica de webhook del bot de n8n (siempre visible para su rol, sección 6.3).

### 6.5 Worker Python (scraping)

`workers/onboarding-bre/`: worker independiente (Playwright + Scrapy + Chromium headless) que scrapea la presencia pública de un negocio (sitio + redes) y devuelve documentos/evidencia/contexto normalizado por IA a `onboarding-bre-api`.

**Decisión de arquitectura (investigada, no es preferencia)**: no puede ser Edge Function ni fundirse con el frontend Node — Deno no soporta navegador headless y tiene timeout de ~150s contra los 900s que puede tomar un crawl. Sigue siendo un servicio Python separado, monorepo (vive en este mismo repo, no en otro).

**Modos de ejecución** (`BRE_RUN_MODE`):
- `loop` (default): sondea la cola cada `BRE_POLL_SECONDS` para siempre — uso local/Docker manual, sin cambios respecto al comportamiento original.
- `once`: reclama un solo job, lo procesa, termina — pensado para Cloud Run Jobs (ver sección 9).

---

## 7. Fases de la migración (todas completas y probadas)

Cada fase se probó de punta a punta con datos sintéticos/desechables (usuarios y organizaciones de prueba creados y borrados en el proyecto real), nunca contra negocios reales salvo validaciones puntuales de solo-lectura.

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Corte al proyecto Supabase nuevo: esquema completo, Edge Functions, secretos globales | ✅ |
| 1 | Vault de secretos por organización + Edge Function `organization-integrations-api` (auto-crea el webhook de Chatwoot vía su API) | ✅ |
| 3 | Login/registro/recuperación de contraseña real, invitación de equipo, gating de onboarding en `ProtectedRoute` | ✅ |
| 2 | RLS multi-tenant real en `cw.*` (cierre de la fuga de datos entre negocios), verificación de webhook por organización, exposición de `cw`/`bre` en PostgREST, token de Chatwoot fuera del navegador | ✅ |
| 4 | Paso de conexión del dashboard al final del onboarding (`ConnectStep`, doble confirmación) | ✅ |
| 5 | Modo `once` del worker + disparador Cloud Run Jobs en `onboarding-bre-api` (código listo, no-op hasta configurar GCP) | ✅ código, ⏳ despliegue |
| — | Correos de Supabase Auth con marca (Resend, plantillas propias) | ✅ |
| — | Login directo al onboarding (un negocio = un proyecto en la UI), fuga de `list_projects` entre organizaciones cerrada, botón "Equipo" visible en el dashboard | ✅ |
| 6 | Auditoría multi-tenant del bot conversacional de n8n (detección automática de negocio, Redis sin colisión de `conversation_id`, columnas de esquema corregidas) — ver [N8N_WORKFLOW.md](N8N_WORKFLOW.md) | ✅ mayoría, ⏳ pendientes en la sección 6 de ese documento |
| 6 | Bug real encontrado y corregido: `MetaCapiClient`/`MetaAdsInsightsClient` (frontend) nunca enviaban `accountId` al invocar `meta-capi`/`meta-campaign-insights` — las funciones siempre resolvían una cuenta vacía y reportaban "no configurado" aunque el negocio sí tuviera Meta CAPI/Ads guardado. Corregido resolviendo `accountId` desde `getChatwootAccountId()` (`chatwootRuntimeConfig`) como fallback en `fetchConfig`/`saveConfig`/`sendEvent`/`testEvent` y en `fetchCampaignInsights`/`fetchCampaignConfig`/`saveCampaignConfig` | ✅ |
| 7 | Paso "Conecta tu dashboard" rehecho: Chatwoot single-entry + confirmación (sección 6.4), webhook del bot de n8n 100% automático por objetivo operativo (sección 6.3), OpenAI/Meta Ads/Meta CAPI pasan de opcionales a obligatorios antes de entrar al dashboard | ✅ |
| 7 | Flujo "nombra tu proyecto" antes de crear (sección 6.1) + cuenta de soporte interna de Simplia auto-creada por proyecto (sección 6.2) | ✅ |
| 7 | Cron `archive-onboarding-live-data`: archivo diario, por negocio, en su hora local, de `public.n8n_*`/`scheduled_appointments` hacia `cw.*` (sección 11) | ✅ |
| 8 | Auditoría de seguridad del advisor de Supabase: vista `cw.commercial_audit_events` era `SECURITY DEFINER` y filtraba datos entre negocios (corregida a `security_invoker` + RLS en sus tablas base); `cw.sync_health` restringida a `service_role`; `search_path` fijado en 5 funciones; `EXECUTE` de `PUBLIC`/`anon` revocado en funciones `SECURITY DEFINER` sensibles (migración `20260706120000`) | ✅ |
| 8 | Wipe de datos de prueba de producción + bootstrap del primer `platform_admin` real (`admin@simpliaconsulting.com`) — verificado con conteos en 0 antes de continuar (sección 13.6) | ✅ |
| 9 | Modelo de suscripciones/facturación completo, precios "Opción B" (Starter/Growth/Scale), validación de RUC ecuatoriano, metering de SQLs y WhatsApp, portal `/admin` con dos pestañas — ver sección 13 completa | ✅ |
| 9 | Rediseño de `/login`, `/register` (planes + RUC), `/forgot-password`, `/reset-password` con la identidad de marca; plantillas de correo de Resend y de Supabase Auth con el mismo look (sección 3.4) | ✅ |
| 10 | `/admin` → "Ver dashboard": acceso real (no resumen) al dashboard de cualquier negocio para `platform_admin`, con aislamiento verificado a nivel de RLS — ver sección 14, incluyendo un bug crítico real encontrado y corregido en el propio proceso | ✅ |
| 10 | Removida la cuenta de soporte sintética por proyecto (sección 6.2) — reemplazada por "Ver dashboard" | ✅ |
| 11 | Payment gate previo al registro: checkout público (`/checkout`), pago inicial por transferencia con comprobante, revisión desde `/admin`, T&C versionados, `/register` pasa de autoservicio libre a requerir un checkout aprobado — ver sección 13.7 completa | ✅ |
| 12 | Reorganización del portal `/admin` de 2-3 pestañas planas a 4 módulos (Suscripciones/Activaciones/Facturas/Planes), corrección de un N+1 real en `admin_list_subscriptions`, y un bug de re-aprobación de pagos encontrado y corregido en la revisión final del propio trabajo — ver sección 13.5 completa | ✅ |

---

## 8. Secretos: qué es global (Simplia) vs. por-negocio (vault)

| Secreto | Alcance | Dónde vive |
|---|---|---|
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Global | Supabase secrets |
| `OPENAI_REPORT_MODEL`, `OPENAI_REPORT_REASONING_EFFORT` | Global (Simplia decide el modelo) | Supabase secrets |
| `OPENAI_API_KEY` (onboarding BRE / AI Brain) | **Global** — Simplia paga por todos los negocios | Supabase secrets |
| `BRE_WORKER_SECRET`, `BRE_NORMALIZATION_MODEL`, `BRE_VALIDATION_MODEL` | Global | Supabase secrets |
| `CHATWOOT_BASE_URL` / `VITE_CHATWOOT_BASE_URL` | Global (siempre `https://app.chatwoot.com`) | Supabase secrets + build del frontend |
| `chatwoot_api_token`, `chatwoot_webhook_secret` | **Por negocio** | Vault (`organization_integration_secrets`) |
| `openai_api_key` (reportes + bot de n8n) | **Por negocio**, obligatorio desde el onboarding (sección 6.4) — Opción B: el negocio conecta y paga su propia cuenta de OpenAI | Vault — `generate-ai-report`/el bot usan esta si existe, y solo caen al `OPENAI_API_KEY` global (Simplia) como fallback mientras un negocio no la haya configurado todavía |

---

## 9. Fuera de alcance a propósito (decisiones explícitas, no olvidos)

### 9.1 Despliegue en Google Cloud Run Jobs
El código está listo y desplegado (worker en modo `once`, disparador en `onboarding-bre-api`), pero **no está activo**: falta que el usuario cree el proyecto de GCP (Project ID + Service Account con rol Cloud Run Admin/Artifact Registry Admin/Service Account User + región) y me pase las credenciales. Mientras tanto, `onboarding-bre-api` detecta que faltan los 3 secretos de GCP y no intenta nada — el worker local en modo `loop` (Docker) sigue siendo el que procesa todo, sin cambios. Ver `workers/onboarding-bre/README.md` y `workers/onboarding-bre/deploy_cloud_run_job.sh`.

**Por qué Cloud Run Jobs y no Fly.io/Render/Railway**: el objetivo explícito era "que se prenda solo cuando alguien esté onboardeándose, sin pagar cuando no hay nadie". Cloud Run Jobs es pago-por-uso real (sin costo en idle); las alternativas evaluadas requieren máquinas siempre encendidas para soportar varios onboardings simultáneos.

### 9.2 Un negocio, un solo proyecto BRE (por ahora)
La base de datos **sí soporta** que una organización tenga varios proyectos BRE (`bre.projects.organization_id`, sin restricción de cardinalidad) — eso se dejó preparado a propósito. Pero la UI hoy fuerza "un negocio = un proyecto":
- Al entrar a `/onboarding-bre`, cualquier rol que no sea `platform_admin` resuelve automáticamente el único proyecto de su organización si ya existe; si no existe ninguno todavía, ve el formulario de un solo campo "Nombra tu proyecto" (sección 6.1) y ese es el único que tendrá — nunca ve una lista ni la opción de crear un segundo proyecto.
- `platform_admin` sí ve la lista completa (`ProjectList`) y puede crear proyectos manualmente, porque gestiona varios negocios.
- Cuando se implemente "un negocio con varios proyectos" en el futuro, el cambio es solo de UI (mostrar `ProjectList` también a `company_owner`/`company_admin`) — el backend (`list_projects`, `create_project`, RLS) ya está escrito para soportarlo sin cambios.

### 9.3 Quién invita usuarios
Solo el dueño del negocio (`company_owner`/`company_admin`, quien completó el registro y el onboarding) ve el botón "Equipo" en el dashboard y puede invitar. Los usuarios invitados (cualquier rol) no ven ese botón. Esto es intencional: la gestión de equipo es una responsabilidad del dueño del negocio, no de cada miembro.

---

## 10. Principios de desarrollo que se deben mantener siempre

Estas reglas ya están en `CLAUDE.md` y se siguieron durante toda esta migración — quedan aquí como recordatorio explícito para cualquier trabajo futuro sobre este proyecto:

1. **Arquitectura por capas (FSD + Clean Architecture)**: `domain/` puro (sin React ni Supabase), `application/` como puertos, `infrastructure/` como adaptadores, `features/` consume las capas de abajo, nunca al revés. `supabase.from(...)` nunca debe aparecer directo en un componente de UI.
2. **Multi-tenancy real, no opcional**: cualquier tabla o Edge Function nueva que toque datos operativos debe considerar `organization_id` desde el diseño — no como parche después. RLS es la primera línea de defensa, no la única (verificar con pruebas reales, no solo revisar el SQL).
3. **Secretos**: nunca en el navegador. Decidir explícitamente si algo es global (Simplia) o por-negocio (vault) antes de escribir el código — no asumir.
4. **No hornear configuración por-negocio en el build**: cualquier dato que cambie por cliente (tokens, IDs de cuenta) se resuelve en runtime desde el backend, nunca desde `VITE_*`.
5. **Probar con datos reales antes de dar por cerrado**: crear usuarios/organizaciones de prueba desechables, ejecutar el flujo real (incluyendo llamadas HTTP reales cuando aplique), y limpiar después — no confiar solo en que el código "se ve bien" o en que el despliegue no dio error.
6. **No expandir el alcance sin que se pida**: si se encuentra un problema adyacente real (como las fugas de RLS/PostgREST encontradas en esta migración), se corrige y se documenta explícitamente — pero no se inventan features nuevas no pedidas.
7. **Tipos explícitos, no `any`**: usar `unknown`/`UnknownRecord` y validar. Código nuevo en `domain/` e `infrastructure/` debe estar completamente tipado.
8. **Idioma**: identificadores y comentarios técnicos en inglés; texto visible al usuario (UI, copy de producto) en español.
9. **`npm run check` (typecheck → tests → build) antes de considerar cualquier cambio de frontend terminado.** Para el worker Python, su suite de `pytest` propia.

---

## 11. Jobs periódicos (cron) y cómo se mantiene viva la data

Todo corre como `pg_cron` (extensión de Postgres dentro del propio proyecto Supabase — no hay un servidor de cron externo) llamando a un Edge Function vía `net.http_post`, autenticado con secretos genéricos ya guardados en el vault del proyecto (`chatwoot_sync_project_url` / `chatwoot_sync_jwt` — el nombre viene del primer job que los usó, pero no son específicos de Chatwoot; cualquier cron nuevo los reutiliza).

| Job (`cron.job.jobname`) | Frecuencia | Edge Function | Qué hace |
|---|---|---|---|
| `sync-chatwoot-diario` | `1 5 * * *` (diario, 05:01 UTC) | `chatwoot-sync` | Trae conversaciones/contactos/mensajes desde la API de Chatwoot hacia `cw.*` |
| `send-scheduled-reports` | `*/5 * * * *` (cada 5 min) | `send-scheduled-reports` | Revisa qué reportes programados (`cw` schema) están vencidos y los envía por correo |
| `archive-onboarding-live-data` | `59 * * * *` (cada hora, minuto 59) | `archive-onboarding-live-data` | Ver detalle abajo |
| `billing-qualified-leads-metering` | `*/15 * * * *` (cada 15 min) | — (función SQL directa, `public.run_qualified_leads_metering()`) | Registra en `public.billing_qualified_leads` la primera vez que cada conversación gana un sqlTag de su organización (contador monotónico — ver sección 13.2) |
| `billing-close-due-periods` | `10 5 * * *` (diario, 05:10 UTC, después del sync) | — (función SQL directa, `public.close_due_billing_periods()`) | Cierra los períodos de facturación vencidos: snapshot en `public.organization_billing_periods`, avanza la fecha de renovación (sección 13.2) |
| `billing-expire-payphone-intents` | `*/15 * * * *` (cada 15 min) | — (función SQL directa, `public.expire_stale_payphone_intents()`) | Cancela intents PayPhone huérfanos (`awaiting_payment` con `due_at` vencido) que quedaron colgados por pestaña cerrada / prepare abandonado (sección 13.8) |

Definidos en `supabase/migrations/20260426190000_harden_chatwoot_snapshots_and_sync.sql`, `20260427165000_reporting_exports_and_scheduled_runs.sql`, `20260704120100_archive_onboarding_live_data_cron.sql`, `20260706124000_billing_metering_and_renewal_cron.sql` y `20260720120000_payphone_expire_orphans.sql` respectivamente. Cada migración primero des-programa el job por nombre (`cron.unschedule`) y lo vuelve a crear — así se puede re-aplicar sin duplicar jobs. Los dos jobs de facturación no llaman a un Edge Function vía `net.http_post` como los demás — ejecutan una función de Postgres directamente, porque toda su lógica es SQL puro.

### "En vivo" (`public.*`) vs. "archivo histórico" (`cw.*`)

Hay **dos copias** de los datos que genera el bot de n8n (conversaciones de chat, citas agendadas, follow-ups, errores — ver [N8N_WORKFLOW.md](N8N_WORKFLOW.md)), a propósito:

- **`public.n8n_chat_histories` / `public.scheduled_appointments` / `public.n8n_followups_sent` / `public.n8n_error_logs`**: la copia **caliente**. El workflow de n8n lee y escribe exclusivamente aquí, en tiempo real, para todos los negocios a la vez (sin filtrar por fecha, sin borrar nada). Es lo que hace que el bot "sepa" el estado actual de una conversación.
- **`cw.n8n_error_logs` / `cw.n8n_chat_histories` / `cw.n8n_followups_sent` / `cw.scheduled_appointments`**: el archivo **histórico y durable**, uno por negocio. `archive-onboarding-live-data` corre cada hora, pero por cada negocio solo copia datos cuando **para ese negocio específico** son verdaderamente cerca de las 23:xx en **su propia zona horaria** (resuelta desde `bre.agenda_configs.timezone` de su proyecto) — o si ya pasaron más de 26h desde el último archivo exitoso (red de seguridad si se saltó una ventana). Cada negocio se archiva en su propio huso horario, no todos a la vez en un horario fijo de servidor.
- `public.*` **nunca se modifica ni se purga** por este proceso — sigue siendo la fuente que n8n necesita ver siempre completa. `cw.*` es lo que sobrevive si algo le pasa a `public.*` o a Chatwoot: en el peor caso se pierde el día en curso de un solo negocio, no el historial completo.
- El copiado es incremental e idempotente: `cw.archive_watermarks` (`organization_id`, `source_table`) guarda hasta qué `created_at` ya se copió cada negocio/tabla, y el `id` (mismo `uuid` que la fila original) hace que un `on conflict (id) do nothing` evite duplicados aunque una fila se intente copiar dos veces.

### Cómo se mantiene "vivo" el dashboard (resumen operativo)

1. **Chatwoot es la fuente de verdad de conversaciones/contactos.** `chatwoot-label-webhook` actualiza `cw.*` en tiempo real ante cada evento (mensaje nuevo, label agregada/quitada, conversación resuelta). `chatwoot-sync` corre una vez al día como reconciliación completa (atrapa lo que un webhook pueda haber perdido).
2. **El bot de n8n es la fuente de verdad de citas/chat-memory/leads capturados en conversación**, y escribe directo a `public.*` (sección anterior) — no pasa por Chatwoot ni por ningún Edge Function del dashboard.
3. **El frontend nunca lee `public.n8n_*` en vivo** para el dashboard operativo: lee `cw.*` (Chatwoot sincronizado + el archivo histórico de n8n) a través de los hooks de `application/` → adaptadores de `infrastructure/`.
4. **Snapshot local (IndexedDB)**: el navegador cachea conversaciones en IndexedDB vía `StorageService`; el dashboard lee ese snapshot para performance, con sincronización periódica en segundo plano contra Supabase — así la UI no depende de una consulta pesada en cada render.
5. Meta Ads Insights / Meta CAPI **no** pasan por n8n para el dashboard: el frontend llama a `meta-campaign-insights`/`meta-capi` directamente, que resuelven `accountId` en el body de la petición (ver bugfix de la Fase 6 en la sección 7) — no hay ningún cron involucrado en esa ruta, es siempre bajo demanda.

---

## 12. Integración con el bot de n8n (resumen — detalle completo en documento dedicado)

El chatbot conversacional que atiende cada negocio en su cuenta de Chatwoot corre en una instancia de **n8n externa**, no en este repo. No hay un archivo fuente que versionar — el registro completo de su lógica, el patrón de detección automática de negocio ("Resolve Business" → nodo "Variables"), el uso de Redis con keys `project_id::conversation_id`, las tablas de `public.*` que toca, y la lista de pendientes conocidos vive en **[N8N_WORKFLOW.md](N8N_WORKFLOW.md)**.

Punto crítico a tener presente: **el bot de n8n y el dashboard de React comparten el mismo Postgres, pero son dos sistemas separados que nunca se llaman entre sí directamente** — se comunican solo a través de las tablas (`public.*` para el bot, `cw.*` para el dashboard, puenteadas por el cron de archivo de la sección 11).

---

## 13. Suscripciones y facturación ("Opción B")

Implementado julio 2026 sobre el esquema base de la sección 4. Todo parametrizable vía datos en BD (no hay precios ni cuotas hardcodeados en el código) — cambiar un plan o una regla de cobro es un `UPDATE`, no un deploy.

### 13.1 Planes y decisión de facturación por organización

Fuente: `Nuevo_Esquema_Pricing_SimpliaLeads_Opcion_B` (workbook + `.md` del equipo). Precios con IVA (15%) incluido; IA/OpenAI la asume cada cliente (sección 8).

| Plan | Precio/mes | SQLs incluidos | SQL extra | WhatsApp incluido | Msg extra |
|---|---|---|---|---|---|
| Starter | $149 | 30 | $4.50 | 200 | $0.05 |
| Growth ⭐ | $549 | 150 | $4.00 | 1,200 | $0.04 |
| Scale | $1,099 | 350 | $3.50 | 3,000 | $0.035 |

Onboarding fee (pago único, aparte): 1 pago de $800+IVA / 2 pagos de $450+IVA / 12 cuotas de $70+IVA. Sembrado en `public.subscription_plans`/`public.billing_settings` (migraciones `20260706122000`, `20260707120000`).

**Decisión explícita**: la facturación es **por organización (negocio), nunca por proyecto BRE**. Una organización = una cuenta de Chatwoot, un dashboard, una suscripción. Un negocio que quiera un segundo bot/dashboard facturado aparte simplemente registra otra organización — no se cobra "por proyecto" porque todos los proyectos de una organización comparten el mismo contador de uso.

### 13.2 Cómo se mide el uso (y por qué es distinto del KPI del dashboard)

- **SQLs calificados**: `public.billing_qualified_leads` — una fila por conversación, la **primera vez** que gana cualquiera de los sqlTags de su organización (`public.run_qualified_leads_metering()`, cron cada 15 min). Es **monotónico a propósito**: si ese lead luego agenda cita o compra, sigue contando como facturable — deliberadamente distinto del KPI "Leads calificados" del dashboard ejecutivo, que muestra el estado **actual** (un lead que avanzó a cita ya no cuenta ahí). Facturar por estado actual penalizaría a los negocios cuyos mejores leads convierten más rápido.
- **WhatsApp**: `public.count_whatsapp_messages(organization_id, from, to)` — mensajes salientes no privados en conversaciones de canal WhatsApp, contados en vivo desde `cw.messages` (no hay tabla de staging, se recalcula on-demand).
- **Cierre de período**: `public.close_due_billing_periods()` (cron diario 05:10 UTC) — para cada suscripción con `next_renewal_at` vencido: cuenta SQLs+WhatsApp del período, calcula excedentes, escribe un snapshot inmutable en `public.organization_billing_periods` (incluye una copia congelada del plan — `plan_snapshot` — así un cambio de precio futuro no reescribe la historia), y avanza la fecha de renovación +1 mes. Espejo exacto de `src/domain/billing/pricing.ts::computePeriodCharges` (mismo cálculo en TS, testeado, y en SQL).
- **Período de facturación**: aniversario de suscripción (parametrizable vía `billing_settings.billing_period`, hoy solo implementado el modo `subscription_anniversary`).

### 13.3 RUC ecuatoriano

Validación completa (natural/pública/jurídica, mod10/mod11, dígito verificador, sufijos de establecimiento) implementada **dos veces intencionalmente** y mantenidas en sync:
- `src/domain/billing/ruc.ts` (TypeScript, valida en el formulario de `/register` antes de enviar).
- `public.is_valid_ec_ruc(text)` (plpgsql, `CHECK` constraint en `organization_billing_profiles.ruc` y re-validado dentro de `handle_new_user` — un RUC manipulado revierte el signup completo, no deja cuentas a medias).

Verificado con 20 fixtures (generados con los propios coeficientes de verificación) contra ambas implementaciones: 100% de coincidencia.

### 13.4 Registro y flujo de datos: dónde vive cada cosa

`handle_new_user()` (trigger, redefinido varias veces — última versión vigente en `20260713170000_checkout_access_tokens_and_retention.sql`, ver sección 13.7 para el detalle completo del gate de pago) hace, en una sola transacción atómica:
1. Rama `platform_admin` (solo alcanzable vía Admin API con `app_metadata.platform_admin=true`, nunca desde `signUp` del cliente): crea solo el `user_profile`, sin organización.
2. Rama invitado (`invited_organization_id` en metadata): se une a una organización existente. No requiere pago aprobado.
3. Rama de auto-registro (el caso normal, **desde julio 2026 exige un `checkout_token` de metadatos** que resuelva a un `checkout_intents` con `status='approved'` y correo coincidente — sin eso, `RAISE EXCEPTION` revierte el signup entero): crea `organizations` + `user_profiles` (`company_admin`) + `organization_members` (`company_owner`) + `organization_subscriptions` (plan/ciclo del checkout, `initial_payment_approved_at`, `discount_snapshot`) + `organization_billing_profiles` (RUC, ya validado en el checkout) — y además marca el `checkout_intents` como `converted`, haciendo backfill del `organization_id` recién creado en `payment_intents`/`payment_proofs`/`terms_acceptances`/`tax_documents`.

Meta Ads/CAPI del negocio se guardan primero en `public.organization_pending_meta_configs` (staging por organización, sin acceso `anon`/`authenticated`) durante el onboarding — porque en ese momento la cuenta de Chatwoot todavía no existe y las tablas reales (`cw.meta_ads_configs`/`cw.meta_capi_configs`) están indexadas por `chatwoot_account_id`. Se copian a las tablas reales recién cuando Simplia activa Chatwoot desde `/admin` (sección 13.5).

### 13.5 Portal `/admin` (platform_admin-only)

Reorganizado el 2026-07-14 de un layout plano de 2-3 pestañas a **4 módulos** bajo el `Tabs` de nivel superior de `AdminPortalPage.tsx` (`AdminPortalTab`: `subscriptions | activations | invoices | plans`). Un estado `OrgFilter` en memoria (`{organizationId, organizationName}`) cruza los módulos: los botones "Ver facturas"/"Ver revisión de pago"/"Ver activación Chatwoot" del detalle de un negocio cambian de pestaña/sub-pestaña y precargan el buscador de la pestaña destino con el nombre del negocio (más un badge "Filtrado por: X" descartable) — es un filtro 100% de cliente, no hay parámetro de filtro real en el servidor.

- **Suscripciones** (`SubscriptionsTab.tsx`) — directorio buscable/filtrable (nombre, correo, RUC, estado, plan) de **todos** los negocios, ya no una tabla plana con selects que mutan al instante. Click en una fila abre `SubscriptionDetailSheet.tsx` (panel lateral, primer uso real del componente `Sheet` en el repo): edición de plan/estado detrás de un diálogo de confirmación explícito (antes mutaba al cambiar el select, sin fricción — se corrigió a propósito), uso del período vigente (SQLs y WhatsApp, con el excedente en dólares ya calculado), badge de si tiene su propia key de OpenAI, los 3 enlaces cruzados de arriba, **"Ver dashboard"** (sección 14), **"Ver onboarding"**, y la eliminación completa del negocio (`admin_delete_organization`, ver abajo).
- **Activaciones** (`ActivationsTab.tsx`) — 2 sub-pestañas, ambas etapas secuenciales del mismo pipeline de alta de un negocio nuevo:
    - **"Revisión de pago"** (`PaymentsReviewTab.tsx`, antes la pestaña suelta "Pagos") — cola de comprobantes del **pago inicial** que un negocio sube en el checkout público (`/checkout`, sección 13.7), con filtro de estado (ya no oculta los aprobados, como sí hacía antes) y columna "Método de pago" (hoy siempre transferencia bancaria). Aprobar/rechazar/pedir información vía `PaymentReviewDialog.tsx` (compartido con Facturas, ver abajo) — un pago ya aprobado no se puede volver a aprobar (guard agregado tras un hallazgo de la revisión final de esta reorganización, ver más abajo).
    - **"Conexión Chatwoot"** (`PendingActivationsTab.tsx`, la vieja "Activaciones pendientes", sin cambios funcionales) — negocios cuyo proyecto BRE está `ready_for_technical_review` y cuyas 3 integraciones propias (OpenAI + Meta Ads + Meta CAPI) ya están completas. Formulario de activación: **API access token + Account ID de Chatwoot**. Al guardar: valida contra la API de Chatwoot, crea los 2 webhooks, copia el staging de Meta a las tablas reales, marca la cola de revisión técnica como `approved`, envía el correo de activación.
- **Facturas** (`InvoicesTab.tsx`, módulo nuevo) — historial unificado que no existía antes de esta reorganización: une el pago inicial (`payment_intents`, vía `admin_list_payments`) con los snapshots de `organization_billing_periods` (períodos recurrentes cerrados, vía `admin_list_billing_periods`) en una sola tabla filtrable por negocio/tipo/estado/rango de fecha. **No hay cobro automático de períodos recurrentes** — se cierran solos en la fecha de renovación (`close_due_billing_periods()`, sección 13.2) pero nadie le cobra al negocio por ellos; "Marcar pago" solo fija un `payment_status` manual (`pending`/`paid`/`waived`) más una nota vía `admin_update_billing_period_payment` — no existe un flujo de comprobante para períodos recurrentes como sí existe para el pago inicial. Es una limitación de producto conocida y aceptada a propósito (Facturas hoy es un libro contable + marcador manual, no un flujo de cobro), no un olvido.
- **Planes** (`PlansTab.tsx`, módulo nuevo) — 2 sub-pestañas: "Planes" (CRUD completo de `subscription_plans`, incluyendo planes inactivos que el catálogo público oculta — antes solo se podía reasignar un negocio a un plan ya existente, nunca editar precios/cupos ni crear un plan nuevo desde la UI) y "Descuentos" (CRUD de `billing_discounts` — la tabla existía desde el checkout público, sección 13.7, pero sin ninguna pantalla; los códigos se creaban a mano por SQL).

`admin_delete_organization` (acción de `organization-integrations-api`) llama a `public.purge_organization_data(organization_id)`: borra `cw.*` por cuenta de Chatwoot, `bre.*` por organización (cascada desde `bre.projects`), secretos del vault, usuarios de `auth.users` exclusivos de esa organización (nunca borra `platform_admin` ni usuarios con membresía en otra organización), y la fila de `organizations` — exige escribir el nombre exacto del negocio como confirmación en el modal. Los objetos de storage (`bre-raw`) se borran aparte vía la Storage API (SQL no puede borrar `storage.objects` directamente — hay un trigger `storage.protect_delete`).

**Bug real encontrado en la revisión final de esta reorganización**: los 3 módulos que tocan pagos iniciales (Activaciones → Revisión de pago, y el nuevo Facturas) reutilizan el mismo `PaymentReviewDialog.tsx`, y la acción que antes listaba pagos (`admin_list_pending_payments`) pasó a devolver **todos** los estados por defecto (antes excluía `approved` — por eso un pago ya aprobado nunca aparecía y el problema era invisible). La combinación dejó reaprobar un pago ya `approved` a un clic de distancia en dos pestañas distintas, lo que duplicaba el `tax_documents` (registro SRI) y reenviaba el correo de acceso/registro a un cliente que ya se había registrado. Corregido con un guard doble: `reviewPayment` en `payments-onboarding-api` rechaza server-side cualquier revisión sobre un pago ya `approved`, y `PaymentReviewDialog` deshabilita los 3 botones de acción en ese estado. `rejected`/`requires_information` siguen siendo revisables — el reintento del cliente abre un `payment_intents` nuevo (`createManualBankPayment`), así que nunca reutiliza uno ya aprobado.

### 13.6 Wipe y bootstrap del primer platform_admin

Antes de habilitar cobros reales se limpiaron los 2 negocios de prueba (`Prueba`, `Testing`) y sus usuarios, y se creó `soporte@simpliaconsulting.com` → luego renombrado a `admin@simpliaconsulting.com` como el primer `platform_admin` real, vía `scripts/bootstrap-platform-admin.mjs` (usa la Admin API con `app_metadata.platform_admin=true`, la única forma de alcanzar esa rama de `handle_new_user` — no es posible desde `signUp` del cliente). Verificado con conteos en 0 antes y después de cada paso.

### 13.7 Payment gate previo al registro (checkout público, `/checkout`)

Implementado julio 2026, sobre `payments-onboarding-api` (Edge Function nueva, sección 3.3). Antes de esto, `/register` era autoservicio libre; ahora **nadie puede crear una cuenta sin que Simplia apruebe primero un pago inicial**, ni siquiera para probar. El flujo completo está en la sección 5; aquí el detalle de dónde vive cada pieza.

**Estados del `checkout_intents`** (una fila por intento de contratación, creada sin login): `checkout_created → terms_accepted → awaiting_payment → proof_uploaded → pending_review → approved | rejected | requires_information → converted | canceled | expired`. Guarda snapshots inmutables del plan/precio/descuento elegidos en el momento del checkout (no se recalculan si el plan cambia después), los datos de facturación del negocio (RUC ya validado), y expira a los 30 días si nadie completa el pago (`expires_at`).

**Tablas nuevas** (migración `20260710120000_payments_onboarding_gate.sql`, más `20260713143000`/`20260713170000` de ajustes):
- `payment_intents` — un intento de pago por checkout (puede reintentarse); `provider` admite `manual_bank`/`payphone`/`kushki`/`stripe`/`ppm`. **`manual_bank` (transferencia) y `payphone` (tarjeta online) están activos**; Kushki/Stripe/PPM siguen sin integrar. **PayPhone — pago inicial:** hoy funciona por la **Cajita client-side** (puente ante el geo-bloqueo del Confirm server-side); el detalle completo del estado, la bandera y el checklist de producción están en la **sección 13.8**. **PayPhone — cobro recurrente tokenizado: NO construido** (requiere autorización de tokenización de PayPhone, distinta de la Notificación Externa, y el flujo de redirección no devuelve `cardToken`); ver `SL-PMO-002 §30.3`.
- `payment_proofs` — comprobantes subidos (máx. 3 por intento, máx. 5MB, PNG/JPG/PDF), en el bucket privado `payment-proofs`; el admin los ve vía URLs firmadas de 10 minutos, nunca URLs públicas.
- `payment_reviews` — auditoría de cada decisión de Simplia (aprobar/rechazar/pedir información), con comentario visible al cliente + comentario interno.
- `tax_documents` — la factura del pago. Se crea automáticamente `status='pending_issue'` al aprobar el pago inicial (con los datos del cliente y montos ya listos). Desde jul 2026 el admin puede **registrar la factura emitida** (acción `admin_mark_tax_document_issued`): en `PaymentReviewDialog` → sección "Facturación SRI" (`TaxDocumentRow`) ingresa número de factura, clave de acceso SRI (validada a 49 dígitos), N° de autorización y fecha, y la marca `issued`, cerrando la trazabilidad pago↔factura. Es un **MVP de emisión manual** (SL-PMO-002 §16): NO emite nada contra el SRI (sin XML/clave/autorización automáticas) — la emisión la hace el contador/Simplia en el portal del SRI y aquí se registra. El mismo diálogo muestra todo lo necesario para facturar a mano: razón social/RUC/dirección/correo del cliente (capturados y RUC-validado en `/checkout`), concepto y desglose subtotal/IVA/total. La emisión automática vía Dátil/Contífico es fase posterior. No se genera ninguna fila de `tax_documents` cuando cierra un período recurrente (`organization_billing_periods`) — el `billing_period_id` de esta tabla existe mas nunca se usa.
- `terms_documents`/`terms_acceptances` — T&C versionados (código + versión, contenido en markdown simple) con auditoría de quién aceptó qué versión, IP y user-agent.
- `checkout_access_tokens` — magic links de un solo uso, con propósito (`status`/`registration`) y vencimiento de 14 días, para que el prospecto recupere su estado o su enlace de registro sin necesitar cuenta.
- `payment_bank_accounts` — catálogo de cuentas bancarias (multi-país/banco) que se muestran en el checkout para transferir.
- `billing_discounts` — códigos de descuento (ver sección 13.5, módulo Planes) aplicados en `createCheckoutIntent` vía `?discount=CODIGO` en la URL del checkout; el descuento reduce el total del checkout **una sola vez**, `close_due_billing_periods()` no lo vuelve a aplicar en renovaciones futuras (el `discount_snapshot` de la suscripción queda guardado pero no se lee en el cierre de período — limitación conocida, no un bug).

**`cleanup_stale_checkout_requests()`** (cron diario 06:17 UTC, migración `20260713170000`): expira checkouts vencidos (30 días) y, para los que terminaron en `rejected`/`expired`/`canceled` sin convertirse y llevan más de 90 días sin actividad, borra tokens de acceso, borra los archivos y filas de `payment_proofs`, anonimiza IP/user-agent de `terms_acceptances`, borra comentarios de `payment_reviews`, y anonimiza los datos personales del propio `checkout_intents` (nombre, RUC, dirección, teléfonos, correos) marcando `metadata.pii_anonymized_at` — retención de PII acotada para solicitudes que nunca se convirtieron en cliente real.

**`has_approved_initial_payment(organization_id)`** — función `security definer` (mismo patrón que `has_organization_secret`) que `ProtectedRoute` consulta junto con el resto del estado de la organización; alimenta el gate `paymentGateSatisfied` (sección 5) — en la práctica casi nunca se ve el bloqueo real (`PaymentRequired.tsx`) porque nadie llega a tener cuenta sin pago aprobado, salvo el caso raro de que este estado regrese después de creada la cuenta.

### 13.8 PayPhone — estado, puente Cajita client-side, y checklist de go-live

**Por qué la Cajita.** PayPhone **geo-bloquea** las llamadas server-side desde IPs de nube/foráneas: `POST /api/button/Prepare` y `/api/button/V2/Confirm` responden **500** desde las Edge Functions (que además no tienen IP de salida fija), pero **200** desde Ecuador. Confirmado por PayPhone (ticket DOC-870). Documento de decisión con opciones y costos: `SL-PMO-003`. Por eso el flujo original "Botón por redirección" (server-side) quedó inservible en producción.

**Cómo funciona hoy (puente, modo prueba, jul 2026).** Flujo **Cajita client-side**: `prepare_payphone_cajita` crea el `payment_intents` (`awaiting_payment`, `due_at` +1h) y devuelve al navegador la config de la Cajita (token de PayPhone, `clientTransactionId` = `provider_reference`, montos en centavos, `responseUrl`). El SDK `PPaymentButtonBox` renderiza el formulario **en el navegador del cliente (IP de Ecuador → pasa el geo-filtro)**; el **Confirm** obligatorio se hace **client-side** (`fetch` a `paymentbox.payphonetodoesposible.com/api/confirm`, CORS abierto) y luego `confirm_payphone_cajita` registra el resultado y aprueba **idempotentemente** vía `approveCheckoutPayment`. Verificado e2e en prueba: check verde en PayPhone, sin reversión, cuenta + suscripción provisionadas. **Retorno robusto:** si PayPhone vuelve a la "Url de respuesta" estática de su panel (sin token en la ruta), `CheckoutLookupPage` recupera el checkout por `clientTransactionId` (guardado en `sessionStorage` como `pp_cajita_tx_*`) → confirma → navega a `/checkout/status/:token`.

**Concesión de seguridad (sólo válida como puente, no dinero real).** El backend **no puede re-verificar** el pago (el Confirm server-side está geo-bloqueado), así que confía en el resultado confirmado por el cliente. Es *spoofable*: aceptable en pruebas, **NO** para producción con dinero real. La verificación server-side robusta requiere el **proxy** (SL-PMO-003, decisión de Dirección).

**Bandera `billing_settings.active_payment_provider`** (jsonb): `{ active, online, prepared, stripe }`. El frontend (`CheckoutPage.tsx`) habilita el botón "Tarjeta de crédito o débito" **sólo si `online` incluye `"payphone"`** (`catalog.paymentProvider.online`); si no, el botón sale como "Próximamente". `active` es el método por defecto (`manual_bank`). **Kill-switch sin desplegar:** poner `online: []` desactiva la Cajita al instante (queda sólo transferencia). Valor de producción-puente actual: `{ active: "manual_bank", online: ["payphone"], prepared: ["payphone"], stripe: "out_of_scope" }`.

**Intents huérfanos → expiración automática** (migración `20260720120000_payphone_expire_orphans.sql`). Un pago autorizado que nunca se confirma (pestaña cerrada / `prepare` abandonado) deja un intent PayPhone colgado en `awaiting_payment`; PayPhone reversa la autorización a los ~5 min. `public.expire_stale_payphone_intents()` (cron `billing-expire-payphone-intents`, cada 15 min + llamada *lazy* al listar pagos en el backend) los marca `canceled` cuando vence su `due_at`. Sólo toca `provider='payphone'`. Cancelar **no** bloquea una aprobación tardía (reconcilia por `provider_reference`).

**Webhook `NotificacionPago` (Notificación Externa, aprobada) = auditoría, NO auto-aprobación.** El webhook llega con el resultado completo (`StatusCode`, `TransactionStatus`, `TransactionId`, `ClientTransactionId`, `AuthorizationCode`) y se graba en `provider_webhook_events`. **No se usa para aprobar**: se comprobó con datos reales que PayPhone envía `StatusCode=3/"Approved"` al **autorizar**, incluso en transacciones que luego se **reversan** por falta de captura (p. ej. la tx `89253927` llegó "Approved" por webhook pero se reversó por no confirmarse). Sólo el Confirm server-side distingue capturado vs reversado, y está geo-bloqueado. Por eso `reconcilePayphoneTransaction` **siempre** intenta el Confirm server-side y, si falla por geo-bloqueo, marca el evento `ignored` (no `error`) — señal de "recibido pero no accionable hasta que exista el proxy". **Falla seguro:** sin Confirm, PayPhone reversa y el intent expira; no se cobra ni se crea cuenta.

**Checklist de go-live (qué falta para producción con dinero real):**
- ✅ *Hecho (ingeniería del puente):* Cajita client-side + retorno robusto, expiración de huérfanos, webhook como auditoría, bandera/kill-switch, trazabilidad (`verified_by`, `external_transaction_id`), verificación e2e en modo prueba.
- 🚧 *Compuertas externas (no son código):*
  1. **Decisión de Dirección** sobre el proxy (`SL-PMO-003 §9`) → habilita la re-verificación server-side; sin ella, sólo es seguro el modo prueba.
  2. **Credenciales de producción** de PayPhone (hoy `PAYPHONE_TOKEN`/`PAYPHONE_STORE_ID` son de la app de **prueba**) + dominio/Url de respuesta del panel apuntando a producción.
  3. **Tokenización recurrente** (futuro) para cobro mensual automático; hoy el recurrente es **manual** (Facturas).
- **Orden seguro para producción-real** una vez Dirección decida: (1) parar el proxy Ecuador/foráneo (A/B), (2) volver el Confirm a server-side detrás del proxy (quitar la concesión client-side), (3) cambiar a credenciales de producción, (4) smoke e2e con tarjeta real de bajo monto, (5) recién ahí subir el volumen.

---

## 14. `/admin` → "Entrar como administrador": acceso real de platform_admin a la app completa de cualquier negocio

Antes de esto, `platform_admin` no tenía forma de ver el dashboard operativo de un negocio (sin organización propia, `ProtectedRoute` lo redirige de `/` a `/admin`). Reemplaza por completo a la cuenta de soporte sintética por proyecto (sección 6.2). **Actualizado 2026-07-27** (sección 14.7): dejó de ser una vista de solo-dashboard hecha aparte — ahora reutiliza literalmente la app real del cliente (`CustomerAppShell` + sus rutas), botón renombrado a "Entrar como administrador".

### 14.1 El problema de fondo

Casi ninguna consulta del dashboard (`SupabaseDashboardReadClient`, `DashboardDataContext`, `HistoricalTrendLayer`, etc.) filtra por `chatwoot_account_id` explícitamente en el código — todas dependen 100% de RLS para restringirse "al negocio del usuario actual". Para `platform_admin`, el helper `public.is_member_of_chatwoot_account()` siempre devolvía `true` (bypass total) — si el frontend simplemente montara esas pantallas, se verían **todos los negocios mezclados**, no uno solo.

### 14.2 La solución: un único punto de control, verificado en producción

En vez de tocar cada archivo de consulta (decenas), se modificó **una sola función**: `public.is_member_of_chatwoot_account()` — el helper que ya usan **todas** las políticas RLS de `cw.*` (migración `20260707150000_admin_view_as_scoping.sql`). Cuando el frontend manda el header `x-admin-view-account` (solo lo hace la vista "Ver dashboard"), la función restringe a `platform_admin` a exactamente ese `account_id` — igual que si fuera un miembro real de ese negocio. Sin el header, el comportamiento no cambia (compatibilidad total con el estado anterior).

**Verificado antes de dar por cerrado** (no solo revisando el SQL): se inyectaron 2 conversaciones falsas en la cuenta de un negocio real y 1 en una cuenta distinta, y se confirmó vía 3 llamadas HTTP reales que: sin header se ven las 3 (comportamiento sin cambios), con el header del negocio A se ven solo esas 2, con el header del negocio B se ve solo esa 1. Datos de prueba borrados después.

### 14.3 Piezas del lado del frontend

- `src/lib/adminViewContext.ts` — estado en memoria (`{ organizationId, chatwootAccountId }`, nunca persistido; se limpia solo al recargar la pestaña, y explícitamente al salir de la vista o cambiar de usuario en `AuthContext`). Expone `subscribeAdminViewTarget` para que otros módulos reaccionen al entrar/salir de la vista.
- `src/lib/supabase.ts` — el cliente Supabase singleton usa un `fetch` personalizado que agrega los headers `x-admin-view-account`/`x-admin-view-organization` **solo** a `/rest/v1/*` y a las Edge Functions parcheadas para leerlos (ver 14.4) — el resto de funciones no reciben el header y siguen exactamente igual que antes.
- `src/context/AuthContext.tsx` — se suscribe a `subscribeAdminViewTarget` y expone `organizationId` como `adminViewOrganizationId ?? organizationId` (el propio del perfil solo cuando no hay vista activa), más un nuevo `isAdminViewingAs: boolean`. Esto es lo que hace que **cualquier** página que lea "mi organización" desde `useAuth()` funcione sola durante la vista, sin cableado admin-específico por página.
- `src/components/ProtectedRoute.tsx` — un `platform_admin` con `isAdminViewingAs=true` pasa por **cualquier** ruta, incluidas las de `allowedRoles` (antes solo pasaba por rutas sin restricción de rol); sin vista activa, el comportamiento es idéntico al de antes (solo `/admin` y rutas sin `allowedRoles`).
- `src/components/CustomerAppShell.tsx` — el mismo shell que usa cualquier negocio (`/`, `/facturacion`, `/team`, `/ayuda`, `/ajustes`): con `isAdminViewingAs=true` fuerza `canManage=true` (para que Facturación/Equipo se vean aunque `platform_admin` no sea `company_owner`/`company_admin`) y pinta la banda "Viendo la app de X como administrador de Simplia" con botón "Volver al portal" (antes esa banda solo existía en la vista dashboard-only de abajo).
- `src/features/admin/ui/AdminOrgDashboardView.tsx` — ruta `/admin/organizations/:organizationId/dashboard`: ya **no** monta una vista propia. Resuelve el `chatwoot_account_id` del negocio, activa el contexto de vista, y redirige a `/` — de ahí en adelante es la app real (`CustomerAppShell` + rutas normales) la que renderiza todo, banda incluida.
- `src/features/settings/ui/SettingsPage.tsx` / `AccountSection.tsx` — sus gates `canManageOrganization(role)` se volvieron `canManageOrganization(role) || isAdminViewingAs`, mismo motivo que el de `CustomerAppShell`.

### 14.4 Edge Functions que también necesitaron el ajuste

`chatwoot-proxy` (conversaciones "en vivo" de Chatwoot), `organization-integrations-api` (estado de integraciones, guardar la key de OpenAI del negocio viendo), `generate-ai-report` (reportes IA), `invite-organization-member` (pestaña Equipo), `payments-onboarding-api` (Facturación — `requireOrganizationMember`, agregado 2026-07-27), `support-api` (Ayuda/Soporte — `getAuthProfile`, agregado 2026-07-27) resuelven normalmente "la organización del propio perfil del usuario" — para `platform_admin` eso es `null`. Las 6 se parchearon para: si el rol es `platform_admin` y llega `x-admin-view-organization`, usar esa organización en vez de la propia (nula), sin exigir membership. `meta-campaign-insights`/`meta-capi` no necesitaron cambios — ya confiaban en el `accountId` que manda el cliente, sin resolver organización propia.

### 14.5 Bug crítico real encontrado durante la implementación (post-mortem)

La primera versión de `fetchWithAdminViewHeaders` combinaba headers con `{ ...init.headers, 'x-admin-view-account': ... }`. `postgrest-js` pasa `init.headers` como una instancia real de `Headers`, no un objeto plano — y hacer *spread* de un `Headers` con `{...}` lo **vacía por completo** (no expone sus entradas como propiedades enumerables propias). Resultado: en cuanto se activaba "Ver dashboard", **cada** petición perdía silenciosamente `Authorization` y `apikey`. Esto rompía simultáneamente: Meta Ads Insights ("Failed to send a request to the Edge Function"), las conversaciones en vivo/históricas ("No se pudo cargar ni Chatwoot live ni Supabase histórico"), y — el síntoma más confuso — la propia sesión del admin: al fallar silenciosamente su consulta de perfil, `AuthContext` caía al rol seguro por defecto (`operator`), mostrando "Acceso restringido" en `/onboarding-bre` hasta recargar la página.

### 14.6 Segundo bug crítico real (post-mortem, 2026-07-09): el refresh de token del admin borraba el `chatwootAccountId` de la vista

**Síntoma**: probando "Ver dashboard" en vivo, Meta Ads y Meta CAPI funcionaban un rato y luego, sin ninguna acción del usuario, volvían a fallar — el modal de configuración se bloqueaba de nuevo, o un guardado silenciosamente escribía en una fila `account_id = 0` en vez de la cuenta real del negocio (ver sección 8/CLAUDE.md, gotcha de Meta CAPI/Ads).

**Causa raíz** (confirmada contra los logs reales de Supabase Auth, no una suposición): Supabase refresca el access token automáticamente en segundo plano. Cada refresh dispara `onAuthStateChange` en `AuthContext`, que vuelve a correr `checkOnboardingStatus(orgId)` para el perfil del usuario logueado — el propio `platform_admin`, no el negocio que está viendo. Como un `platform_admin` no tiene organización propia, `orgId` siempre es `null` ahí, y la rama `if (!orgId)` hacía `setChatwootAccountId(null)` sin condición — pisando el `chatwootAccountId` del negocio que `AdminOrgDashboardView` había fijado al entrar a "Ver dashboard". Esto ocurre en cualquier momento de la sesión, sin relación con lo que el admin esté haciendo en pantalla, lo que lo hacía parecer un bug intermitente/aleatorio.

**Fix**: `checkOnboardingStatus` ahora revisa `getAdminViewTarget()` (`src/lib/adminViewContext.ts`) antes de limpiar `chatwootAccountId` — si hay una sesión de "Ver dashboard" activa, no la toca. Al salir de la vista (o cerrar sesión), `AdminOrgDashboardView`/`clearCacheOnUserChange` siguen limpiando ambos estados juntos como antes, así que no queda un `chatwootAccountId` obsoleto tras salir.

**Fix**: siempre combinar headers vía `new Headers(init?.headers)` + `.set(...)`, nunca `{...headers}`. Verificado con una reproducción directa en Node comparando ambos métodos antes de dar el fix por bueno. **Lección para código futuro**: cualquier wrapper de `fetch` que reciba `init.headers` debe asumir que puede ser una instancia de `Headers`, no un objeto plano.

### 14.7 De "solo dashboard" a la app completa (2026-07-27)

**Motivo**: "Ver dashboard" montaba `DashboardDataProvider`+`DashboardLayout` a mano en una ruta propia (`AdminOrgDashboardView`), sin sidebar ni acceso a Facturación/Equipo/Ayuda/Ajustes — un admin viendo un negocio no podía ver lo mismo que ese negocio ve. Además, cualquier pestaña nueva que se agregara a `CustomerAppShell` en el futuro no aparecería acá salvo que alguien la replicara a mano en la vista admin.

**Cambio**: en vez de mantener una vista paralela, la vista admin ahora **es** la app real — mismas rutas (`/`, `/facturacion`, `/team`, `/ayuda`, `/ajustes`), mismo `CustomerAppShell`, mismos componentes de página. El detalle técnico está en 14.3/14.4. Efecto práctico: cualquier feature nueva que se agregue al sidebar del cliente aparece sola en la vista admin, sin trabajo adicional — siempre que la Edge Function que la alimente resuelva `x-admin-view-organization` (si es una función nueva, agregarla a `ADMIN_VIEW_EDGE_FUNCTIONS` en `src/lib/supabase.ts` y aplicar el mismo patrón de `getAuthProfile`/`requireOrganizationMember` que ya usan las 6 de la sección 14.4).

**Botón "Proyectos" eliminado** del header de `/onboarding-bre` (solo lo veía `platform_admin`): quedó redundante porque `SubscriptionDetailSheet`/`TrialsTab` ya enlazan directo a `/onboarding-bre/:projectId` de cada negocio ("Ver onboarding") — no hacía falta una lista aparte para llegar ahí.

**Botón renombrado**: "Ver dashboard" → "Entrar como administrador" en Suscripciones (`SubscriptionDetailSheet.tsx`) y Pruebas (`TrialsTab.tsx`), reflejando que abre la app completa, no solo el dashboard. `TrialsTab` (negocios en prueba, sin convertir todavía) recibió el mismo botón — antes solo existía en Suscripciones — más "Ver onboarding"; el backend de `admin_list_trials` (`organization-integrations-api`) ahora resuelve `projectId`/`chatwootConfigured` por negocio para habilitarlos (2 queries batcheadas, no N+1).

**Alcance no cubierto todavía**: `accessState`/`subscriptionStatus`/`onboardingCompleted` en `AuthContext` siguen reflejando el estado del **propio** `platform_admin` (siempre vacío), no el del negocio visto — por diseño, para no tener que auditar cada gate de `ProtectedRoute` en esta pasada. Efecto: el banner de prueba gratuita de `CustomerAppShell` no aparece al ver un negocio en trial, aunque el resto de la app sí carga correctamente. No bloqueante, pendiente si se necesita más adelante.

## 15. Incidente: `chatwoot-sync`/`chatwoot-repair-conversations` nunca sincronizaron en multi-tenant (post-mortem, 2026-07-09)

**Contexto**: durante una auditoría de "¿qué pasa con los datos del dashboard si Chatwoot se cae?" se encontró que `cw.conversations_current`, `cw.messages` y `cw.contacts_current` estaban **completamente vacías** — cero filas — pese a que el proyecto de producción lleva activo desde 2026-07-01 y `cw.raw_ingest` mostraba cientos de webhooks reales de Chatwoot llegando cada minuto. Es decir: la promesa de la sección 11/12 ("`cw.*` es lo que sobrevive si algo le pasa a Chatwoot") no se estaba cumpliendo en absoluto — si Chatwoot se hubiera caído ese día, el dashboard no tenía nada a lo que recurrir.

### Causa raíz

`chatwoot-sync` (el job diario `sync-chatwoot-diario`) todavía leía las credenciales de Chatwoot desde variables de entorno globales de un solo negocio (`VITE_CHATWOOT_ACCOUNT_ID`/`VITE_CHATWOOT_API_TOKEN`) — un patrón heredado de antes de que el proyecto fuera multi-tenant. Esas variables correctamente **nunca se configuraron** como secretos de la Edge Function (no deben existir ahí, ver sección "Environment variables" de `CLAUDE.md`), así que la función tiraba `Error("Missing required Supabase or Chatwoot environment variables.")` en su primera línea, **antes de escribir una sola fila en `cw.sync_runs`** — por eso esa tabla también estaba vacía. `pg_cron` marcaba el job como `succeeded` todos los días de todas formas: ese estado solo confirma que `net.http_post` encoló la llamada HTTP, no que la función terminó bien ni que escribió nada.

`chatwoot-repair-conversations` (se dispara automáticamente después de cada actualización manual de un lead, ver `useLeadWorkflowUpdate.ts`) tenía exactamente el mismo patrón.

Como consecuencia, `cw.contacts_current` nunca se sembraba — y eso rompía en cascada al webhook en tiempo real (`chatwoot-label-webhook`), que sí resolvía credenciales correctamente pero fallaba al hacer `upsert` en `conversations_current` por la foreign key hacia un `contacts_current` vacío. El error se capturaba silenciosamente (`catch` genérico → 400), sin alertar a nadie.

**Bug secundario encontrado al verificar el fix en vivo**: `cw.attribute_definitions` tiene su única unique constraint real sobre `chatwoot_attribute_id`, pero `upsertAttributeDefinitions` usaba `onConflict: "attribute_scope,attribute_key"` — un patrón de un documento de referencia desactualizado (`docs/context/Implementacion_Supabase_SimpliaLeads_ISO10013_v1_2.md`, plantilla de replicación, no el esquema real ya evolucionado). Nunca se había disparado porque `chatwoot-sync` nunca llegaba tan lejos.

### Fix

- `chatwoot-sync` y `chatwoot-repair-conversations` ahora resuelven cuenta y token de Chatwoot por organización (`public.organization_chatwoot_accounts` + `get_organization_secret(org_id, 'chatwoot_api_token')`), igual que ya hacía `chatwoot-label-webhook`. `chatwoot-sync` recorre todas las organizaciones registradas en un solo run (o una sola si el body trae `organization_id`); `chatwoot-repair-conversations` resuelve la organización del usuario que llama vía su JWT, con fallback a la organización dueña de la conversación ya sincronizada.
- `chatwoot-label-webhook` y `chatwoot-repair-conversations` ahora hacen `upsert` del contacto en `contacts_current` **antes** que el de la conversación, para no volver a romper esa FK con leads nuevos en tiempo real.
- `dashboardAccountId` (usado para `cw.label_catalog`/`cw.dashboard_tag_settings`/`cw.attribute_key_catalog`) dejó de caer a un `Deno.env.get("DASHBOARD_ACCOUNT_ID") ?? 0` — ahora siempre es el `chatwoot_account_id` real ya resuelto, el mismo tipo de corrupción `account_id=0` que ya documentaba el gotcha de Meta CAPI/Ads en `CLAUDE.md`.
- `upsertAttributeDefinitions` corregido a `onConflict: "chatwoot_attribute_id"`.

**Verificado en vivo, no solo por lectura de código**: se invocó `chatwoot-sync` manualmente contra el negocio real (`net.http_post` con las mismas credenciales que usa el cron) y devolvió `success:true` con 5 conversaciones, 88 mensajes, 5 contactos y 9 etiquetas sincronizadas; se confirmó después contra la base que `cw.conversations_current`/`messages`/`contacts_current` efectivamente tenían esas filas y `cw.sync_runs` mostraba `status: 'success'`. `chatwoot-repair-conversations` se probó por separado contra una conversación real (id 68), resolvió correctamente `account_id: 160227` por la ruta de fallback.

### Hallazgo de seguridad relacionado (mismo día, misma auditoría)

`public.count_whatsapp_messages` (usada por `/admin` → "Suscripciones" para calcular consumo de WhatsApp) es `SECURITY DEFINER` y estaba expuesta vía `/rest/v1/rpc/` **sin ningún chequeo de autorización** — a diferencia de sus funciones hermanas (`has_organization_secret`, `has_organization_role`, etc.), que sí llevan el guard `auth.role() = 'service_role' or is_organization_member(...) or check_is_platform_admin()`. Cualquier usuario autenticado de cualquier negocio podía llamar la función con el `organization_id` de otro negocio y leer su volumen de mensajes. Corregido en la migración `20260709170000_fix_count_whatsapp_messages_authz_and_trigger_grant.sql` con el mismo guard; verificado simulando un usuario ajeno vía `set_config('request.jwt.claims', ...)` — la condición de autorización evalúa `false` y la función devuelve `0` en vez del dato real. La misma migración revoca `EXECUTE` de `anon`/`authenticated` sobre `public.set_n8n_chat_history_tenant_columns()` (función trigger de `public.n8n_chat_histories` que no tenía por qué estar en la API pública — no afecta el trigger, que sigue disparando normalmente).

### Hallazgo de infraestructura (no es un bug de código, requiere decisión de negocio)

La organización de Supabase (`pkjabzmrugvvgfyqpgux`, "Simplia Leads SaaS") está en **plan Free**. Según la documentación oficial de Supabase, los backups automáticos diarios solo existen desde el plan Pro en adelante — en Free no hay ningún backup de la base de datos a nivel de plataforma. Es decir, hoy la única protección contra pérdida de datos es la replicación aplicativa descrita en la sección 11 (que este mismo incidente demostró que puede romperse silenciosamente). Pendiente de que el negocio decida subir a Pro (backups diarios automáticos, sin configuración adicional una vez pagado) — no es algo resoluble vía migración o Edge Function.

### Lección para futuras investigaciones

`pg_cron` en estado `succeeded` **no** significa que el job hizo lo que debía — solo que el `net.http_post` se encoló sin error de SQL. Para confirmar que un cron que llama una Edge Function realmente funcionó: (1) revisar que la tabla de log propia de esa función (`cw.sync_runs` para `chatwoot-sync`) tenga filas recientes con `status: 'success'`, no solo que el cron aparezca en `cron.job_run_details`; (2) si hace falta, invocar la función manualmente vía `net.http_post` con las mismas credenciales del vault (`chatwoot_sync_project_url`/`chatwoot_sync_jwt`) y leer la respuesta real en `net._http_response`.

## 16. Sidebar global, Centro de Ayuda y Soporte MVP (2026-07-23)

Estado vigente: **implementado y desplegado; contenido audiovisual pendiente de aprobación**.

- `CustomerAppShell` envuelve Dashboard, Ayuda, Facturación y Equipo con sidebar colapsable en escritorio y drawer móvil. Ajustes se muestra deshabilitado como `Próximamente`; Onboarding no aparece.
- `/onboarding-bre` continúa siendo el gate automático de negocios incompletos. Solo `company_owner`, `company_admin`, `project_admin` y `platform_admin` pueden abrir sus rutas; roles operativos quedan fuera.
- `/facturacion` está restringido a propietario/administradores y combina edición de `organization_billing_profiles` con periodos y comprobantes. RUC se valida en frontend y PostgreSQL; cambios de RUC/razón social requieren confirmación y quedan auditados.
- `/ayuda` muestra tres pestañas cliente: `Videos guía`, `Preguntas FAQ` y `Soporte`. Con el interruptor apagado, Videos y FAQ muestran mockups `Próximamente`; Soporte permanece funcional.
- El formulario cliente solicita módulo, urgencia y problema. Crea primero un ticket `SUP`, registra actividad y evento saneado, y luego intenta notificar por Resend. La UI solo confirma el código: no muestra correo, responsable, temporalidad del canal, decisiones de MVP ni escalamiento interno.
- El destino vigente es `justin.gomezcoello@simpliaconsulting.com`, administrable desde datos y visible solo internamente. Los canales WhatsApp están archivados.
- Migraciones aplicadas: `20260722120000_help_center_support.sql` y `20260723120000_help_center_email_support.sql`.
- `support-api` versión 2 está activa y responde correctamente a preflight `OPTIONS`, resolviendo el bloqueo CORS observado desde Cloudflare.
- `support-api` filtra contenido cliente a `published` y `audience_roles`; las acciones `admin_*` exigen `platform_admin`. La activación exige al menos 12 videos publicados con URL válida de Loom y una FAQ publicada.
- `/admin` incorpora `Soporte`: Resumen, Tickets, Canales y Contenido. Los tickets usan P0-P3, estados canónicos, SLA L-V 09:00-18:00 `America/Guayaquil`, responsables, notas, adjuntos privados y clasificación de aprendizaje.
- Estado de contenido: 20 videos `draft`, 17 FAQs `draft`, interruptor global apagado. Los guiones técnicos están preparados; falta ajuste comercial, aprobación de jefatura, grabación, Loom y QA.
- Pendientes de endurecimiento documentados: prueba controlada de correo real; validación server-side de nota obligatoria al cerrar; alerta específica de P0/P1 sin responsable/próximos a vencer; métricas segmentadas por organización, módulo y categoría.
- Frontend productivo verificado en la versión Cloudflare `699479df-3940-41d3-95b6-e4959090c87b`. `npm run check` aprobó.

Paquete documental canónico:

- `docs/help-center/README.md`
- `docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_MVP.md`
- `docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_MVP.docx`
- `docs/help-center/IMPLEMENTACION_TECNICA_CENTRO_AYUDA_SOPORTE.md`
- `docs/help-center/OPERACION_APROBACION_PUBLICACION_CONTENIDO.md`
- `docs/help-center/ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md`

El Word y el Markdown del plan se generan desde `scripts/docs_generation/create_help_center_video_plan_docx.py`. La infraestructura permanece activa mientras el contenido público sigue apagado.

## 17. Módulo Ajustes (settings del negocio y del bot) + placeholders Campañas/Integraciones (2026-07-23)

Estado vigente: **diseño aprobado; implementación por fases en curso**. Diseño canónico y estado real: `docs/ajustes/` (`PLAN_MODULO_AJUSTES_SETTINGS_BOT.md` + `ESTADO_Y_PENDIENTES_AJUSTES.md`).

- **Qué es**: habilita el ítem "Ajustes" del sidebar (deshabilitado como `Próximamente` desde el trabajo del Centro de Ayuda) como página real `/ajustes` con 3 secciones: **Cuenta** (todos los roles), **Notificaciones** y **Bot** (solo admins del negocio). Una sección "Preferencias" (config. del embudo, reusando `TagConfigDialog` del dashboard) se construyó y luego se retiró deliberadamente (2026-07-24) — esa configuración sigue viviendo solo en el toolbar del Dashboard. La sección Bot implementa la **Fase 5 pendiente de Onboarding Break** ("Settings y regeneración controlada", ver `docs/onboarding-break/`): edición por módulos de todo lo que afecta el prompt (comportamiento, FAQs, plantillas, filtros, datos del lead, ubicaciones/horarios, agenda, restricciones), con regeneración controlada, versión nueva por cambio, publicación por el negocio y rollback, todo auditado en `bre.audit_logs`.
- **Reglas de producto cerradas**: el objetivo operativo (citas ↔ reuniones) es **inmutable** — se muestra read-only, no existe vía de cambio ni por UI ni por API; la sección Bot solo se habilita **tras la activación de Chatwoot** (antes, el único flujo de edición es el wizard + revisión técnica con `save_prompt_candidate`); el negocio publica sus propios cambios con preview del diff de bloques y rollback en un clic — Simplia no aprueba cambio por cambio.
- **Base técnica que lo hace viable** (ya existente): el AI Brain devuelve solo decisiones estructuradas y el Prompt Compiler determinístico (`buildOperationalAssets`) arma los bloques — recompilar con los mismos datos estructurados produce bloques byte-idénticos, así que "regenerar solo lo afectado" se cumple recompilando y reutilizando las decisiones IA almacenadas (`filter_rules`, `lopdp_config`).
- **Gap que cierra**: nada marca jamás `bre.prompt_versions.status = 'published'` — todas las versiones quedan `candidate` y el nodo "Bring BRE bot version" de n8n toma la última por `version_number`. El módulo introduce el ciclo real (`publish`/`rollback` + `published_at/by` + backfill para negocios activados) y el cambio manual de la query de n8n a `status='published'` (ambos workflows, en la UI de n8n — ver `N8N_WORKFLOW.md` §0 por qué no por API).
- **Sidebar**: se agregan «Campañas» (módulo Outbound futuro — spec en `docs/outbound/`) e «Integraciones» (conexión de canales: WhatsApp, Instagram, TikTok, Facebook, Telegram, página web) como ítems deshabilitados `Próximamente`, visibles solo para admins.
- **Docs centralizados** (antes en la carpeta externa de PMO): `docs/onboarding-break/` (spec + roadmap originales con mapa doc→realidad), `docs/outbound/` (spec v0.2 auditada), `docs/ajustes/` (diseño canónico). Ver Plan Maestro §3.3 (actualización v1.5, INI-09/INI-10/INI-11).

## 18. Sesión 2026-07-28: onboarding de reuniones — Google en Activación, view-as en el wizard, cupos y `EXTRACT_CONFIRMATION_TEMPLATE` roto

Cadena de bugs encontrados probando el flujo de **reuniones** en vivo (Test 1/Test 2), todos corregidos y desplegados el mismo día.

### 18.1 Tarjeta "Reuniones con Google Meet" duplicada en Objetivo

El paso "Objetivo operativo" del onboarding todavía pedía un correo de calendario con un aviso de "configuración técnica pendiente" — un remanente de antes de que existiera la conexión Google OAuth self-service (esa conexión real vive en "Activación", ver sección 6.4/`ConnectStep`). Se quitó la tarjeta (solo queda el aviso del costo de USD 300) y se relajó el constraint `operational_meetings_require_email` en `bre.operational_objectives` (migración `20260728120000`) ya que `calendar_email` quedó opcional/legado. La tarjeta de Google en Activación ahora aclara, cuando el objetivo es reuniones, que esa cuenta es donde se crean los eventos de Calendar y el link de Meet.

### 18.2 `isPlatformAdmin` sin `isAdminViewingAs` en el wizard de onboarding-bre

El rework de "Entrar como administrador" (sección 14.7) nunca tocó `OnboardingBreRoute.tsx`: `GenerateStep`, `ConnectStep` y `ProjectWizard` seguían computando `isPlatformAdmin` como `role === "platform_admin"` puro, sin restar `isAdminViewingAs`. Efecto: un admin viendo un negocio con "Entrar como administrador" seguía cayendo en las vistas reducidas pensadas para cuando el admin navega directo sin organización propia (panel técnico completo en "Generar" en vez del resumen simple; "Se gestiona desde el portal interno" en vez del checklist real de 4 integraciones en "Activación"). Corregido a `role === "platform_admin" && !isAdminViewingAs` en los tres sitios — bajo view-as, `organizationId` ya resuelve al negocio visto (mismo mecanismo de la sección 14), así que las queries de estado ahora sí funcionan. Se aprovechó para eliminar el panel `AiBrainDecisionPanel` duplicado de `GenerateStep` (ya vive en la pestaña dedicada "Activar asistente", solo para platform_admin real).

### 18.3 `dashboardActive` con dos atajos de facturación independientes que ignoraban Chatwoot

Bug real, no solo de view-as: `ConnectStep` mostraba "¡Tu dashboard está activo!" antes de que Simplia conectara Chatwoot, para cualquier negocio cuya suscripción ya estuviera `active`/`past_due` sin pasar por el sistema de prueba gratuita (negocios de prueba con suscripción seteada directa, o un pago inicial aprobado antes de terminar el onboarding). Dos fuentes independientes de `dashboardActive` tenían el mismo defecto:
- `organization_has_operational_access()` (usada por `getStatusForOrg`): vuelve `true` con solo `organization_subscriptions.status in ('active','past_due')`, sin mirar si existe fila en `organization_chatwoot_accounts`. Corregido exigiendo también `chatwoot_account_id is not null`.
- `get_my_access_state()` (usada por `AuthContext.accessState`, consumida vía `hasOperationalDashboardAccess`): mismo atajo por suscripción activa. Se quitó ese fallback de `ConnectStep` por completo — ahora `dashboardActive` depende únicamente de `status?.dashboardActive` (el que sí exige el mapping de Chatwoot).

Confirmado con Test 2 (`subscription_status = active`, `chatwoot_account_id = null`, todavía en la cola de "Conexión Chatwoot" de `/admin`): antes del fix mostraba activo sin estarlo; después, correctamente en espera.

### 18.4 n8n: `Does that appointment already exist?` ignoraba `capacity_per_slot` (ambos workflows)

Detalle completo en `N8N_WORKFLOW.md` §4.4. El nodo bloqueaba una nueva cita/reunión si **cualquier** cita ya existía en esa fecha+hora(+sede), sin comparar contra los cupos configurados en el onboarding (`bre.agenda_configs.capacity_per_slot`). Encontrado con Test 1 (`capacity_per_slot = 2`): la segunda cita en el mismo horario se rechazaba por error. Corregido para comparar un `count(*)` real contra la capacidad; `capacity_per_slot = 0` (cupos ilimitados) nunca bloquea. Aplicado y verificado por API en citas y reuniones.

### 18.5 n8n: `EXTRACT_CONFIRMATION_TEMPLATE` de reuniones nunca detectó nada — ninguna reunión llegó jamás a producción

El más grave de la sesión. Detalle completo en `N8N_WORKFLOW.md` §4.5. El nodo de reuniones era una copia sin adaptar del de citas (anclas de detección "cita ha sido agendada con éxito"/"en la agencia", que no existen en la plantilla de reuniones) más una discrepancia de forma (`.output.*` que seis nodos posteriores leían pero que el nodo nunca producía) — confirmado contra producción: **cero filas de `scheduled_appointments` con objetivo reuniones han existido jamás**. Reescrito por completo: anclas correctas, extracción de campos que antes no existían en absoluto (`start_event`/`end_event`/`titulo_reunion`/`descripcion`, necesarios para que `Create an event` cree el evento real de Google Calendar), `business_timezone` resuelto desde configuración (no del texto del bot). Probado contra el mensaje real de la ejecución `#213` más una batería adversarial de 12 casos antes de desplegar.

**Pendiente de confirmar por el negocio** (no verificable sin disparar una conversación real): que una reunión completa de punta a punta cree la fila en `scheduled_appointments`, el evento real en el Google Calendar del negocio, y envíe el correo de confirmación — la lógica de extracción está probada exhaustivamente offline, pero el flujo completo (incluyendo la llamada real a la API de Google Calendar) no se ha ejercitado en vivo todavía tras este fix.
