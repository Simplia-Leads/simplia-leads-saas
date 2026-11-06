# Estado del proyecto — SimpliaLeads SaaS

Documento de referencia completo: qué es este proyecto, cómo está construido, qué se hizo en la migración a SaaS multi-tenant, y qué queda pendiente/fuera de alcance a propósito. Pensado para retomar el contexto completo sin tener que releer el historial de commits o de conversaciones.

> Para instrucciones operativas del día a día (comandos, cómo levantar el proyecto) ver [README.md](README.md). Este documento es el "por qué" y el "hasta dónde".

## Estado vigente — 6 de noviembre de 2026

- **El asistente sigue el flujo que configura cada negocio** y solo afirma lo que el negocio le dio: dirección, precios y coberturas. La plataforma de la reunión sale de su calendario (§52, `docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md`).
- **Lo que recopila se ve en la app:** ficha y recorrido del lead en las tres ventanas de conversación, y «Leads para atender» en Seguimiento.
- **Avisos:** van a los correos que configura el negocio; sin ellos, a su dueño.
- **Buffer de mensajes:** la clave de Redis lleva el negocio en citas y reuniones, y un mensaje que es solo un enlace recibe respuesta en los dos (`N8N_WORKFLOW.md` §3).
- **Negocios por versión y motor:** manual, §12. PRODESEG (real) tiene 0 productos cargados.
- **Tiempo de respuesta:** con 20 s de espera, mediana de 35 s en PRODESEG (2026-11-06). n8n comparte servidor con los Chatwoot de prueba: `docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md` §14.

Las secciones numeradas de abajo son la bitácora por fecha. Ante una diferencia, mandan este bloque y el manual.

## Estado reciente — 23 de octubre de 2026

- **Entrega durable Chatwoot → n8n:** Citas y Reuniones ya no dependen del webhook directo `fire-and-forget`. El webhook firmado de sincronización persiste cada mensaje entrante en `bot_event_deliveries`, intenta entregarlo de inmediato y un cron lo reintenta cada minuto con deduplicación, lease y backoff. Los cuatro negocios actualmente configurados para bot quedaron en `bot_delivery_mode='durable'`.
- **Defensa contra duplicados heredados:** ambos workflows activos incluyen `DURABLE_DELIVERY_SOURCE`; un negocio durable solo procesa eventos internos con `x-simplia-delivery-id`. Esto neutraliza webhooks directos antiguos aunque una instancia de Chatwoot estuviera fuera de línea durante la migración. Las activaciones y reconexiones futuras crean únicamente el recorrido durable. Manual y diagnóstico: [`docs/operacion/ENTREGA_DURABLE_CHATWOOT_N8N.md`](docs/operacion/ENTREGA_DURABLE_CHATWOOT_N8N.md).
- **Continuidad comercial obligatoria:** ningún turno conversacional no terminal puede cerrar sin siguiente paso, no solo las consultas informativas. El sistema prioriza la pregunta/dato exacto pendiente, respeta una continuación interactiva existente y usa el CTA de cita/reunión únicamente como red de seguridad; al llegar a agenda invita a revisar horarios. Aplica con o sin árbol publicado. Derivaciones humanas, descalificaciones, confirmaciones, cancelaciones y rechazos explícitos quedan excluidos para no insistir ni competir con otro flujo. Contrato: [`N8N_WORKFLOW.md`](N8N_WORKFLOW.md) §65.

## Estado reciente — 21 de octubre de 2026

- **El producto vive por completo en `simplialeads.com`** (dominio raíz): la app, y desde el 20-oct
  también **todo el correo saliente**, con remitente por rol (`cuentas@`, `facturacion@`, `soporte@`,
  `reportes@`, `partners@`, `marketing@`). Remitente, enlaces e imágenes quedan en un único dominio,
  que era la última señal de desalineación que mantenía los correos cayendo en spam.
- **El dominio anterior `leads.simpliaconsulting.com` no se apagó: redirige (301)** al nuevo,
  conservando ruta y query, mediante un Worker separado (`infra/legacy-redirect/`). Hay correos ya
  enviados cuyos enlaces apuntan ahí; apagarlo rompería accesos reales de clientes.
- **Los correos de Auth ya no los arma GoTrue**, sino la Edge Function `auth-email-hook`: heredan el
  renderizador y el transporte del resto del producto, así que por fin llevan **parte de texto
  plano** — señal de spam que no se podía arreglar desde las plantillas. Si el hook falla, el
  registro falla: es deliberado, y se apaga con `hook_send_email_enabled = false`.
- **Verificado end-to-end con un registro real** (`docs/operacion/MIGRACION_DOMINIO_SIMPLIALEADS.md`
  §6.5): registro aceptado con Turnstile exigido, correo en **bandeja principal**, confirmación,
  negocio creado y wizard operativo. Salud del momento: 0 cron sin latido, 0 errores de n8n en 24 h,
  base al **20,6 %** de su límite.
- **Permisos explícitos para PostgREST** (cambio de Supabase del 30-oct): desde esa fecha una tabla
  nueva en `public` no hereda permisos, y **una política RLS sin su `grant` es letra muerta**.
  Auditada la base entera, solo faltaba en `cron_job_heartbeats`; corregido y reauditado a cero.
- **Decisiones explícitas de NO hacer**: DMARC se queda en `p=none` (recoge información, no rechaza
  nada) y la protección de contraseñas filtradas sigue apagada porque **exige plan Pro** — `/admin`
  ya tiene MFA obligatorio, que cubre mejor ese mismo ataque.

## Estado reciente — 15 de octubre de 2026

- **Configuración inicial vigente** (§46): 3 partes (Tu negocio · Tu embudo de ventas · Conecta y activa), pasos restaurables por URL, borradores locales no secretos, previews guiados y conexiones en seis pantallas. El cliente nunca ve la revisión técnica; `platform_admin` la conserva como último paso del embudo incluso en view-as. Especificación canónica: [`docs/onboarding-cliente/ONBOARDING_PRODUCTO_Y_OPERACION.md`](docs/onboarding-cliente/ONBOARDING_PRODUCTO_Y_OPERACION.md).
- **Calificación comercial:** el motor con versiones publicadas, recorrido por ramas y datos del lead está activo en **Prodeseg Test (v5)**. El mapa del editor permite zoom, desplazamiento y mover cajas solo para inspección. Una derivación pausa la agenda, guarda el aviso de correo con reintentos y marca `tiene_dudas` sin exigir un equipo Chatwoot. Los archivos de leads siguen deshabilitados. Desde el 13-14 oct: bienvenida y recordatorio de datos deterministas, regla de identidad (nunca «asistente virtual»/bot) para todos los negocios, opciones con errores de escritura/números/sinónimos, derivación que no bloquea el chat, etiquetas por el estado del motor y bot en **gpt-4.1-mini**; Prodeseg Test en **v5**. Desde el 14 oct aplica a **todos los negocios**: motor en `enforce` por defecto (sin versión publicada → asistente normal), bienvenida con la plantilla de cada negocio, `cita_agendada` solo al reservar, calendario calculado en código, pregunta pendiente una sola vez, seguimiento tras agendar con el asistente normal, cancelación de reuniones reparada (nunca borraba) y emojis del negocio según el estilo. También: bienvenida solo ante una apertura sin tema (una pregunta concreta se responde directo y «quiero agendar» entra al flujo), horarios libres calculados en código, catálogo con lista completa (nombre + precio) y ficha por producto, y fichas indexadas en el RAG. Referencia vigente: [`docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md`](docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md). Detalle: [`docs/qualification/CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md`](docs/qualification/CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md).
- **Otros negocios y cobro SQL nuevo:** PRODESEG real y Coriesgos aún requieren revisión comercial de las salidas antes de activar el motor/corte de facturación; no se ha recalculado consumo anterior. La función **Cobros en el chat** permanece en «Próximamente», mientras el checkout y la facturación del SaaS siguen operativos.
- **Meta CAPI:** el campo «Sitio web del negocio» acepta un dominio sin protocolo y lo guarda como URL HTTPS absoluta. La misma regla rige el onboarding pendiente y la activación; los valores inválidos se rechazan antes de crear recursos externos. Esto soluciona el rechazo de `www.simpliaconsulting.com` por `new URL()` sin `https://`. La prueba posterior mostró `OAuthException 190 / Bad signature`: Meta rechazó el token que recibió, no el código de prueba. Se corrigió la prioridad entre la columna de configuración y una posible copia anterior en Vault, se da un error accionable sin JSON crudo y se usa un nombre de evento admitido por el conjunto de mensajería para la prueba. La UI explica el ID WABA, el estado del vínculo y que el ID de página no interviene en el flujo actual. El guardado no certifica el token; solo una prueba aceptada por Meta lo confirma. Contrato y guía: [`docs/integraciones/META_ADS_Y_CAPI.md`](docs/integraciones/META_ADS_Y_CAPI.md).
- **Corrección posterior de Meta CAPI:** Postman recibió `200` y `events_received: 1` con el mismo token y el ID web. La comparación reveló que el handler del SaaS reemplazaba el ID del conjunto web por una cadena vacía cuando no había conjunto de mensajería, enviando a `/v20.0//events`. Ahora usa el ID web por defecto y solo lo sustituye con un ID de mensajería real. También se corrigió el diagnóstico que llamaba «problema de permisos» a un error Graph 100. El negocio confirmó que «Enviar prueba» funciona para el conjunto principal. Después de vincular WABA, ese botón enviaba un evento sintético al conjunto de mensajería sin `ctwa_clid`; Meta lo rechazó (100/2804069, después 2804071). Se corrigió para que una prueba ficticia siga yendo al conjunto principal y solo una conversación con clic real use el conjunto WABA. Una prueba diagnóstica con un clic real avanzó hasta otra negativa de Meta: 2804110, restricción regional del usuario o activo; no hay aún aceptación comprobada del recorrido WABA. El 12-oct-2026, Meta confirmó `events_received: 1` para una prueba `Schedule` del conjunto principal con `action_source: website`; la captura de Events Manager estaba en Mensajería → WhatsApp y tenía Eventos estándar desactivado. La interfaz indica el canal/filtro correcto, muestra el conteo confirmado por Meta y crea un ID nuevo por ensayo. Detalle en [`docs/integraciones/META_ADS_Y_CAPI.md`](docs/integraciones/META_ADS_Y_CAPI.md).
- **Meta CAPI en reservas reales (12-oct-2026):** `CAPI meta` de Citas y Reuniones pasa por el gate `enabled`/dataset del negocio y llama a `meta-capi-bot` con el secreto interno de n8n. El servidor resuelve el token y el origen del clic por organización; el constructor compartido decide conjunto web o WABA, registra la respuesta y usa un ID estable. El token de Meta ya no se lee en el workflow. El barrido reconoce un envío previo del bot para no duplicarlo. Ver [`docs/integraciones/META_ADS_Y_CAPI.md`](docs/integraciones/META_ADS_Y_CAPI.md) y [`N8N_WORKFLOW.md`](N8N_WORKFLOW.md) §5/§20.
- **Reconexión Chatwoot Prodeseg Test (12-oct-2026):** un webhook de la cuenta self hosted `1` llegó con el token de ruta de Prodeseg Test mientras la conexión guardada seguía en Chatwoot Cloud `165009`; n8n detuvo el evento antes del interruptor del asistente para evitar una mezcla de negocios. La validación de la reconexión ahora comprueba la capacidad efectiva de administrar webhooks y retira los de la instancia anterior cuando la nueva queda verificada. La reconexión de la cuenta self hosted requiere un token con ese permiso. Ver [`docs/operacion/INCIDENTE_RECONEXION_CHATWOOT_PRODESEG_TEST_2026-10-12.md`](docs/operacion/INCIDENTE_RECONEXION_CHATWOOT_PRODESEG_TEST_2026-10-12.md).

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
| `billing` | Perfil fiscal, períodos recurrentes, estado de cobranza, comprobantes web y acceso durante suspensión |
| `admin` | Portal interno de Simplia (`/admin`, solo `platform_admin`): tabs superiores Empresas, Finanzas, Soporte y Operación. Empresas agrupa Suscripciones/Activaciones/Facturas; Finanzas agrupa Planes/Métricas — más "Entrar como administrador" de cualquier negocio (ver secciones 13.5, 14 y 32) |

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
| `send-scheduled-reports` | Revisa qué reportes programados están vencidos y los envía por correo (Amazon SES desde el 2026-10-07, migrado desde Resend — ver `docs/email/MIGRACION_RESEND_A_SES.md`) | `pg_cron` job `send-scheduled-reports`, `*/5 * * * *` (cada 5 min) |
| `send-billing-reminders` | Encola la política de cobranza v1/v2, reclama el outbox con `SKIP LOCKED`, envía COB-01…08 por Amazon SES (migrado desde Resend el 2026-10-07) e impide duplicados | `pg_cron` diario + invocación operativa controlada |
| `billing-email-webhook` | Verifica firmas SNS/Amazon SES (Svix/Resend hasta el 2026-10-07), registra entregabilidad y procesa comprobantes recibidos por respuesta de correo | Resend, público sin JWT pero con firma obligatoria |
| `meta-capi` / `meta-campaign-insights` | Integración con Meta Ads (Conversions API, insights de campañas) | Frontend |
| `onboarding-bre-api` | Toda la lógica del onboarding BRE: gestión de proyecto, fuentes, scraping (coordinación con el worker Python), contexto, generación de bot | Frontend + worker Python (`x-bre-worker-secret`) |
| `organization-integrations-api` | Guarda/valida credenciales de Chatwoot (solo `admin_*`, ver sección 13.3) y OpenAI/Meta por organización; al guardar Chatwoot crea automáticamente **dos** webhooks vía su API: el de sincronización ("SimpliaLeads Sync", hacia `chatwoot-label-webhook`) y, si ya hay un objetivo operativo guardado, el del bot de n8n (ver sección 6.1). También hospeda casi todas las acciones `admin_*` del portal `/admin` — suscripciones, activación de Chatwoot, períodos de facturación, planes, descuentos (ver sección 13.5). Honra `x-admin-view-organization` (ver sección 14) para que `/admin` → "Ver dashboard" opere sobre el negocio correcto | Frontend (`ConnectStep`, `/admin`, panel de reportes) |
| `payments-onboarding-api` | El "payment gate" previo al registro: checkout público sin login (elegir plan, aceptar T&C, pagar por **transferencia** con comprobante o por **PayPhone** con tarjeta —Botón por redirección + Confirm, webhook `NotificacionPago` aprobado—, consultar estado), más las acciones `admin_*` de revisión de pago (aprobar/rechazar/pedir información) que usa `/admin` → Activaciones/Facturas. Ver sección 13.7 | Frontend público (`/checkout*`, `/register/:token`) + `/admin` |
| `invite-organization-member` | Invita usuarios al equipo de una organización (`supabase.auth.admin.inviteUserByEmail`), lista miembros/invitaciones pendientes. Honra `x-admin-view-organization` | Frontend (`/ajustes/equipo`; `/team` redirige por compatibilidad) |
| `archive-onboarding-live-data` | Copia lo nuevo de `public.n8n_*`/`scheduled_appointments` (la data "en vivo" que usa el bot de n8n) hacia `cw.*` (archivo histórico), por negocio, en su propio fin de día local | `pg_cron`, cada hora en el minuto 59 (ver sección 11) |

> Van 18 Edge Functions en total (más `_shared/`, que no es una función desplegable). `chatwoot-proxy` y `generate-ai-report` también honran `x-admin-view-organization` — ver sección 14.

### 3.4 Identidad de marca (Brand UI V2)

Desde 2026-08-06 toda la interfaz web y el sistema de comunicaciones comparten Brand V2: fondo `#F5F5F8`, superficies blancas, navy `#071D4F`/`#000B3A`, violeta `#773AFB`/`#8F64F4`, borde `#DFDDED` y texto secundario `#5F6F8C`. Las fuentes web son locales: Montserrat para títulos, Inter para contenido y Barlow Condensed exclusivamente para el wordmark. `src/shared/ui/brand` contiene la marca de interfaz; `supabase/functions/_shared/ses-email.ts` (migrado desde `resend.ts` el 2026-10-07, ver `docs/email/MIGRACION_RESEND_A_SES.md`) contiene el contrato de correo HTML/texto y `public/brand/simplia-email-wordmark.png` su activo público, generado desde el logo oficial de Simplia conservado en `assets/brand/`. La guía de UI está en `docs/brand/BRAND_UI_V2.md`; el catálogo exhaustivo de 68 variantes, 11 familias, disparadores, contenido, fuentes y evidencias está en `docs/email/Manual_Integral_Correos_SimpliaLeads_Brand_V2.md` y `.docx`. Login conserva contratación (**Crear cuenta** → `/checkout`) y prueba (**Crear tu prueba gratuita** → `/register`); solo Registro explica la duración. GoTrue se versiona en `supabase/templates/email/` y se aplica por Management API; los workflows n8n se actualizan mediante un script que preserva topología y credenciales. El Worker, las Edge Functions, las 13 plantillas GoTrue y los workflows n8n Brand V2 están desplegados y verificados; sus revisiones y hashes de rollback están en `docs/email/deployment-2026-08-06.json`. Las evidencias mantienen datos sintéticos y referencias de entrega (Amazon SES desde el 2026-10-07) sin almacenar destinatarios ni identificadores crudos.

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

### 6.4 Paso final "Conecta y activa": flujo trial/pagado y Chatwoot interno

El negocio no ve Chatwoot. En trial `ConnectStep` presenta correo, Telegram opcional, sitio web opcional, correos de notificación y activación. Meta Ads/CAPI y OpenAI se ocultan. Telegram incluye la guía audiovisual aprobada y sitio web un manual compartido con Integraciones. En un alta pagada se añade la clave propia de OpenAI. El botón "Ir al dashboard" aparece solo después de que Simplia active Chatwoot.

| Integración | Obligatoria | Qué pide | Dónde se guarda |
|---|---|---|---|
| Correo y, si aplica, calendario | **Sí** | OAuth propio del negocio con Google o Microsoft. Citas: solo correo. Reuniones: correo + Google Calendar/Meet o Microsoft Calendar/Teams | Vault (refresh token del proveedor) |
| API key de OpenAI del bot | Trial: Simplia; pago: cliente | Simplia carga una key temporal durante demo; al convertir, el cliente debe reemplazarla | Vault (`openai_api_key_bot`) + `organization_openai_bot_key_state` |
| Correos de notificación | **Sí** | Dudas / errores / cancelaciones (pueden ser el mismo) | `public.organization_notification_settings` |
| Telegram | No | Nombre + token BotFather; se provisiona al activar Chatwoot | Config pendiente + token en Vault |
| Sitio web | No | URL y nombre del widget; se provisiona al activar Chatwoot; después permite volver a copiar el snippet desde Integraciones | `public.organization_onboarding_channels` + `website_token` público de Chatwoot |

Desde 2026-10-22 Meta Ads/CAPI tampoco aparecen en el onboarding: se configuran después —o nunca— desde `/integraciones`. Telegram y sitio web son las opciones visibles. El trial permite un canal de cada tipo.

Al completar correo y notificaciones (más OpenAI en altas pagadas), el frontend llama a `request_activation`. En una demo, `/admin` exige Chatwoot + key temporal del bot + key de la app. Si luego se crea una suscripción activa, `customer_openai_bot_key_required()` fuerza `activate.openai` como compuerta de pantalla completa; la resolución de proyecto conserva el query para no entrar en un bucle de redirección. Al guardar la key propia cambia la procedencia a `customer`, se refresca el gate y se desbloquea la app. Una demo vencida sin pago sigue el ciclo de expiración y no activa esta compuerta.

**Chatwoot lo conecta Simplia desde `/admin`** (sección 13.5): al guardar token + account ID ahí, `admin_save_chatwoot_credentials` (a) valida y guarda el secreto + crea los 2 webhooks (igual que antes, sección 6.3), (b) **copia el staging de Meta a las tablas reales** `cw.meta_ads_configs`/`cw.meta_capi_configs` usando el `account_id` que recién se acaba de fijar, (c) marca `bre.technical_review_queue` como `approved`, y (d) envía el correo de activación al negocio. El gate del dashboard (`onboardingCompleted` = existe el secret `chatwoot_api_token`) se resuelve solo, sin re-login (`refreshOnboardingStatus` en un `useEffect` que observa `chatwootConfigured`).

`platform_admin` sin view-as ve una variante operativa con enlace a `/admin`. Al entrar a un negocio mediante view-as, ve el estado real de las conexiones de esa organización. En ambos casos conserva `Revisión técnica` como último paso de Tu embudo de ventas; esa etapa nunca se expone al cliente.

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
| 7 | Paso "Conecta tu dashboard" rehecho: Chatwoot single-entry + confirmación (sección 6.4), webhook del bot de n8n 100% automático por objetivo operativo (sección 6.3), OpenAI/Meta Ads/Meta CAPI pasan de opcionales a obligatorios antes de entrar al dashboard (**revertido en parte el 2026-08-13**: Meta Ads y Meta CAPI vuelven a ser opcionales, SL-PMO-014, sección 6.4) | ✅ |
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
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `EMAIL_FROM_*` | Global | Supabase secrets (`RESEND_API_KEY`/`RESEND_FROM_EMAIL` retirados el 2026-10-07, ver `docs/email/MIGRACION_RESEND_A_SES.md`) |
| `OPENAI_REPORT_MODEL`, `OPENAI_REPORT_REASONING_EFFORT` | Global (Simplia decide el modelo) | Supabase secrets |
| `OPENAI_API_KEY` (onboarding BRE / AI Brain) | **Global** — Simplia paga por todos los negocios | Supabase secrets |
| `BRE_WORKER_SECRET`, `BRE_NORMALIZATION_MODEL`, `BRE_BRAIN_MODEL`, `BRE_VALIDATION_MODEL`, `BRE_GEO_ENRICHER_MODEL` | Global | Supabase secrets; el modelo normalizador real también se configura en Cloud Run |
| `CHATWOOT_BASE_URL` / `VITE_CHATWOOT_BASE_URL` | Global (siempre `https://app.chatwoot.com`) | Supabase secrets + build del frontend |
| `chatwoot_api_token`, `chatwoot_webhook_secret` | **Por negocio** | Vault (`organization_integration_secrets`) |
| `openai_api_key_app` | **Por negocio**, creada y pagada por Simplia | Vault — reportes y Geo Enricher de la app; `OPENAI_API_KEY` global como respaldo |
| `openai_api_key_bot` | **Por negocio**: temporal de Simplia durante demo; propia del cliente después de contratar | Vault — bot n8n, clasificador, embedding de consulta y transcripción de voz |
| `openai_api_key` | Legacy, sin uso | Vault; no debe volver a conectarse al runtime |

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
| Growth ⭐ | $499 | 150 | $4.00 | 1,200 | $0.04 |
| Scale | $999 | 350 | $3.50 | 3,000 | $0.035 |

Onboarding fee (pago único, aparte): 1 pago de $800+IVA / 2 pagos de $450+IVA / 12 cuotas de $70+IVA. Sembrado en `public.subscription_plans`/`public.billing_settings` (migraciones `20260706122000`, `20260707120000`).

**Decisión explícita**: la facturación es **por organización (negocio), nunca por proyecto BRE**. Una organización = una cuenta de Chatwoot, un dashboard, una suscripción. Un negocio que quiera un segundo bot/dashboard facturado aparte simplemente registra otra organización — no se cobra "por proyecto" porque todos los proyectos de una organización comparten el mismo contador de uso.

### 13.2 Cómo se mide el uso (y por qué es distinto del KPI del dashboard)

- **SQLs calificados**: `public.billing_qualified_leads` — una fila por conversación, la **primera vez** que gana cualquiera de los sqlTags de su organización (`public.run_qualified_leads_metering()`, cron cada 15 min). Es **monotónico a propósito**: si ese lead luego agenda cita o compra, sigue contando como facturable — deliberadamente distinto del KPI "Leads calificados" del dashboard ejecutivo, que muestra el estado **actual** (un lead que avanzó a cita ya no cuenta ahí). Facturar por estado actual penalizaría a los negocios cuyos mejores leads convierten más rápido.
- **WhatsApp**: `public.count_whatsapp_messages(organization_id, from, to)` — mensajes salientes no privados en conversaciones de canal WhatsApp, contados en vivo desde `cw.messages` (no hay tabla de staging, se recalcula on-demand).
- **Cierre de período**: `public.close_due_billing_periods()` (cron diario 05:10 UTC) — para cada suscripción con `next_renewal_at` vencido: cuenta SQLs+WhatsApp del período, calcula excedentes, escribe un snapshot inmutable en `public.organization_billing_periods` (incluye una copia congelada del plan — `plan_snapshot` — así un cambio de precio futuro no reescribe la historia), y avanza la fecha de renovación +1 mes. Espejo exacto de `src/domain/billing/pricing.ts::computePeriodCharges` (mismo cálculo en TS, testeado, y en SQL).
- **Período de facturación**: aniversario de suscripción (parametrizable vía `billing_settings.billing_period`, hoy solo implementado el modo `subscription_anniversary`).

### 13.3 Identificación fiscal (tax id) por país

**Desde 2026-08-06 (SL-PMO-012)** el campo dejó de ser exclusivo de Ecuador: `organization_billing_profiles.tax_id` + `tax_id_country` (antes solo `ruc`) alimentan un único campo "Número de identificación de tu negocio" en el frontend, validado por `public.is_valid_tax_id(tax_id, tax_id_country)`. Ecuador **conserva exactamente el mismo validador de siempre**, sin tocar, implementado **dos veces intencionalmente** y mantenido en sync:
- `src/domain/billing/ruc.ts` (TypeScript, la rama `EC` de `taxId.ts` delega aquí).
- `public.is_valid_ec_ruc(text)` (plpgsql, la rama `EC` de `is_valid_tax_id` delega aquí).

Verificado con 20 fixtures (generados con los propios coeficientes de verificación) contra ambas implementaciones: 100% de coincidencia — `tests/domain/rucValidation.test.mjs`, sin cambios en este trabajo.

Cualquier otro país usa una validación genérica de forma (5-20 caracteres alfanuméricos con guiones,
`src/domain/billing/taxId.ts` ↔ `supabase/functions/_shared/tax-id.ts`, paridad en
`tests/features/taxIdParity.test.mjs`) — no se implementó el dígito verificador real de cada país porque
hoy no hay clientes fuera de Ecuador que lo justifiquen. El free trial (`/register`) **ya no pide ningún
identificador fiscal**; el antifraude pasa a basarse en el correo — ver `docs/business/SL-PMO-012_Antiabuso_Prueba_Gratuita_Sin_Identificacion_Fiscal_v1.0.md`. Detalle completo del renombrado `ruc`→`tax_id` (migración expand/contract) y del nuevo módulo de facturas al cliente: `docs/billing/FACTURACION_AL_CLIENTE.md`.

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
    - **"Revisión de pago"** (`PaymentsReviewTab.tsx`, antes la pestaña suelta "Pagos") — cola de comprobantes del **pago inicial** que un negocio sube en el checkout público (`/checkout`, sección 13.7), con filtro de estado (ya no oculta los aprobados, como sí hacía antes) y columna "Método de pago" (hoy siempre transferencia bancaria). Aprobar/rechazar/pedir información vía `PaymentReviewDialog.tsx` (compartido con Facturas, ver abajo) — un pago ya aprobado no se puede volver a aprobar (guard agregado tras un hallazgo de la revisión final de esta reorganización, ver más abajo). Desde 2026-10-23, un intento `requires_information`/`rejected` con comprobante existente puede volver atómicamente a `pending_review` mediante **"Reabrir revisión"**; esta acción no aprueba dinero y la aprobación final conserva maker/checker.
    - **"Conexión Chatwoot"** (`PendingActivationsTab.tsx`, la vieja "Activaciones pendientes", sin cambios funcionales) — negocios cuyo proyecto BRE está `ready_for_technical_review` y cuyas integraciones **obligatorias** (Google + OpenAI del bot + correos) ya están completas. Desde SL-PMO-014, Meta ya no cuenta para ese badge: se muestra aparte, informativo ("Meta: Ads + CAPI / solo Ads / sin configurar"), y nunca retiene una activación. Formulario de activación: **API access token + Account ID de Chatwoot**. Al guardar: valida contra la API de Chatwoot, crea los 2 webhooks, copia el staging de Meta a las tablas reales, marca la cola de revisión técnica como `approved`, envía el correo de activación.
- **Facturas** (`InvoicesTab.tsx`) — historial unificado del pago inicial y los snapshots de `organization_billing_periods`, una sola fila por período recurrente. Desde SL-PMO-007 el período puede pagarse por transferencia con comprobante desde `/facturacion` o por respuesta al correo firmado; ambos canales reutilizan `payment_intents`, `payment_proofs` y `PaymentReviewDialog`. La pantalla muestra entregabilidad, holds e intentos, permite pausa/reanudación con comentario y expone la cola interna D+15/D+30 con asignación, notas y resolución. `admin_list_payments` devuelve origen tipado `initial|recurring`, por lo que Activaciones conserva solo pagos iniciales y Facturas ya no duplica ni etiqueta un comprobante recurrente como “Pago inicial”. El débito recurrente PayPhone sigue apagado por compuertas de seguridad; “Marcar pago”/`waived` queda como conciliación manual complementaria.
- **Planes** (`PlansTab.tsx`, módulo nuevo) — 2 sub-pestañas: "Planes" (CRUD completo de `subscription_plans`, incluyendo planes inactivos que el catálogo público oculta — antes solo se podía reasignar un negocio a un plan ya existente, nunca editar precios/cupos ni crear un plan nuevo desde la UI) y "Descuentos" (CRUD de `billing_discounts` — la tabla existía desde el checkout público, sección 13.7, pero sin ninguna pantalla; los códigos se creaban a mano por SQL).

`admin_delete_organization` (acción de `organization-integrations-api`) llama a `public.purge_organization_data(organization_id)`: borra `cw.*` por cuenta de Chatwoot, `bre.*` por organización (cascada desde `bre.projects`), secretos del vault, usuarios de `auth.users` exclusivos de esa organización (nunca borra `platform_admin` ni usuarios con membresía en otra organización), y la fila de `organizations` — exige escribir el nombre exacto del negocio como confirmación en el modal. Los objetos de storage (`bre-raw`) se borran aparte vía la Storage API (SQL no puede borrar `storage.objects` directamente — hay un trigger `storage.protect_delete`).

**Bug real encontrado en la revisión final de esta reorganización**: los 3 módulos que tocan pagos iniciales (Activaciones → Revisión de pago, y el nuevo Facturas) reutilizan el mismo `PaymentReviewDialog.tsx`, y la acción que antes listaba pagos (`admin_list_pending_payments`) pasó a devolver **todos** los estados por defecto (antes excluía `approved` — por eso un pago ya aprobado nunca aparecía y el problema era invisible). La combinación dejó reaprobar un pago ya `approved` a un clic de distancia en dos pestañas distintas, lo que duplicaba el `tax_documents` (registro SRI) y reenviaba el correo de acceso/registro a un cliente que ya se había registrado. Corregido con un guard doble: `reviewPayment` en `payments-onboarding-api` rechaza server-side cualquier revisión sobre un pago ya `approved`, y `PaymentReviewDialog` deshabilita los 3 botones de acción en ese estado. `rejected`/`requires_information` siguen siendo revisables — el reintento del cliente abre un `payment_intents` nuevo (`createManualBankPayment`), así que nunca reutiliza uno ya aprobado.

**Correos transaccionales y recuperación de una revisión (2026-10-23):** `sendAuditedBillingEmail` ya no confunde los correos producidos por una acción explícita (comprobante recibido, pedir información, rechazo o aprobación) con la cadencia automática de cobranza. `transactional_notifications_enabled=true` permite esos mensajes de forma independiente. La cadencia automática quedó activada más tarde el mismo día mediante `20261023180000`: recordatorios y alertas de consumo por SES, mora D+1 y suspensión D+8 (`notifications_enabled=true`, `suspension_v2_enabled=true`, `dry_run=false`). Una entrega legacy `suppressed` puede reanudarse con **"Reenviar correo"**, manteniendo idempotentes los estados `processing`/`sent`/`delivered`. Si "Pedir info" fue accidental, **"Reabrir revisión"** llama a `admin_reopen_payment_review_state`: restaura intent/comprobante, libera solo la pausa correctiva y vuelve a crear la pausa `proof_pending`; no emite correo ni salta la aprobación maker/checker.

### 13.6 Wipe y bootstrap del primer platform_admin

Antes de habilitar cobros reales se limpiaron los 2 negocios de prueba (`Prueba`, `Testing`) y sus usuarios, y se creó `soporte@simpliaconsulting.com` → luego renombrado a `admin@simpliaconsulting.com` como el primer `platform_admin` real, vía `scripts/bootstrap-platform-admin.mjs` (usa la Admin API con `app_metadata.platform_admin=true`, la única forma de alcanzar esa rama de `handle_new_user` — no es posible desde `signUp` del cliente). Verificado con conteos en 0 antes y después de cada paso.

### 13.7 Payment gate previo al registro (checkout público, `/checkout`)

Implementado julio 2026, sobre `payments-onboarding-api` (Edge Function nueva, sección 3.3). Antes de esto, `/register` era autoservicio libre; ahora **nadie puede crear una cuenta sin que Simplia apruebe primero un pago inicial**, ni siquiera para probar. El flujo completo está en la sección 5; aquí el detalle de dónde vive cada pieza.

**Estados del `checkout_intents`** (una fila por intento de contratación, creada sin login): `checkout_created → terms_accepted → awaiting_payment → proof_uploaded → pending_review → approved | rejected | requires_information → converted | canceled | expired`. Guarda snapshots inmutables del plan/precio/descuento elegidos en el momento del checkout (no se recalculan si el plan cambia después), los datos de facturación del negocio (RUC ya validado), y expira a los 30 días si nadie completa el pago (`expires_at`).

**Tablas nuevas** (migración `20260710120000_payments_onboarding_gate.sql`, más `20260713143000`/`20260713170000` de ajustes):
- `payment_intents` — un intento de pago por checkout (puede reintentarse); `provider` admite `manual_bank`/`payphone`/`kushki`/`stripe`/`ppm`. **`manual_bank` (transferencia) y `payphone` (tarjeta online) están activos**; Kushki/Stripe/PPM siguen sin integrar. **PayPhone — pago inicial:** hoy funciona por la **Cajita client-side** (puente ante el geo-bloqueo del Confirm server-side); el detalle completo del estado, la bandera y el checklist de producción están en la **sección 13.8**. **PayPhone — cobro recurrente tokenizado: NO construido** (requiere autorización de tokenización de PayPhone, distinta de la Notificación Externa, y el flujo de redirección no devuelve `cardToken`); ver `SL-PMO-002 §30.3`.
- `payment_proofs` — comprobantes iniciales o recurrentes recibidos por portal/inbound (máx. 5 por intento, 10 MB cada uno y 20 MB totales, PNG/JPG/PDF con validación de firma binaria), en el bucket privado `payment-proofs`; el admin los ve vía URLs firmadas de 10 minutos, nunca URLs públicas.
- `payment_reviews` — auditoría de cada decisión de Simplia (aprobar/rechazar/pedir información), con comentario visible al cliente + comentario interno.
- `tax_documents` — la factura del pago. Se crea `status='pending_issue'` al aprobar un pago inicial o un comprobante recurrente, con índice único por intento/período para impedir duplicados. El admin registra la emisión SRI manual desde `PaymentReviewDialog`; no existe todavía emisión automática contra el SRI.
- `terms_documents`/`terms_acceptances` — T&C versionados (código + versión, contenido en markdown simple) con auditoría de quién aceptó qué versión, IP y user-agent. Desde 2026-08-20 el documento vigente de contratación es **SL-LEGAL-001 v1.0** (49 secciones), generado desde `docs/legal/` con `scripts/legal/build-terms-migration.mjs`; la evidencia guarda además `document_version` y el texto exacto de la casilla (§49). Ver `docs/legal/README.md`.
- `checkout_access_tokens` — magic links de un solo uso, con propósito (`status`/`registration`) y vencimiento de 14 días, para que el prospecto recupere su estado o su enlace de registro sin necesitar cuenta.
- `payment_bank_accounts` — catálogo de cuentas bancarias (multi-país/banco) que se muestran en el checkout para transferir.
- `billing_discounts` — códigos promocionales (ver sección 13.5, módulo Planes) que el prospecto puede escribir directamente en `/checkout` o recibir vía `?discount=CODIGO`. Además de los descuentos simples heredados, desde `20261025120000_lifetime_launch_promotion.sql` soporta promociones compuestas: precio final del onboarding antes de IVA (`onboarding_price_usd`) + porcentaje permanente sobre la base del plan (`recurring_plan_discount_percent`). El checkout congela ambos beneficios en `organization_subscriptions.discount_snapshot`; `close_due_billing_periods()` lee ese snapshot en cada renovación, incluso si el código después se desactiva para nuevos clientes o el negocio cambia de plan. El porcentaje no reduce excedentes de SQL/WhatsApp. El código vigente para fundadores es `FUNDADOR15`: onboarding de un pago a USD 300 + IVA y 15% permanente sobre Starter/Growth/Scale. `LANZAMIENTO` fue retirado por `20261026123000_rename_launch_discount_founder15.sql` y ya no debe aceptarse en nuevos checkouts.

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

## 14. `/admin` → "Ver dashboard": acceso real de platform_admin a cualquier negocio

Antes de esto, `platform_admin` no tenía forma de ver el dashboard operativo de un negocio (sin organización propia, `ProtectedRoute` lo redirige de `/` a `/admin`). Reemplaza por completo a la cuenta de soporte sintética por proyecto (sección 6.2).

### 14.1 El problema de fondo

Casi ninguna consulta del dashboard (`SupabaseDashboardReadClient`, `DashboardDataContext`, `HistoricalTrendLayer`, etc.) filtra por `chatwoot_account_id` explícitamente en el código — todas dependen 100% de RLS para restringirse "al negocio del usuario actual". Para `platform_admin`, el helper `public.is_member_of_chatwoot_account()` siempre devolvía `true` (bypass total) — si el frontend simplemente montara esas pantallas, se verían **todos los negocios mezclados**, no uno solo.

### 14.2 La solución: un único punto de control, verificado en producción

En vez de tocar cada archivo de consulta (decenas), se modificó **una sola función**: `public.is_member_of_chatwoot_account()` — el helper que ya usan **todas** las políticas RLS de `cw.*` (migración `20260707150000_admin_view_as_scoping.sql`). Cuando el frontend manda el header `x-admin-view-account` (solo lo hace la vista "Ver dashboard"), la función restringe a `platform_admin` a exactamente ese `account_id` — igual que si fuera un miembro real de ese negocio. Sin el header, el comportamiento no cambia (compatibilidad total con el estado anterior).

**Verificado antes de dar por cerrado** (no solo revisando el SQL): se inyectaron 2 conversaciones falsas en la cuenta de un negocio real y 1 en una cuenta distinta, y se confirmó vía 3 llamadas HTTP reales que: sin header se ven las 3 (comportamiento sin cambios), con el header del negocio A se ven solo esas 2, con el header del negocio B se ve solo esa 1. Datos de prueba borrados después.

### 14.3 Piezas del lado del frontend

- `src/lib/adminViewContext.ts` — estado en memoria (`{ organizationId, chatwootAccountId }`, nunca persistido; se limpia solo al recargar la pestaña, y explícitamente al salir de la vista o cambiar de usuario en `AuthContext`).
- `src/lib/supabase.ts` — el cliente Supabase singleton usa un `fetch` personalizado que agrega los headers `x-admin-view-account`/`x-admin-view-organization` **solo** a `/rest/v1/*` y a las 4 Edge Functions parcheadas para leerlos (`chatwoot-proxy`, `organization-integrations-api`, `generate-ai-report`, `invite-organization-member`) — el resto de funciones no reciben el header y siguen exactamente igual que antes.
- `src/features/admin/ui/AdminOrgDashboardView.tsx` — ruta `/admin/organizations/:organizationId/dashboard`: resuelve el `chatwoot_account_id` del negocio, activa el contexto, monta `DashboardDataProvider` + `DashboardLayout` reales (no una vista resumida) bajo una banda "Viendo el dashboard de X como administrador" con botón "Volver al portal".

### 14.4 Edge Functions que también necesitaron el ajuste

`chatwoot-proxy` (conversaciones "en vivo" de Chatwoot), `organization-integrations-api` (estado de integraciones, guardar la key de OpenAI del negocio viendo), `generate-ai-report` (reportes IA), `invite-organization-member` (pestaña Equipo) resuelven normalmente "la organización del propio perfil del usuario" — para `platform_admin` eso es `null`. Las 4 se parchearon para: si el rol es `platform_admin` y llega `x-admin-view-organization`, usar esa organización en vez de la propia (nula). `meta-campaign-insights`/`meta-capi` no necesitaron cambios — ya confiaban en el `accountId` que manda el cliente, sin resolver organización propia.

### 14.5 Bug crítico real encontrado durante la implementación (post-mortem)

La primera versión de `fetchWithAdminViewHeaders` combinaba headers con `{ ...init.headers, 'x-admin-view-account': ... }`. `postgrest-js` pasa `init.headers` como una instancia real de `Headers`, no un objeto plano — y hacer *spread* de un `Headers` con `{...}` lo **vacía por completo** (no expone sus entradas como propiedades enumerables propias). Resultado: en cuanto se activaba "Ver dashboard", **cada** petición perdía silenciosamente `Authorization` y `apikey`. Esto rompía simultáneamente: Meta Ads Insights ("Failed to send a request to the Edge Function"), las conversaciones en vivo/históricas ("No se pudo cargar ni Chatwoot live ni Supabase histórico"), y — el síntoma más confuso — la propia sesión del admin: al fallar silenciosamente su consulta de perfil, `AuthContext` caía al rol seguro por defecto (`operator`), mostrando "Acceso restringido" en `/onboarding-bre` hasta recargar la página.

### 14.6 Segundo bug crítico real (post-mortem, 2026-07-09): el refresh de token del admin borraba el `chatwootAccountId` de la vista

**Síntoma**: probando "Ver dashboard" en vivo, Meta Ads y Meta CAPI funcionaban un rato y luego, sin ninguna acción del usuario, volvían a fallar — el modal de configuración se bloqueaba de nuevo, o un guardado silenciosamente escribía en una fila `account_id = 0` en vez de la cuenta real del negocio (ver sección 8/CLAUDE.md, gotcha de Meta CAPI/Ads).

**Causa raíz** (confirmada contra los logs reales de Supabase Auth, no una suposición): Supabase refresca el access token automáticamente en segundo plano. Cada refresh dispara `onAuthStateChange` en `AuthContext`, que vuelve a correr `checkOnboardingStatus(orgId)` para el perfil del usuario logueado — el propio `platform_admin`, no el negocio que está viendo. Como un `platform_admin` no tiene organización propia, `orgId` siempre es `null` ahí, y la rama `if (!orgId)` hacía `setChatwootAccountId(null)` sin condición — pisando el `chatwootAccountId` del negocio que `AdminOrgDashboardView` había fijado al entrar a "Ver dashboard". Esto ocurre en cualquier momento de la sesión, sin relación con lo que el admin esté haciendo en pantalla, lo que lo hacía parecer un bug intermitente/aleatorio.

**Fix**: `checkOnboardingStatus` ahora revisa `getAdminViewTarget()` (`src/lib/adminViewContext.ts`) antes de limpiar `chatwootAccountId` — si hay una sesión de "Ver dashboard" activa, no la toca. Al salir de la vista (o cerrar sesión), `AdminOrgDashboardView`/`clearCacheOnUserChange` siguen limpiando ambos estados juntos como antes, así que no queda un `chatwootAccountId` obsoleto tras salir.

**Fix**: siempre combinar headers vía `new Headers(init?.headers)` + `.set(...)`, nunca `{...headers}`. Verificado con una reproducción directa en Node comparando ambos métodos antes de dar el fix por bueno. **Lección para código futuro**: cualquier wrapper de `fetch` que reciba `init.headers` debe asumir que puede ser una instancia de `Headers`, no un objeto plano.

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

## 17. Cobranzas recurrentes v2 y notificaciones (SL-PMO-007, 2026-07-25)

Estado vigente: **recordatorios, mora y suspensión automática habilitados en producción desde
2026-10-23; PayPhone recurrente/tokenizado e inbound por correo continúan apagados**. La fuente funcional canónica es
`docs/business/SL-PMO-007_Implementacion_Modulo_Cobranzas_MVP_v1.1.md`.

- Política calendario `America/Guayaquil`: D-7/D-3/D-1 preventivos, D0 definitivo,
  D+1/D+3/D+5 gestiones, `past_due` D+1, suspensión D+8, caso interno D+15 y revisión
  manual D+30. Los períodos existentes al aplicar la migración quedan en v1; solo ciclos
  nuevos toman v2.
- `billing_notification_deliveries` reemplaza `reminders_sent` como outbox/auditoría e
  idempotencia; `claim_billing_notification_deliveries()` usa `FOR UPDATE SKIP LOCKED`.
  `billing_dunning_holds`, `billing_collection_cases`/notas y `billing_charge_attempts`
  cubren pausas, gestión y futuros intentos PayPhone sin almacenar PAN/CVV/token.
- Remitente dedicado: **`facturacion@simplialeads.com`** (desde 2026-10-20; antes
  `facturacion@notificaciones.simpliaconsulting.com`, un subdominio que **nunca existió**, y
  `facturacion@simpliaconsulting.com` como atención humana). Hoy **ningún remitente del producto
  tiene buzón detrás**: una respuesta del cliente no llega a nadie — aceptado a propósito, ver
  `docs/email/ENTREGABILIDAD_Y_SPAM.md` §8. Las respuestas de un período usan token HMAC opaco
  y se reciben en `billing-email-webhook`, que verifica la firma, deduplica y valida
  hasta 5 adjuntos PNG/JPEG/PDF (10 MB cada uno, 20 MB total) antes de reutilizar la cola
  recurrente.
- `/facturacion` muestra monto estimado/definitivo, saldo, holds, línea de tiempo y carga
  múltiple. Durante suspensión `/facturacion` y `/ayuda` siguen disponibles; el dashboard
  operativo permanece bloqueado.
- Pago, exoneración o aprobación libera holds, suprime outbox y cancela intentos futuros.
  La reactivación solo ocurre si `metadata.billing_dunning=true`; una suspensión manual no
  se pisa.
- `send-scheduled-reports` omite organizaciones suspendidas/canceladas. La base expone
  `can_run_organization_automation()` y ambos workflows n8n (`citas` y `reuniones`) ya
  consultan ese valor antes de firma, respuesta, OpenAI, correo, calendario o Meta: el branch
  bloqueado finaliza con `subscription_suspended` sin modificar la conversación.
- `billing_collection_features` nació apagado. `20261023180000` activó únicamente
  `notifications_enabled`, `transactional_notifications_enabled` y `suspension_v2_enabled`,
  con `dry_run=false`, después de un dry-run productivo sin candidatos ni saldos vencidos.
  `inbound_proof_enabled`, PayPhone mensual y tokenización permanecen en `false`: PayPhone
  mensual todavía exige proxy/VPS ecuatoriano y Confirm server-side; tokenización exige además
  aprobación formal, consentimiento auditable, token en Vault y matriz de errores.
- `support-api` versión 2 está activa y responde correctamente a preflight `OPTIONS`, resolviendo el bloqueo CORS observado desde Cloudflare.
- `support-api` filtra contenido cliente a `published` y `audience_roles`; las acciones `admin_*` exigen `platform_admin`. La activación de Videos guía exige 12 videos publicados con URL válida de Loom; la de FAQs (activa desde el 29-07-2026) exige 2 FAQs publicadas por categoría mínima.
- `/admin` incorpora `Soporte`: Resumen, Tickets, Canales y Contenido. Los tickets usan P0-P3, estados canónicos, SLA L-V 09:00-18:00 `America/Guayaquil`, responsables, notas, adjuntos privados y clasificación de aprendizaje.
- Estado de contenido al 23-07-2026: 20 videos `draft`, 17 FAQs `draft`, interruptor global apagado. **Superado el 29-07-2026** — ver sección 20: FAQs ya publicadas (23) e interruptor de FAQs activo; solo Videos guía sigue pendiente.
- Pendientes de endurecimiento documentados: prueba controlada de correo real; validación server-side de nota obligatoria al cerrar; alerta específica de P0/P1 sin responsable/próximos a vencer; métricas segmentadas por organización, módulo y categoría.
- Frontend productivo verificado en la versión Cloudflare `699479df-3940-41d3-95b6-e4959090c87b`. `npm run check` aprobó.

Paquete documental canónico (actualizado 29-07-2026, ver sección 20):

- `docs/help-center/README.md`
- `docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md` / `.docx` (sustituye a la versión MVP, retirada)
- `docs/help-center/IMPLEMENTACION_TECNICA_CENTRO_AYUDA_SOPORTE.md`
- `docs/help-center/OPERACION_SOPORTE_SLA_Y_CANALES.md` (nuevo runbook de SLA/canales)
- `docs/help-center/OPERACION_APROBACION_PUBLICACION_CONTENIDO.md`
- `docs/help-center/ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md`

El Word y el Markdown del plan se generan desde `scripts/docs_generation/create_help_center_video_plan_docx.py`. La infraestructura permanece activa; FAQs publicadas, Videos guía sigue apagado.

## 18. Módulo Ajustes (settings del negocio y del bot) + placeholders Campañas/Integraciones (2026-07-23)

Estado vigente: **diseño aprobado; implementación por fases en curso**. Diseño canónico y estado real: `docs/ajustes/` (`PLAN_MODULO_AJUSTES_SETTINGS_BOT.md` + `ESTADO_Y_PENDIENTES_AJUSTES.md`).

- **Qué es**: habilita el ítem "Ajustes" del sidebar (deshabilitado como `Próximamente` desde el trabajo del Centro de Ayuda) como página real `/ajustes` con 3 secciones: **Cuenta** (todos los roles), **Notificaciones** y **Bot** (solo admins del negocio). Una sección "Preferencias" (config. del embudo, reusando `TagConfigDialog` del dashboard) se construyó y luego se retiró deliberadamente (2026-07-24) — esa configuración sigue viviendo solo en el toolbar del Dashboard. La sección Bot implementa la **Fase 5 pendiente de Onboarding Break** ("Settings y regeneración controlada", ver `docs/onboarding-break/`): edición por módulos de todo lo que afecta el prompt (comportamiento, FAQs, plantillas, filtros, datos del lead, ubicaciones/horarios, agenda, restricciones), con regeneración controlada, versión nueva por cambio, publicación por el negocio y rollback, todo auditado en `bre.audit_logs`.
- **Reglas de producto cerradas**: el objetivo operativo (citas ↔ reuniones) es **inmutable** — se muestra read-only, no existe vía de cambio ni por UI ni por API; la sección Bot solo se habilita **tras la activación de Chatwoot** (antes, el único flujo de edición es el wizard + revisión técnica con `save_prompt_candidate`); el negocio publica sus propios cambios con preview del diff de bloques y rollback en un clic — Simplia no aprueba cambio por cambio.
- **Base técnica que lo hace viable** (ya existente): el AI Brain devuelve solo decisiones estructuradas y el Prompt Compiler determinístico (`buildOperationalAssets`) arma los bloques — recompilar con los mismos datos estructurados produce bloques byte-idénticos, así que "regenerar solo lo afectado" se cumple recompilando y reutilizando las decisiones IA almacenadas (`filter_rules`, `lopdp_config`).
- **Gap que cierra — resuelto el 29-07-2026** (ver sección 20): hasta esa fecha, nada marcaba jamás `bre.prompt_versions.status = 'published'` en producción — todas las versiones quedaban `candidate` y el nodo "Bring BRE bot version" de n8n tomaba la última por `version_number`, así que "Publicar"/"Rollback" no tenían ningún efecto real. Se cambió la query en ambos workflows (a mano en la UI de n8n; en esa fecha se creía que la API era un callejón sin salida — corregido el 2026-08-03, ver sección 24) a `order by (status = 'published') desc, version_number desc`, con degradación segura para proyectos sin backfill. Verificado por lectura tras el cambio. Falta la verificación end-to-end real (publicar → el bot responde con esa versión → rollback → vuelve a la anterior).
- **Sidebar**: se agregan «Campañas» (módulo Outbound futuro — spec en `docs/outbound/`) e «Integraciones» (conexión de canales: WhatsApp, Instagram, TikTok, Facebook, Telegram, página web) como ítems deshabilitados `Próximamente`, visibles solo para admins.
  > **Nota (2026-08-12): este punto quedó superado.** Ambos ítems dejaron de ser placeholders: «Campañas» está vivo desde 2026-08-05 e «Integraciones» desde 2026-08-04, con los 6 canales operativos desde 2026-08-12 (SL-PMO-013, ver §30.2 y `docs/integraciones/CANALES_DE_CHATWOOT.md`). Se conserva la línea como registro cronológico.
- **Docs centralizados** (antes en la carpeta externa de PMO): `docs/onboarding-break/` (spec + roadmap originales con mapa doc→realidad), `docs/outbound/` (spec v0.2 auditada), `docs/ajustes/` (diseño canónico). Ver Plan Maestro §3.3 (actualización v1.5, INI-09/INI-10/INI-11).

## 19. Monitoreo global de proveedores e incidentes (2026-07-29)

Estado vigente: **implementado, validado y desplegado en producción**. Manual canónico:
`docs/provider-status/MONITOREO_PROVEEDORES_E_INCIDENTES_SIMPLIALEADS.md` y su versión
Word.

- `/admin` tiene un sexto módulo, **Operación**, más un indicador de estado permanente en la
  cabecera. La frescura vence a los 15 minutos: el estado efectivo se convierte en
  `unknown`/“Sin verificar”.
- El adaptador inicial consume únicamente `https://status.chatwoot.com/index.json`, la API
  JSON pública de Better Stack. Persiste estado global, componentes, incidentes, versiones
  inmutables de actualizaciones, ejecuciones y entregas de correo en tablas globales sin
  `organization_id`, todas con RLS y sin grants para `anon`/`authenticated`.
- `provider-status-api` separa `sync` (JWT `service_role` validado por el gateway y por
  claims/`ref` del proyecto) de acciones
  `admin_*` (`platform_admin`) y de `get_active_customer_notice` (organización resuelta desde
  sesión/view-as, nunca desde el body).
- El bootstrap importa historial sin spam; los eventos posteriores usan `event_key` único y
  huella de contenido. Resend alerta incidente, actualización, resolución, tres fallos
  consecutivos y recuperación. Destinatario inicial:
  `justin.gomezcoello@simpliaconsulting.com`.
- El aviso cliente es manual, en español y de alcance obligatorio (todos/selección). Se
  muestra en `CustomerAppShell`; cerrar el incidente y cerrar el aviso son decisiones
  independientes.
- Migraciones productivas: `20260729120000_provider_status_monitoring.sql` y
  `20260729121000_provider_status_cron.sql`. `provider_status_cron_jwt` está en Vault y
  `provider-status-chatwoot` está activo como job 11 con `*/5 * * * *`.
- Prueba focalizada: `tests/features/providerStatusModel.test.mjs` con snapshot degradado del
  29-07-2026; cubre parser, estado actual vs disponibilidad, bootstrap, cambio de contenido,
  resolución, repetición, mantenimiento/desconocido, tercer fallo, frescura, etiquetas, RLS
  y autorización moderna/legacy del cron.
- Bootstrap productivo: estado `degraded`, 13 componentes, 6 incidentes y 24
  actualizaciones; la repetición dejó 0 incidentes y 0 actualizaciones nuevas.
- El único correo bootstrap vigente quedó `sent` a
  `justin.gomezcoello@simpliaconsulting.com` mediante Resend
  (`c67a212e-ceda-4c7a-9d9e-6a1d115fe899`). La incompatibilidad inicial con la firma del
  helper `renderSimpliaEmail` se detectó en el outbox, se corrigió y se reintentó sin crear
  una segunda entrega.
- Edge Function productiva: `provider-status-api` v4, `ACTIVE`, `verify_jwt=true`. Un JWT no
  privilegiado fue rechazado con HTTP 401.
- Frontend productivo: Cloudflare Worker `simplia-leads-saas`, versión
  `efe299ea-a60c-44b5-8a29-31a1f347c431`,
  `https://simplia-leads-saas.gerencia-49f.workers.dev`. `/admin` respondió HTTP 200 con el
  asset vigente después del despliegue.

## 20. Revisión funcional Soporte/Facturación/Roles + control de cambios C01–C12 (2026-07-29)

Jefatura entregó una revisión funcional del Centro de Ayuda y Facturación con 12 decisiones de control de cambios (C01–C12) más el guion aprobado del Video 18. Registro completo de la decisión, con la propuesta original de cada punto vs. lo aplicado: `docs/business/SL-PMO-009_Revision_Funcional_Control_Cambios_Soporte_SimpliaLeads_v1.0.md`. Tres puntos (roles, canal de soporte, su flujo) se resolvieron en sentido **distinto** al propuesto por jefatura, por instrucción directa de Dirección; los otros nueve se implementaron siguiendo la propuesta, superándola en varios casos.

- **Roles (C01)**: en vez de reducir a un perfil único "Gerencia", Dirección mantuvo los roles de cliente existentes y los robusteció: `src/domain/auth/roleLabels.ts` unifica etiquetas/descripciones (antes había 3 mapas distintos e incompletos, uno de los cuales mostraba el slug crudo en inglés en el sidebar), y se expuso `project_admin` en el selector de invitación de `/team` — ya existía en el backend pero no se ofrecía en la UI.
- **Soporte híbrido (C02/C03/C10)**: el sistema de tickets (`support_tickets`, ya construido) se expuso al cliente en vez de dejarlo para una fase posterior — "Mis solicitudes" (estado, respuesta, adjuntos, reapertura) vía `list_my_tickets`/`get_my_ticket`/`reply_to_ticket`. WhatsApp se implementó como **un grupo por empresa** (`support_channels.channel_type='whatsapp_group'`, cargado en la activación de Chatwoot), puerta de entrada al mismo ticket, no un canal paralelo. Runbook completo: `docs/help-center/OPERACION_SOPORTE_SLA_Y_CANALES.md`.
- **SLA (C04)**: matriz de jefatura (P0: 1h/4h, P1: 4h/9h, P2: 9h/27h, P3: 18h/45h, todo en horas hábiles) aplicada tal cual en `_shared/support-sla.ts`, corrigiendo un bug donde P0 tenía `resolutionHours=0` (la prioridad crítica vencía antes de crearse) y P2/P3 vencían antes de lo debido. Pausa en `waiting_customer`, recordatorio a 2 días hábiles, cierre administrativo reabrible a 5 días hábiles, cron `support_sla_sweep` cada 30 min.
- **Facturación (C05)**: `/facturacion` reconstruida siguiendo el guion aprobado del Video 18 — plan, consumo SQL/WhatsApp, alertas 70/90/100% (in-app siempre; correo solo 90/100%, `usage-alerts-sweep` cada 15 min), próximo pago con desglose siempre visible, historial por período. Ver sección 16 arriba para la infraestructura previa que ya exponía estos datos.
- **Google Calendar (C06)**: ya estaba en Fase 2 (OAuth self-service del propio negocio) desde antes de esta revisión — por instrucción explícita de Dirección, no se tocó; solo se confirmó en n8n que los 3 secretos siguen resolviéndose por Vault.
- **Tokens Meta (C07)**: migrados de columnas en texto plano a Supabase Vault (`_shared/meta-secrets.ts`, vault-first con fallback y auto-cura), con acción `revoke_token` y botón "Revocar token" en ambas integraciones. `Resolve Business` en n8n (citas y reuniones) actualizado a mano en la UI para leer ambos tokens por Vault — ver `N8N_WORKFLOW.md`.
- **FAQs (C08)**: interruptor dividido en `faqs_enabled`/`videos_enabled` — FAQs ya **activas** en producción (23 publicadas, cobertura mínima de 2 por categoría en las 6 exigidas, incluidas las 2 categorías nuevas `zero_data`/`sql`); Videos guía sigue apagado hasta los 12 Loom.
- **Jerga "BRE" (C09)**: eliminada de texto **y** de ruta — `/onboarding-bre` → `/configuracion-inicial`, con redirect permanente (`LegacyOnboardingRedirect`) porque ya hay correos reales enviados con la ruta vieja. Nueva versión de T&C (`2026-07-p2`) sin el término, sin tocar la versión ya firmada.
- **OpenAI (C11)**: rigen 3 claves por superficie — la global de Simplia para onboarding, una clave app de Simplia por cliente y una clave bot por organización. En demo la clave bot es temporal y financiada por Simplia; al contratar, el cliente debe reemplazarla por la suya. Citas y Reuniones resuelven esa clave por negocio.
- **Ajustes (C12)**: el bloqueo técnico real que impedía que "Publicar"/"Rollback" tuvieran efecto (`Bring BRE bot version` ignoraba `status`) quedó corregido — ver sección 17 arriba. El módulo Ajustes → Bot en sí sigue en construcción; el Video 19 no se graba hasta que pase QA.
- **n8n — protocolo de edición reconfirmado**: la API pública de n8n rechaza con 400 cualquier `PUT` que incluya `settings.binaryMode`/`availableInMCP`, incluso reenviándolos tal cual los devuelve un `GET`. Los dos cambios de esta sección (Meta Vault, versión publicada) se aplicaron a mano en la UI de n8n y se verificaron después por lectura — mismos `settings`, mismo número de nodos, mismos nodos deshabilitados en ambos workflows.
- **Pendiente real, no de contenido**: prueba en vivo del kill switch/horario de atención (ya implementado y verificado por código desde antes de esta revisión, nunca antes exercised en producción con un toggle real); endurecimiento no urgente del cálculo de zona horaria en `activation schedule`; verificación end-to-end de Google Calendar/Gmail con un negocio real. Ninguno bloquea nada de lo ya desplegado.
- `npm run check` en verde en cada fase; despliegue vía `npx wrangler deploy` (no hay CI que lo dispare por push).

## 21. Incidente: workflow "Daily Chatwoot Sync" de GitHub Actions fallando a diario en 4 repos (post-mortem, 2026-07-30)

**Contexto**: llegaron correos de GitHub Actions avisando "Run failed: Daily Chatwoot Sync" para los repos `Simplia-Leads/simplia_leads` y `Simplia-Leads/monte-midas-dashboard`, todos los días. Al investigar apareció un tercer repo con el mismo problema y nadie lo había notado (`quski-oro-dashboard`, sin alertar porque nadie estaba viendo ese correo).

**Hallazgo de arquitectura no documentado hasta ahora**: estos 3 repos (más `Simplia-Leads/simplia-leads-saas`, el repo de desarrollo activo de este mismo proyecto) **no son el mismo backend**. Son despliegues single-tenant independientes — snapshots del código "preparados para Cloudflare Pages" en el commit inicial de cada repo (2026-07-20, sin más pushes después), cada uno con su propio proyecto de Cloudflare Pages, su propio proyecto de Supabase y su propia cuenta de Chatwoot:

| Repo GitHub | Proyecto Cloudflare Pages | Proyecto Supabase | Cuenta Chatwoot |
|---|---|---|---|
| `simplia_leads` | `simplia-leads.pages.dev` | `knsmqbkdsfhttizaepzv` ("Simplia Leads") | 165009 |
| `monte-midas-dashboard` | `monte-midas-dashboard.pages.dev` | `vbcswxtioavfywxplkus` | 145283 |
| `quski-oro-dashboard` | `quski-oro-dashboard.pages.dev` | `ovibbweeoxpqflbtzazx` | 172141 |
| `simplia-leads-saas` (dev, este repo) | — (se despliega con `wrangler deploy` a un Worker, no vía Pages/push) | `imfgvtcqisknzuyzhsur` ("Simplia Leads SaaS Production") | — |

Estos 3 clientes (`simplia_leads`/`monte-midas-dashboard`/`quski-oro-dashboard`) corresponden al modelo **single-tenant** mencionado en la sección 1 ("credenciales horneadas en `.env`"), previo/paralelo a la migración multi-tenant que sí vive en `simplia-leads-saas`. Cada uno arrastra su propia copia completa de las migraciones de Supabase, incluidos sus propios `pg_cron`.

### Causa raíz

El workflow `.github/workflows/daily-sync.yml` (cron `1 5 * * *` = 00:01 hora Ecuador, dispara `POST /functions/v1/chatwoot-sync` con `{"mode":"full","window_hours":72,"sync_messages":"recent"}`) existe desde el **primer commit** de este proyecto (18-may-2026), antes de que existiera el job `pg_cron` `sync-chatwoot-diario` (ver sección 11). Cuando se agregó ese `pg_cron` vía migración, nadie eliminó el workflow de GitHub Actions — quedó como código muerto que se propagó tal cual a cada snapshot "preparado para Cloudflare Pages".

El workflow siempre falló porque **ninguno de los 4 repos tuvo nunca configurados** los secretos `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` (`gh api .../actions/secrets` → `total_count: 0` en los 4) — el `curl` corre con esas variables vacías y GitHub reporta `curl: (3) URL rejected: No host part in the URL` en segundos, sin siquiera llegar a Supabase. En `simplia-leads-saas` el workflow ni siquiera llegó a dispararse una sola vez en 16 días (0 runs totales pese a estar "activo") — posiblemente por cómo GitHub evalúa el cron en un repo sin otros triggers recientes de Actions; no se investigó más a fondo por ser irrelevante (ver siguiente punto).

**No hubo pérdida real de datos.** El mecanismo real — `pg_cron` `sync-chatwoot-diario` llamando a `chatwoot-sync` con el **mismo payload, byte a byte**, a la **misma hora** — está y estuvo funcionando correctamente todos los días. Verificado con evidencia real (no solo `cron.job_run_details`, que según la lección de la sección 15 no basta):

- `knsmqbkdsfhttizaepzv` (Supabase de `simplia_leads`): `cw.sync_runs` con `status: 'success'` todos los días del 21 al 30 de julio, sin huecos.
- `imfgvtcqisknzuyzhsur` (Supabase SaaS de `simplia-leads-saas`): mismo job activo y saludable.
- `vbcswxtioavfywxplkus` (monte-midas-dashboard) y `ovibbweeoxpqflbtzazx` (quski-oro-dashboard): no accesibles con el token de gestión disponible en esta sesión (403), así que Dirección corrió la consulta manualmente en el SQL Editor de cada proyecto — 5/5 días con `status: 'success'` y sin errores en ambos. Con esa confirmación se aplicó el mismo fix ahí también (ver abajo).

### Fix aplicado

Eliminado `.github/workflows/daily-sync.yml` (código muerto/duplicado, cero valor: mismo endpoint, mismo payload, misma hora que el `pg_cron` ya activo) en los 4 repos, cada uno solo después de confirmar con evidencia real que su `pg_cron` equivalente funciona:

- `simplia-leads-saas` — commit `93bbd05`.
- `simplia_leads` — commit `dbb962f`.
- `monte-midas-dashboard` — commit `f915b24`.
- `quski-oro-dashboard` — commit `d9650fd`.

**Hallazgo adicional al desplegar**: el push de estos commits a los 3 repos de Cloudflare Pages quedó encolado (`queued`) indefinidamente — GitHub nunca registró un status check de Cloudflare para esos commits (`total_count: 0` en `commits/{sha}/status`), es decir el webhook de push→build de la integración GitHub↔Cloudflare Pages de estos 3 proyectos no está disparando builds automáticos (posible desde que se crearon vía script en 2026-07-20, no vía flujo interactivo normal de conexión de repo). Se disparó un deploy manual por API (`POST /pages/projects/{name}/deployments`) en cada uno de los 3 — los tres terminaron en `deploy: success` y los 3 dominios (`simplia-leads.pages.dev`, `monte-midas-dashboard.pages.dev`, `quski-oro-dashboard.pages.dev`) responden HTTP 200. **Pendiente real**: la integración Git de estos 3 proyectos de Cloudflare Pages no auto-despliega con cada push; cualquier cambio futuro a esos repos necesita el mismo disparo manual (o reconectar el repo desde el dashboard de Cloudflare) hasta que se investigue por qué el webhook no llega.

### Lección para futuras investigaciones

Antes de "arreglar" un cron o workflow que falla, comprobar si ya existe **otro** mecanismo haciendo lo mismo (mismo endpoint, mismo payload) — puede que el que falla sea el obsoleto y el que hay que tocar sea ninguno. Además: cuando un mismo archivo de workflow se propaga a varios repos "clonados" (snapshots para despliegue), un bug en uno está en todos — vale la pena revisar los repos hermanos aunque solo lleguen alertas de algunos. Y no asumir que un `git push` a un repo conectado a Cloudflare Pages efectivamente dispara un build — confirmarlo con `GET .../pages/projects/{name}/deployments` (o el status check en GitHub), no solo con que el push se haya aceptado.

## 22. QA en vivo de SL-PMO-009: horario por día, soporte robusto (2026-07-30)

Tras desplegar la revisión de la sección 20, se probó en vivo y aparecieron 3 hallazgos.

### FAQs vacías en /ayuda (investigado, no reproducido a nivel de datos/backend)

El cliente reportó que "Preguntas FAQ" mostraba "No encontramos preguntas con esos filtros" pese a que las 23 FAQs estaban publicadas. Verificación exhaustiva: `help_center_settings.faqs_enabled=true`; las 23 FAQs `published` son visibles tanto para `company_admin` como para `company_owner` (el usuario de prueba tiene `user_profiles.role='company_admin'` pero `organization_members.role='company_owner'` para esa organización — una inconsistencia menor entre ambas tablas que no afecta el resultado, porque `getAuthProfile` prioriza el rol de membresía y ambos roles ven las 23); el código desplegado de `support-api` (`listHelpCenter`) es byte-idéntico al del repo; los logs no muestran errores. No se pudo reproducir la causa exacta sin acceso a la sesión real del navegador. Aplicado como mitigación: `staleTime: 0` + `refetchOnMount: 'always'` en el query de `/ayuda`, para eliminar cualquier posibilidad de caché obsoleto. Pendiente: confirmar con un refresco duro (Ctrl+Shift+R) si el problema persiste; si sí, revisar la respuesta real de red con las herramientas de desarrollador.

### Soporte: resolver un ticket no avisaba al cliente

Un agente respondió un ticket desde `/admin`, lo marcó resuelto, y el cliente nunca vio la respuesta ni recibió correo. Causa raíz: `admin_reply_ticket` (el botón "Responder al cliente") sí notifica correctamente, pero `admin_update_support_ticket` (el botón general "Guardar cambios", que incluye cambiar el estado a resuelto/cerrado) creaba una actualización `is_internal=true` por defecto — invisible para el cliente, sin correo — así que un agente podía cerrar un caso completo sin que el cliente se enterara nunca, si usaba solo ese botón. Además, los adjuntos que un agente sube desde `/admin` nacían con `visible_to_customer=false`, invisibles también.

**Corregido**: al resolver/cerrar, la nota de resolución (ya obligatoria en la UI, ≥4 caracteres) ahora se guarda como actualización visible (`is_internal=false`) y dispara el mismo correo que una respuesta explícita (`notifyTicketContact`, mismo patrón que `admin_reply_ticket`). Los adjuntos que sube un agente ahora son `visible_to_customer=true` por defecto. Ambos cambios en `supabase/functions/support-api/index.ts`, desplegados. UI de `/admin` actualizada para dejarlo explícito ("esto lo verá el cliente").

### Horario de atención: granularidad por día individual

Pedido explícito: poder deshabilitar un día puntual (ej. miércoles) o darle horario distinto a cada día, para citas y para reuniones. El diseño anterior agrupaba lunes-viernes en un solo bloque. Confirmado por el cliente que el kill switch (bot on/off) ya funciona correctamente en producción — no se tocó.

Implementado: migración `20260730120000_service_hours_per_day.sql` (aditiva, `bre.service_hours` tenía 0 filas reales) agrega `monday_enabled/start/end` … `friday_enabled/start/end`; `onboarding-bre-api` y `ServiceHoursForm.tsx` migrados a 7 días independientes con botón "Copiar horario del lunes a Lun-Vie"; ambos desplegados. **Pendiente, a mano en n8n** (API pública sigue rechazando `settings.binaryMode` — ver `N8N_WORKFLOW.md §0`): `Resolve Business`, `Variables` y `activation schedule` de `citas`/`reuniones` todavía leen el bloque `weekday` viejo — instrucciones exactas de copy-paste en `N8N_WORKFLOW.md §9.1`. Las columnas legacy `weekday_enabled/start/end` se conservan en la base para que esa lectura vieja no se rompa mientras tanto.

`npm run check` en verde; `onboarding-bre-api` y `support-api` desplegados vía `npx supabase functions deploy` (CLI, más eficiente que subir el archivo completo por MCP para funciones grandes); frontend desplegado vía `npx wrangler deploy`.

### Seguimiento (mismo día): "Test 1"/"Test 2" eliminados, respuesta del cliente ahora notifica a Simplia, automatización de SLA encendida

Al re-verificar el fix de resolución de tickets, `support_tickets`/`support_ticket_updates`/`help_center_events` aparecían completamente vacíos pese a que minutos antes tenían filas reales (`pg_stat_user_tables` mostraba `n_tup_ins = n_tup_del` exacto para las tres: 3/4/20). Se descartó `cleanup-expired-trials` como causa (ni "Test 1" ni "Test 2" tenían fila en `organization_trials`, requisito de `list_trial_cleanup_candidates()`). La causa real: el usuario había eliminado ambos negocios de prueba por completo desde `/admin` (confirmado directamente) — no solo sus tickets, sino la organización, el proyecto BRE y hasta la cuenta `auth.users`, vía `purge_organization_data`. Sin negocio de prueba disponible, no fue posible re-verificar en vivo ni el fix de FAQs ni el de resolución de tickets; se dejó un log temporal (`[diag-faq]`) en `listHelpCenter` para la próxima vez que exista un negocio activo.

Con la revisión de código como único mecanismo de verificación disponible, se encontró y corrigió un hueco adicional en el mismo flujo: **`reply_to_ticket` (cuando el cliente responde o reabre un ticket) no notificaba a nadie en Simplia** — quedaba como actualización en la base de datos esperando que un agente revisara `/admin` por su cuenta. Se agregó el mismo patrón de correo que ya usaba `submit_support_request` (mismo canal `email` de `support_channels`, mismo fallback), con asunto distinto para reapertura vs. respuesta normal. Desplegado.

También se encontró que `support_sla_sweep` (recordatorio a 2 días hábiles, cierre automático a 5) llevaba desde su despliegue en Fase 2 corriendo cada 30 minutos en modo `dryRun` únicamente (`billing_settings.support_sla_automation.enabled = false`) — calculaba candidatos pero nunca actuaba, pendiente de un encendido explícito tras una corrida limpia. Se activó (`enabled = true`) aprovechando que no hay negocios de prueba activos que un cierre automático inesperado pudiera afectar.

## 23. Causa raíz de las FAQs invisibles + soporte completo end-to-end (2026-08-01)

Con "Test 1"/"Test 2" recreados fue posible reproducir en vivo (generando una sesión real del usuario vía Admin API y llamando `get_help_center` igual que el navegador) y se cerraron tres cosas.

### FAQs vacías: bug de JavaScript en el filtro de audiencia

**Síntoma**: `/ayuda` > Preguntas FAQ mostraba "No encontramos preguntas con esos filtros" pese a 23 FAQs `published`, `faqs_enabled = true` y rol correcto. Las revisiones anteriores no lo encontraron porque cada pieza, por separado, estaba bien.

**Causa raíz** (medida, no deducida — se instrumentó la respuesta temporalmente y devolvió `rol resuelto: company_owner`, `FAQs crudas: 23`, `FAQs entregadas: 0`):

```js
asArray(row.audience_roles).map(cleanText).includes(profile.role || "")
```

`Array.prototype.map` pasa `(elemento, índice, array)` al callback, y `cleanText(value, max = 10000)` interpreta ese **índice como `max`**. Cada rol quedaba truncado a `índice` caracteres: `"company_owner"` → `""` en la posición 0, `"company_admin"` → `"c"` en la 1. El `includes` no coincidía **nunca**, con ningún rol. Es decir: el filtro de audiencia de FAQs y videos **jamás funcionó** desde que se escribió — no era un problema de datos, de despliegue ni de caché.

**Corregido** con callback explícito, más dos endurecimientos: `platform_admin` ve todo el contenido (necesario para revisar lo publicado y para "Entrar como administrador"), y un registro sin `audience_roles` se considera visible para todos en vez de desaparecer en silencio. Verificado en producción: `faqs recibidas: 23`.

**Regla para el futuro**: en `support-api`, `cleanText`/`nullableText` reciben un segundo parámetro `max`, así que **nunca** pasarlas peladas a `map`/`filter`. Se auditó el resto del repositorio: las homónimas de `ai-reporting.ts`, `send-scheduled-reports` y `cleanup-expired-trials` son de un solo argumento y no tienen el problema.

### "El servicio de soporte no está disponible": el cliente no podía pedir soporte

El botón "Enviar solicitud" estaba deshabilitado. Causa: el canal **global** de correo (`support_channels`, `organization_id is null`) había desaparecido de producción (`pg_stat_user_tables`: 3 inserts, 1 delete), y el frontend usaba ese dato de enrutamiento interno para habilitar el envío. El backend nunca dependió de él — `submitSupportRequest` siempre tuvo destino por defecto — así que el sistema funcionaba y aun así el cliente veía la puerta cerrada.

Doble corrección: el frontend ya **no** condiciona el envío a configuración interna (migración `20260801120000` restaura además el canal, idempotente, para que el enrutamiento sea el correcto y administrable desde `/admin` en vez de caer al valor por defecto del código).

### Trazabilidad completa del caso que entra por WhatsApp

El flujo pedido: el negocio escribe por WhatsApp → se le resuelve ahí → Simplia registra el ticket con fotos → el negocio lo ve en su login. Faltaban dos piezas: la entrada de apertura de un ticket creado desde `/admin` se guardaba con el default `is_internal = true` (invisible para el cliente) y no se enviaba ningún aviso. Ahora la apertura es visible, indica el canal de origen ("El equipo de Simplia registró este caso reportado por WhatsApp") y se notifica por correo al negocio. En la UI se agregó el selector **"Canal de origen"** y, al crear, el ticket **se abre automáticamente** para poder adjuntar las capturas en el acto (los adjuntos solo se suben desde el detalle).

La matriz completa de "quién se entera de qué" en cada evento quedó documentada en `docs/help-center/OPERACION_SOPORTE_SLA_Y_CANALES.md` §5.1.

### Adjuntos que no se abrían: el `await` mata el gesto del usuario

Con el primer ticket real (SUP-000004, enviado desde Test 2 con un PDF adjunto), el adjunto aparecía listado en `/admin` pero **hacer clic no producía nada**. Causa: `window.open(await resolveUrl(id))` — el `await` rompe la cadena del gesto del usuario, así que el navegador clasifica la llamada como ventana emergente y la bloquea **sin avisar**. Estaba igual en los dos lados (portal interno y Centro de Ayuda).

Se reemplazó por `SupportAttachmentGallery` (`src/shared/ui/support/`, compartido por ambas features, presentacional: recibe la lista y una función `resolveUrl` inyectada, sin importar de `domain/` para respetar las reglas de capas). Resuelve las URLs firmadas al abrir el ticket y renderiza **enlaces `<a>` reales** — que nunca se bloquean — con miniatura para imágenes, vista ampliada, icono para PDF, peso, fecha y acciones "Ver"/"Descargar" (esta última con `?download=` que Supabase Storage respeta). La vigencia de la URL firmada pasó de 300 s a 3600 s: con 5 minutos, un panel abierto un rato dejaba de servir las vistas previas sin ninguna señal.

Verificado end-to-end contra SUP-000004: el cliente ve el hilo completo, ve el adjunto y su URL firmada responde `HTTP 206 · application/pdf`.

### Adjuntos dentro de la conversación (no solo al abrir el caso)

Al probar el ciclo completo apareció el último hueco: se podía conversar, pero **no adjuntar nada al responder** — ni el cliente ni Simplia. Los archivos solo entraban al abrir el ticket o desde la sección "Adjuntos", y quedaban sueltos, sin saber a qué mensaje pertenecían.

Migración `20260801140000`: `support_ticket_attachments.update_id` (FK a `support_ticket_updates`, `on delete set null`) vincula cada archivo al mensaje que acompaña; `NULL` = adjunto de la solicitud original. El backend valida que el mensaje sea del mismo ticket antes de vincularlo, y omite la entrada suelta "Adjunto agregado" cuando el archivo va dentro de un mensaje (sería ruido duplicado). `reply_to_ticket`, `admin_reply_ticket` y `admin_update_support_ticket` devuelven ahora el id del mensaje creado para que la UI pueda colgarle los archivos.

En la interfaz: nuevo `SupportFilePicker` (`src/shared/ui/support/`) en las tres cajas de texto que el cliente llega a leer — "Responder" del cliente, "Responder al cliente" y "Notas de resolución" de Simplia — con validación de tipo/tamaño/cantidad (3 archivos, 10 MB, PNG/JPG/WEBP/PDF) y chips removibles. Cada burbuja del hilo renderiza sus propios archivos con la galería, en ambos lados.

Verificado end-to-end contra SUP-000004: respuesta creada → archivo subido con su `update_id` → aparece dentro de esa burbuja → el adjunto original sigue separado → la imagen se descarga (`content-type: image/png`).

## 24. Horario por día aplicado en n8n + la API sí servía (2026-08-03)

Dirección dio por cerrados los tres pendientes que arrastraba la sección 22. Antes de marcarlos en la documentación se hizo una lectura de verificación (`GET`, sin riesgo) de ambos workflows: **dos eran correctos, el tercero no estaba aplicado**. `Resolve Business` y `activation schedule` seguían leyendo el bloque `weekday_` en `citas` y en `reuniones`, y `bre.service_hours` no tenía ninguna fila.

**Por qué importaba**: `update_service_hours` escribe `monday_*`…`sunday_*` pero **no** `weekday_*`, que conserva su default (`true`, 09:00-18:00). Con n8n leyendo las columnas legacy, un negocio que configurara "miércoles cerrado" o "martes 14:00-20:00" habría sido atendido igual 09:00-18:00 de lunes a viernes: la pantalla diciendo una cosa y el bot haciendo otra, sin error en ningún lado.

**Aplicado el 2026-08-03 en ambos workflows** (§9.1): los 7 días en `Resolve Business` y `Variables`, y `activation schedule` con lookup por día. Protocolo: respaldo íntegro → parche sobre copia con *assert* del texto a reemplazar → PUT → verificación por GET; `citas` primero, y solo tras verificar, `reuniones`.

**Hallazgo de método que corrige una creencia equivocada del proyecto**: este documento y `N8N_WORKFLOW.md` venían afirmando que estos dos workflows **solo** se podían editar a mano porque la API pública "rompe `settings.binaryMode`". Es falso, y mezclaba dos cosas: la API rechaza con 400 **incluir** `binaryMode`/`availableInMCP` en el body, pero **omitirlos** funciona y los preserva. El PUT devolvió 200 y el GET posterior mostró `{"executionOrder":"v1","binaryMode":"separate","availableInMCP":false}` intacto en los dos, con mismo nº de nodos (137/150), mismas conexiones, mismos nodos deshabilitados y `active` sin tocar. Ya estaba escrito así en el punto 3 de §0 desde el 2026-07-24; la nota contradictoria venía de un intento fallido que sí mandaba `binaryMode`. Corregido en §0 y en las tres referencias que lo repetían.

**Verificación funcional, no solo estructural**: se configuró un horario de prueba en Test 1 (martes 14:00-20:00, miércoles cerrado, resto 09:00-18:00, fin de semana cerrado), se comprobó por SQL que la query de `Resolve Business` devuelve eso y no los defaults legacy, y se ejecutó el **código real del nodo** `activation schedule` (descargado del workflow ya desplegado) sobre 6 casos: dentro de rango, fuera de rango el mismo día, día deshabilitado, día normal, fin de semana y bot apagado. Los 6 correctos. El horario de prueba se borró: ambos negocios quedan sin restricción, como estaban.

Los otros dos pendientes (prueba en vivo del kill switch, verificación de Google Calendar/Gmail) se cierran con la confirmación de Dirección; no son verificables desde aquí.

## 25. Bug crítico: ninguna cita/reunión se confirmaba realmente desde el 2026-07-31 (2026-08-03)

El negocio reportó tres ejecuciones de n8n para revisar (`335`, `339`, `351` de `reuniones`) y que en la `351`
"EXTRACT_CONFIRMATION_TEMPLATE no detectó el mensaje". Al auditar las tres: `335` y `339` están correctos
(`339` es de hecho una prueba en vivo real del horario por día que confirma que la sección 24 funciona en
producción). El problema real, mucho más serio de lo que la descripción sugería: **desde que se reconstruyó
la sección de IA para usar la clave de OpenAI por negocio (2026-07-31, `N8N_WORKFLOW.md §11`), el bot le dice
a todo cliente que su cita/reunión quedó registrada — pero nunca se crea el evento de Calendar ni se guarda
en base de datos**, en ninguno de los dos workflows.

**Causa raíz**: `BOT_SAVE_MEMORY` (el nodo nuevo que reemplazó al guardado de memoria de LangChain en esa
reconstrucción) guarda cada turno como `{"type":"ai","data":{"content":"..."}}` — el texto vive un nivel más
abajo que antes. El nodo que arma el prompt (`BOT_BUILD_REQUEST`) ya se había actualizado para leer ese
formato nuevo; pero **dos nodos aparte, que leen `n8n_chat_histories` por su cuenta** para detectar cuándo el
bot acaba de confirmar algo (`EXTRACT_CONFIRMATION_TEMPLATE` para citas/reuniones nuevas,
`EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL` para cancelaciones) se quedaron leyendo el formato viejo. Como
nunca encuentran el texto, la detección siempre falla y la rama que crea el evento y guarda el registro nunca
se ejecuta — sin ningún error visible, porque esa rama simplemente no tiene nada conectado del otro lado.

**Alcance real**: solo "Test 1" y "Test 2" tienen Chatwoot activado hoy — ningún negocio real ha intentado
agendar nada desde el 31 de julio, así que no hay ningún cliente real afectado. El caso que destapó el bug
(Juan Gomez, viernes 07/08 10:00) fue una prueba interna en Test 2.

**Fix**: se agregó `message.data?.content` como primera opción en ambos nodos, en ambos workflows — el mismo
patrón que `BOT_BUILD_REQUEST` ya usaba, no uno inventado. Aplicado por API con el protocolo de siempre
(respaldo, `citas` primero, verificación por `GET`), pero esta vez con una barra más alta: se comparó **cada
nodo no tocado, byte a byte**, contra el respaldo — no solo el conteo. Antes de aplicar nada, se descargó el
input real de la ejecución `351` y se corrió el código roto y el parcheado contra ese mismo dato: el original
da `has_confirmation_block: false` y todo `null`; el parcheado da `true`, `pipeline_stage: agenda_cita`,
nombre/correo/fechas extraídos correctamente y las 10 validaciones en `true`. Detalle completo con la tabla
comparativa en `N8N_WORKFLOW.md §12`.

**Verificado en vivo** en la ejecución `414` — ver §29.

### Tercera víctima del mismo bug: todos los leads se etiquetaban igual

El negocio reportó además que `PIPELINE_STAGE_MATCHER` "no está categorizando bien". Medido por SQL: **el
100% de los mensajes tenía `pipeline_stage = solicita_informacion`**, incluida la confirmación de reunión y
los saludos de bienvenida. El embudo del dashboard y las etiquetas de Chatwoot mostraban a todos los leads en
la misma etapa.

Misma causa raíz que arriba, en un tercer sitio. El nodo de n8n solo ejecuta código que viene de la base
(`bre.matcher_versions.matcher_code`), generado por `buildMatcherCode()` en `onboarding-bre-api`. Ese código
armaba el transcript leyendo `messageObject.content`; con el formato nuevo el contenido salía vacío, el
`continue` descartaba todos los mensajes y **todo caía en el fallback**.

Corregido el generador y parcheadas las 2 filas ya existentes (Test 1 y Test 2, ambas `candidate`, respaldo
en `bre._matcher_backup_20260803`). Verificado reproduciendo el matcher contra los 13 mensajes reales:
bienvenidas → `bienvenida`, interés → `interesado`, mostrar sedes → `interesado`, pedir datos → `interesado`,
confirmación de reunión → `cita_agendada`, y las preguntas filtro ad-hoc siguen en `solicita_informacion`,
que es lo correcto. 11 de 13 hacen match con plantilla concreta; los otros 2 son texto libre del modelo.

**Además, alineación con la clasificación oficial de ese momento** (documento "variables prompt universales",
hoy inexistente en el repo):
`PLANTILLA_CIUDADES`, `PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA` y `PLANTILLA_UBICACIONES_CON_CIUDAD` pasan de
`solicita_informacion` a **`interesado`**. Estaban en la otra etapa por una interpretación propia del matcher
("listar sedes todavía no es interés"), documentada en un comentario del código; la especificación las lista
explícitamente en `interesado`, así que manda la especificación. Tests actualizados en consecuencia.

**Revertido el 2026-08-24**: estas tres plantillas volvieron a `solicita_informacion` — la clasificación
oficial vigente es ahora `docs/ajustes/DEFINICION_OPERATIVA_SQL_v1.0.md` (reemplaza desde el 2026-08-25 a
`PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md`), que las lista explícitamente como plantillas que NO deben
activar `interesado` (son navegación/listado de ubicación, no una acción hacia agendar). Detalle técnico
completo del ajuste en `docs/ajustes/PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md`.

Los 13 mensajes históricos conservan su etiqueta vieja a propósito: sus conversaciones ya tienen aplicada la
etiqueta correspondiente en Chatwoot y reescribir solo un lado dejaría ambos sistemas en desacuerdo.

## 26. Zonas horarias en reuniones: evento 7 horas corrido y correo con la hora del negocio (2026-08-03)

Con el bug de §25 corregido, la ejecución `380` de `reuniones` ya crea el evento, manda el correo y guarda el
registro. Al revisarla con un negocio en **Europe/Madrid** y un solicitante en **Quito** (7 h de diferencia)
aparecieron dos errores de zona horaria distintos — el negocio los intuyó y tenía razón.

**Lo que sí estaba bien**: la confirmación extrae correctamente las dos horas (10:00 Quito / 17:00 negocio), y
el enlace de Meet es el mismo en el evento de Calendar, en el correo y en `scheduled_appointments` — no hay
riesgo de salas distintas.

**Error 1 — la zona del negocio salía de la tabla equivocada.** `getBusinessTimezone()` leía
`bre.service_hours.timezone` (la del *horario de atención del bot*) en vez de `bre.agenda_configs.timezone`
(la del negocio); `Resolve Business` ni siquiera traía esta última. Con Test 2 en `Europe/Madrid` el flujo
resolvía `America/Guayaquil`, así que el evento se creaba como "17:00 en Guayaquil": **7 horas corrido**, y
para el negocio caía al día siguiente. Corregido añadiendo el join a `agenda_configs` y publicando
`business_timezone` por `Variables`.

**Error 2 — el correo al cliente llevaba la hora del negocio.** `Meeting Email` usaba `appointment_time`
(valor del negocio), así que el cliente de Quito que pidió las 10:00 recibía "Hora: 17:00", sin etiqueta de
zona. Ahora usa `hora_usuario` con la etiqueta de su ciudad/país: "10:00 (hora de Quito, Ecuador)". El evento
sigue creándose en la zona del negocio, que es su agenda.

Aplicado por API con respaldo previo y verificación byte a byte de los 146 nodos no tocados. Validado por SQL
que la query nueva resuelve `Europe/Madrid` para Test 2 y no altera Test 1, y recalculado el instante real del
evento de la ejecución `380` con ambas zonas para medir el desfase. Detalle en `N8N_WORKFLOW.md` §13.

~~**Gap abierto**: `requester_timezone` se sigue guardando `null`.~~ **Cerrado en §27** y verificado en vivo
en §29.

## 27. `requester_timezone` deducido y aviso por correo al negocio (2026-08-03)

Cierra el gap de §26 y añade una pieza que faltaba en el flujo de reuniones.

**`requester_timezone` ya no se guarda `null`.** La plantilla que pide ciudad y país al cliente existía
justamente para esto, pero el dato se descartaba. Ahora se deduce con la **misma tabla ciudad→zona que
`supabase/functions/_shared/timezone.ts`** (si se agrega un país allá, hay que agregarlo también en el nodo),
y si la ciudad no está en la tabla se cae a un respaldo que calcula el desfase entre la hora del cliente y la
del negocio y devuelve una zona de offset fijo — no conoce horario de verano, pero deja la hora del cliente
correcta para esa reunión en vez de perderla.

**`appointment_timezone` también se guardaba `null`** y ahora lleva la zona del negocio, que es en la que se
guarda `appointment_time`. Sin eso, nadie podía saber a qué instante real correspondía la hora almacenada.

Con las dos zonas en la fila, `Bring records of all appointments...` y `RENDER_PROMPT_FROM_DB` pueden
responderle al cliente **en su propia hora** aunque la base guarde la del negocio — que es exactamente lo que
las variables `LISTA_MIS_REUNIONES_CONSULTA` y `REUNIONES_AGENDADAS` ya sabían hacer pero no podían por falta
del dato.

**Correo de aviso al negocio**: dos nodos nuevos encadenados tras el correo del cliente. Va **en la hora del
negocio** (con la zona explícita) e incluye como dato secundario la hora local del cliente, más nombre,
correo, motivo y enlace de Meet. Se envía desde el propio Gmail del negocio, al correo que configuró en
Ajustes → Notificaciones (o al Gmail conectado si no configuró ninguno), y respeta el flag
`notify_appointments`.

Verificado ejecutando el nodo **ya desplegado** contra el mensaje real de la ejecución `380`: Quito resuelve
`America/Guayaquil`, y otras 5 ciudades de prueba resuelven su zona correcta; una ciudad fuera de tabla cae al
respaldo. La comprobación que importa: la hora del negocio (17:00 Madrid) y la del cliente (10:00 Guayaquil)
describen **el mismo instante** (`2026-08-07T15:00:00Z`). Detalle en `N8N_WORKFLOW.md` §14.

## 28. El evento de Calendar dependía de cómo el modelo escribiera la fecha (2026-08-03)

Ejecución `409`: todo lo corregido en §25-§27 funcionó (confirmación detectada, `Europe/Madrid` y
`America/Guayaquil` resueltas), pero `Create an event` devolvió **400** de Google.

Causa: `start_event` salía del texto redactado por el modelo, que esta vez escribió `2026-08-07 16:00` —con
espacio y sin segundos— en vez de `2026-08-07T16:00:00`. El normalizador solo reconocía el ISO ya perfecto y
devolvía cualquier otra forma tal cual, así que Google recibía algo que no es RFC3339. Comparación entre
ejecuciones: `380` con ISO correcto creó el evento; `409` con el mismo código y otro formato falló.

**El problema real no era el formato sino la dependencia**: que se cree o no la reunión no puede depender de
cómo un LLM decida escribir una fecha. Ahora `start_event`/`end_event` se construyen de forma determinista
desde `fecha_negocio` + `hora_negocio` (ya normalizados por `cleanDate`/`cleanTime`), con la duración deducida
del texto cuando es parseable y 30 minutos por defecto. El ISO del modelo queda solo como respaldo.
`Create an event` además valida el formato y lanza un error legible en español en vez del `AxiosError 400`
opaco.

Verificado ejecutando el nodo ya desplegado contra los mensajes reales de ambas ejecuciones: la que fallaba
produce `2026-08-07T16:00:00` y la que funcionaba queda byte a byte igual — sin regresión. Detalle en
`N8N_WORKFLOW.md` §15.

## 29. Agendamiento de reuniones verificado de punta a punta (2026-08-03)

Cierra §25 a §28. Reunión real agendada con el escenario más exigente: **negocio en `Europe/Madrid`,
solicitante en Quito**, 7 horas de diferencia. Ejecución `414`: `success`, 58 nodos, sin errores.

**El evento cae en el instante correcto.** `2026-08-07T14:00:00Z`, que es simultáneamente las **09:00 en
Quito** (lo que pidió el cliente) y las **16:00 en Madrid** (la hora del negocio). Antes quedaba 7 horas
corrido, y para el negocio incluso al día siguiente.

**Cada correo en su hora.** El del cliente dice `09:00 (hora de Quito, Ecuador)`; el del negocio dice
`16:00 (Europe/Madrid)` e incluye la hora del cliente como dato secundario, más nombre, correo, motivo y el
botón de Meet. Los dos enviados desde el Gmail del propio negocio.

**La fila guarda las tres zonas**: `appointment_timezone` y `business_timezone` en `Europe/Madrid`,
`requester_timezone` en `America/Guayaquil`. Las tres estaban mal o en `null` antes. Con esto,
`Bring records of all appointments...` y `RENDER_PROMPT_FROM_DB` pueden responderle al cliente en su hora
aunque la base guarde la del negocio.

**Un solo enlace de Meet** en los cuatro sitios: evento de Calendar, correo del cliente, correo del negocio y
base de datos.

**Limpieza**: se borraron el evento y la fila de la prueba fallida anterior (ejecución `380`), que tenían la
hora equivocada y las zonas sin poblar. Las credenciales de Google del negocio se leyeron dentro del script
vía `rpc/get_organization_secret` y nunca se imprimieron — patrón a repetir en cualquier limpieza futura.

### Los 7 fallos que se cerraron en el día

| # | Síntoma | Causa raíz |
|---|---|---|
| 1 | El bot confirmaba la reunión pero no se creaba nada | Formato de memoria cambiado el 2026-07-31, lector sin actualizar |
| 2 | Todos los leads con la misma etiqueta | Mismo bug, en el matcher generado que vive en la base |
| 3 | Evento 7 h corrido | La zona del negocio salía de `service_hours` en vez de `agenda_configs` |
| 4 | Correo al cliente con la hora del negocio | Usaba `appointment_time` en vez de la hora del solicitante |
| 5 | `requester_timezone` / `appointment_timezone` en `null` | Nunca se deducían ni se guardaban |
| 6 | El negocio no se enteraba de sus reuniones | No existía el correo de aviso |
| 7 | 400 de Google al crear el evento | La fecha dependía de cómo la redactara el modelo |

Los tres primeros compartían origen: **un cambio de formato en `n8n_chat_histories.message` rompió en
silencio a tres consumidores distintos**, repartidos entre nodos de n8n y código generado almacenado en la
base. Ninguno lanzó excepción: todos degradan a "no detecté nada". Antes de volver a tocar la forma de esa
columna, buscar **todos** los lectores, no solo los del repo.

Detalle técnico completo en `N8N_WORKFLOW.md` §12–§16.

---

## 30. Diferenciación free trial vs pagado, módulo Integraciones y panel de conversación (2026-08-04)

Tres bloques de trabajo del mismo día. El detalle de producto está en
`docs/business/SL-PMO-011_Diferenciacion_Free_Trial_vs_Pagado_v1.0.md`; el técnico, en
`docs/integraciones/CANALES_DE_CHATWOOT.md` y `docs/conversaciones/PANEL_DE_CONVERSACION.md`.

### 30.1 Fuente de verdad única del tier

`public.organization_plan_tier(organization_id) → 'trial' | 'paid'` (migración
`20260804120000_plan_tier_and_channels.sql`). Default `'paid'`: una organización sin fila de prueba y sin
suscripción viva **nunca** se degrada por accidente. La consultan el frontend
(`AuthContext.planTier`, view-as aware), `organization-integrations-api`, `onboarding-bre-api`,
`chatwoot-proxy` y los dos workflows de n8n (por conexión Postgres directa, de ahí la rama
`auth.role() is null` en el guard).

Cinco superficies distinguen a una prueba de un plan pagado. **El onboarding y el prompt generado son
idénticos en ambos** — decisión deliberada para no tocar `onboarding-bre-api`.

### 30.2 Módulo Integraciones (`/integraciones`)

**Actualizado 2026-08-12 (SL-PMO-013): seis canales.** Manual completo en
`docs/integraciones/CANALES_DE_CHATWOOT.md`.

| Canal | Conexión | Plan |
|---|---|---|
| WhatsApp | Autoservicio (credenciales Meta Cloud API del negocio) | Solo pago |
| Telegram | Autoservicio (token de BotFather) | Prueba (tope 1) y pago |
| Sitio web | Autoservicio (URL → snippet) | Solo pago |
| Facebook / Instagram / TikTok | **Asistida**: el negocio la solicita, Simplia la conecta | Solo pago |

**Por qué tres son asistidos.** Verificado contra el código fuente de Chatwoot
(`Api::V1::Accounts::InboxesController` + `routes.rb`): `POST /inboxes` solo acepta `web_widget`, `api`,
`email`, `line`, `telegram`, `whatsapp` y `sms`. Facebook, Instagram y TikTok se dan de alta con un
handshake OAuth que ejecuta **el propio Chatwoot con su App de Meta**, y el login de Facebook solo
funciona desde los dominios de esa app. Se descartó una Meta App propia: además del App Review de Meta,
`SL-PMO-008` ya advierte que una sola app compartida es un **punto único de falla regulatorio para todos
los clientes**. La solicitud es un ticket de soporte de los que ya existen (`module = "integraciones:<slug>"`).

**Se listan TODOS los inboxes, no una lista blanca.** Arregla que el inbox de WhatsApp que Simplia
provisiona a mano fuera **invisible** para el negocio, y hace que un canal nuevo de Chatwoot aparezca sin
esperar un despliegue (un `Channel::X` desconocido cae en «Otros canales»).

**Salud por canal sin infraestructura nueva**: proveedor (`provider_status_components`, ya sincronizado),
inbox (`reauthorization_required`) y actividad real (último mensaje entrante de `cw.messages`). La regla
de frescura de 15 min solo descarta la señal del proveedor; sin evidencia, «Sin verificar», nunca
«Operativo» por defecto. Dos trampas encontradas verificando en vivo: el componente `Website` de Chatwoot
es su web corporativa y **no** el widget del negocio (el bueno es `Live-Chat Widget`), y TikTok no tiene
componente, así que su estado es honestamente nulo.

`DELETE /api/v1/accounts/{id}/inboxes/{id}` **no** está en la documentación pública de Chatwoot pero sí
existe (misma verificación): encola un `DeleteObjectJob`. `public.organization_channels` registra solo
**qué inbox creó el negocio desde aquí** — nada de nombre, URL ni token, porque Chatwoot es la fuente de
verdad y se lista en vivo. Eso es lo que impide que `delete_channel`/`reconnect_channel` apunten al inbox
de WhatsApp que Simplia provisiona a mano, y hace que el cupo de la prueba no lo consuma.

Hallazgo que ahorró trabajo: `src/domain/lead/channel.ts` **ya** mapeaba `telegram`, `web_widget`,
`whatsapp`, `instagram`, `facebook` y `tiktok`, y las 4 Edge Functions de sync tienen la misma tabla —
cero trabajo de mapeo para que las conversaciones nuevas aparezcan con su canal correcto.

### 30.3 Panel de conversación

El diálogo "Historial de: …" pasó de solo lectura a panel de atención real en las **tres** pestañas que lo
muestran (Conversaciones, Seguimiento, Calidad): responder al lead, cambiar su estado y el checkbox
**"Seguimiento manual"**.

Ese checkbox **no es un mecanismo nuevo**: escribe el contact attribute `agente`, que los dos workflows de
n8n ya evaluaban en el nodo IF `Agent?` para decidir si el bot responde. Exponerlo requirió **cero cambios
en n8n** (ver `N8N_WORKFLOW.md §18`, que documenta por qué ese nodo no se debe borrar).

Se respeta la **ventana de 24 h de WhatsApp** (regla de Meta) con contador en vivo; Telegram y sitio web no
la tienen y ahí nunca se bloquea. Lógica pura en `src/domain/conversation/messaging.ts` + tests.

**Hueco de seguridad corregido**: `chatwoot-proxy` es un passthrough genérico **sin allowlist de rutas**.
El candado de UI no bastaba — un usuario en prueba podía hacer el `POST` a mano desde devtools. El bloqueo
real es un 403 server-side sobre `POST /conversations/{id}/messages`. Se dejaron intactas a propósito las
escrituras que ya existían (`/labels`, `/custom_attributes`, `PUT /contacts/:id`).

**Consecuencia de facturación que hay que tener presente**: `count_whatsapp_messages` cuenta todo saliente
no privado de WhatsApp, así que las respuestas humanas **consumen cuota del plan igual que las del bot**.
El composer lo advierte en pantalla.

---

## 31. Incidente: la configuración del embudo y del flujo humano estaba vacía para todos los negocios (post-mortem, 2026-08-04)

Post-mortem completo en `docs/conversaciones/ESTANDAR_EMBUDO_Y_FLUJO_HUMANO.md`.

### Qué pasó

En `cw.dashboard_tag_settings`, **todos** los arrays activos estaban guardados como `[]` y los dos destinos
de etiqueta como `""`, para todos los negocios. Los valores útiles vivían solo en `autoTagGroups`, que es el
payload de **sugerencias** que escribe `cw.refresh_dashboard_discovery` y que nada promueve a configuración
activa.

`normalizeTagArray` solo caía al default cuando el valor **no era un array**, y `[]` sí lo es. Es decir:
**`DEFAULT_TAG_CONFIG` no se aplicaba nunca, a ningún negocio.**

| Superficie | Efecto |
|---|---|
| Estrategia / Embudo | No clasificaba ningún lead (sin `sqlTags`/`appointmentTags`/`saleTags`/`unqualifiedTags`) |
| Seguimiento | Ambas colas vacías con "Sin estados configurados", aunque hubiera leads con `seguimiento_humano` |
| Calidad | Sin `scoreAppointmentLabels` |
| Cita/venta manual | Sin campos → el formulario no abría; y con destino `""` guardaba `nextLabels: [""]`, es decir **escribía los datos del lead pero no cambiaba el estado**, sin error |

Ninguno lanzaba error. El síntoma —pantallas vacías— es indistinguible del estado normal de una cuenta
nueva, y por eso sobrevivió sin detectarse.

### Por qué se destapó ahora

El hueco era **latente**: un admin del negocio podía abrir "Configurar flujo humano" y rellenarlo a mano. Al
ocultar ese panel el mismo día (los tres paneles de configuración pasaron a ser `isAdminViewingAs` only),
pasó de latente a **bloqueante**: ya no quedaba ningún camino para arreglarlo desde el producto.

### Corrección

`normalizeStructuralTagArray`: para las listas **estructurales** del producto, un `[]` significa "nunca se
configuró" y cae al estándar. Igual para `""` en las etiquetas destino. Se dejaron con el comportamiento
anterior, a propósito, las listas donde vaciar **sí** es una elección legítima del usuario
(`excelExportFields`, `reportColumnFields`). Una configuración explícita no vacía nunca se pisa.

Regresión fijada en `tests/domain/humanFlowDefaults.test.mjs`, que reproduce la **forma literal** de la fila
de producción.

### Bug de multi-tenencia corregido en el camino

`DashboardDataContext` llamaba a `loadTagSettings()`/`saveTagSettings()` **sin pasar el account id**, y el
repositorio tiene `accountId = 0` por defecto. Como `cw.dashboard_tag_settings` está keyed por `account_id`,
en cuanto alguien guardara desde el diálogo del embudo **todas las organizaciones habrían compartido y
sobrescrito la misma fila `account_id = 0`** — la misma corrupción ya corregida para Meta Ads/CAPI.
Confirmado por SQL que nadie había llegado a guardar. Corregido con
`getChatwootAccountId()`/`requireChatwootAccountId()`.

### Otros dos fallos silenciosos cerrados el mismo día

1. **`supabase.rpc(...).catch(...)` en `_shared/meta-secrets.ts`.** El `PostgrestBuilder` que devuelve
   `.rpc()` implementa `PromiseLike.then()` pero **no** `.catch()` (verificado en el código de
   `postgrest-js`), así que lanzaba `"X.catch is not a function"` de forma síncrona. Se disparaba siempre
   que el token de Meta existía solo en la columna legacy y no en el Vault — es decir, siempre. Meta Ads
   llevaba días devolviendo 500 en cada carga. Corregido con `try/catch` sobre un `await` normal.
2. **`test_event_code` aplicado a eventos reales.** `meta-capi` añadía el código guardado en la config a
   **todos** los eventos, no solo a las pruebas: un negocio que lo pegó una vez para usar "Probar test"
   dejaba **todas sus conversiones reales entrando al Test Events Tool de Meta** en vez de contar como
   conversiones de producción, en silencio y para siempre. Ahora solo lo lleva un evento con
   `eventKind === "test"`.

## 32. Puesta al día del repositorio: historial de migraciones reconciliado (2026-08-04)

Cierre de la sesión: dejar el proyecto al día, sin trabajo colgando y sin trampas para el siguiente que toque
producción.

### 30.1 El trabajo llevaba días desplegado a mano pero sin commitear

77 archivos (SL-PMO-010, SL-PMO-011, panel de conversación, estándar de embudo) vivían solo en el árbol de
trabajo. **Cloudflare reconstruye producción desde el código commiteado en cada push**, así que cada push
revertía lo que se había subido a mano — una corrección desplegada a las 20:47 la borró el rebuild que disparó
el push de las 20:49. Todo commiteado y verificado en vivo: los bundles servidos son **byte a byte idénticos**
al build local.

### 30.2 El historial de migraciones era una mina

Aplicar migraciones con la herramienta **MCP** de Supabase las registra con una versión generada por ella
(`20260803172103`) en vez de la del fichero. Resultado: el fichero seguía figurando como "no aplicado" aunque
su SQL ya había corrido. La deriva llegó a **31 ficheros locales sin registrar**, lo que convertía
`supabase db push` en un arma cargada: habría intentado reaplicar 31 migraciones ya aplicadas.

**No se reparó a ciegas.** Se verificó cada una contra el esquema vivo:

| Método | Migraciones |
|---|---|
| Objetos extraídos del SQL (tablas, funciones, columnas) y comprobados en `information_schema` | 19 |
| Comprobación específica (constraints que aceptan claves nuevas, cron jobs, datos sembrados) | 12 |
| **Dudosas** | **0** |

Solo entonces se ejecutó `supabase migration repair --status applied`. `migration list` pasó de 31 pendientes
a **0**.

Las **29 entradas remotas sin fichero se conservan a propósito**: son las versiones que generó el MCP para ese
mismo SQL. No bloquean `db push` y son el registro histórico de lo que realmente corrió.

> **Regla para el futuro**: si algo debe quedar en un fichero de migración, aplicarlo con `supabase db push`,
> no con el `apply_migration` del MCP. Si no, la deriva vuelve.

### 30.3 Limpieza

- `tmp/` y `artifacts/` (89 renders intermedios de la generación de documentos) pasan a `.gitignore`: se
  regeneran desde su script y solo ensuciaban `git status`.
- `docs/README.md` indexa ya `Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md`, que faltaba.
- Edge Functions redesplegadas para que producción corra exactamente lo commiteado.

### 30.4 Deuda conocida que queda abierta (a propósito)

- ~~**`npm run typecheck:functions:full`** reporta ~440 errores preexistentes.~~ **Resuelto el 2026-08-04, ver §31.**
- **`bre._matcher_backup_20260803`**: respaldo del matcher previo al arreglo de §25. Se conserva mientras se
  valida en producción; se puede borrar cuando el matcher lleve un tiempo estable.


## 33. Tipado real de las Edge Functions y trinquete en el gate (2026-08-04)

`deno check` reportaba **420 errores** en las Edge Functions, así que nunca se pudo meter en el gate. El gate
usaba solo `deno lint` con `no-undef`, que atrapa identificadores inexistentes pero no comprueba tipos.

**La causa era una sola**: el cliente de `supabase-js` se creaba sin los tipos de la base, así que cada
payload de insert/update era `never` y no se comprobaba nada. El 96% de los errores venía de ahí.

### 31.1 Cómo se resolvió

1. **Tipos generados**: `supabase/functions/_shared/database.types.ts` (7.9k líneas, esquemas `public`, `bre`
   y `cw`), commiteado a propósito para que el gate sea reproducible sin acceso a la base.
2. **Enhebrado**: `createClient<Database>` y `ReturnType<typeof createClient<Database>>` en las 19 funciones y
   en los helpers compartidos. Un helper importaba `supabase-js` por `npm:` en vez de `esm.sh`, lo que creaba
   **dos copias incompatibles del mismo tipo**; unificado.
3. **Dos helpers nuevos**, para no sembrar `as` por todos lados:
   - `_shared/db-typing.ts`: `toJson` (columnas `jsonb`), `asInsert<T>` (límite de confianza explícito y
     buscable para payloads construidos desde datos externos ya validados) y alias `PublicInsert` /
     `PublicUpdate` / `CwInsert` / `BreInsert`.
   - `_shared/encoding.ts`: `encodeUtf8`, porque `TextEncoder` devuelve `Uint8Array<ArrayBufferLike>` y
     `crypto.subtle` pide `ArrayBufferView<ArrayBuffer>` desde TS 5.7.

### 31.2 Defectos reales que destapó

No fue solo ruido de tipos:

- Varios resultados de `.single()` se leían **sin comprobar null**. El bucle previo lanzaba si había error, así
  que en la práctica no fallaba, pero el invariante era implícito: ahora está escrito con `assert()` **en el
  origen** (`loadBotSettingsData`), así que todos los consumidores reciben el tipo ya sin null.
- `send-scheduled-reports` declaraba `id: string | number` para una columna uuid, y `automated_report_id` sin
  el `| null` que sí tiene la base.
- `fetchCommercialAuditEvents` devolvía `any[] | null` hacia un parámetro que esperaba objetos.

### 31.3 El trinquete

`scripts/typecheck-functions.mjs`, ya dentro de `npm run check`:

- `deno check` **completo** sobre las **17 de 19** funciones limpias. Si alguna se ensucia, el gate falla.
- Las 2 con deuda (`payments-onboarding-api` 92, `billing-email-webhook` 27) están en `PENDIENTES` con su
  cifra actual: solo informan, **pero el gate también falla si esa cifra crece**. La deuda solo puede encoger.
- Al limpiar una, se quita de la lista y queda protegida para siempre.

Probado que detecta regresiones de verdad: se introdujo a propósito un `.eq("columna_que_no_existe", 1)` en
`support-api` y el gate falló; al revertirlo, verde.

Las 19 funciones se redesplegaron y responden correctamente en producción (401/400 sin sesión, ni un 500).

> **Regenerar `database.types.ts`** cuando una migración cambie una tabla que toquen las funciones:
> `npx supabase gen types typescript --linked --schema public --schema bre --schema cw > supabase/functions/_shared/database.types.ts`

## 34. Reorganización de navegación cliente y portal interno (2026-08-05)

Cambio exclusivamente de frontend/documentación: no añade migraciones, RLS, Edge Functions ni cambios de n8n.

- Sidebar cliente, en orden fijo: **Dashboard, Ayuda, Ajustes, Asistente de Ventas, Integraciones, Campañas**. Los tres últimos son administrativos; Facturación, Equipo y Elegir plan dejaron de ser ítems principales.
- Ajustes pasó de estado local a subrutas: `/ajustes/cuenta`, `/ajustes/notificaciones`, `/ajustes/elegir-plan`, `/ajustes/facturacion`, `/ajustes/equipo`. Trial/pago pendiente/revisión muestra Elegir plan y oculta Facturación/Equipo; pagado hace lo contrario. Suspensión/cancelación conserva Facturación. View-as usa el tier efectivo del negocio.
- `/ajustes` abre Cuenta normalmente y Elegir plan durante `payment_due`/`payment_review`; durante suspensión/cancelación abre Facturación. Las rutas legacy `/facturacion`, `/team`, `/activar-plan` y `/ajustes/bot` conservan `search`/`hash` al redirigir. El retorno recurrente de PayPhone se limpia en `/ajustes/facturacion`.
- El antiguo módulo `Ajustes → Bot` se extrajo a `src/features/sales-assistant/` y a `/asistente-de-ventas`. La UX visible usa **Asistente de Ventas/asistente**; los contratos (`get_bot_settings`, Vault, n8n, BotFather/tokens y `Simplia Leads - Bot`) conservan nombres técnicos.
- Portal `/admin`: `AdminPortalTab = companies | finance | support | operations`; Empresas contiene Suscripciones/Activaciones/Facturas, Finanzas contiene Planes/Métricas. Métricas es un placeholder “Próximamente” que no consulta ni inventa datos. Los tres enlaces cruzados del detalle de Suscripciones conservan el filtro de empresa.
- Pruebas: `tests/features/navigationReorganization.test.mjs` fija orden, permisos/estados, view-as, redirects, PayPhone, jerarquía admin y rebranding visible.

## 35. Datos del negocio y editor legible de plantillas (2026-08-05)

- “Configuración del asistente” tiene nueve módulos. La primera pestaña, **Datos del negocio**, permite editar Ticket promedio, LTV, CAC y Modelo de negocio con el mismo contrato puro y validaciones del onboarding.
- Fuente de verdad: `bre.section_answers` (`internal_data/payload`). Ajustes hace upsert directo, sin llamar `save_internal_data`, sin invalidar `completion_payload` y sin cambiar `status`/`current_step`. Guardar crea un candidate; n8n solo recibe el cambio después de Publicar.
- Los valores comerciales no se duplican en `input_snapshot` ni `audit_logs`; el audit registra únicamente los nombres de campos actualizados.
- El API entrega `templates[].content` con saltos reales. Al guardar canonicaliza a `\\n` + LF, admite overrides legacy/CRLF, conserva líneas vacías y evita doble codificación. El historial aplica el mismo formato solo a `templates_block`.
- No requiere migración, RLS, Python ni cambios de workflow n8n.

---

## 36. Módulo Campañas de seguimiento + manejador de errores común de n8n (2026-08-05/06)

Manual completo: [`docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md`](docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md). Detalle de n8n:
`N8N_WORKFLOW.md` §19.

### 36.1 Campañas Activas de Seguimiento (`/campanas`)

Cuando un lead deja de responder: dos recordatorios configurables (20 min / 3 h por defecto) y luego un
**traspaso** (16 h) que no manda nada — solo aplica la etiqueta `seguimiento_humano` y mueve
`pipeline_stage`. El reloj corre desde el **último mensaje del lead**, nunca del bot.

Regla de arquitectura que no debe revertirse: **Postgres decide a quién escribir, n8n solo envía.**
`public.claim_due_followups(p_limit)` (migración `20260805120000`) devuelve solo lo que vence en ese tick,
ya resuelto con la URL de Chatwoot del negocio, el token del vault y el texto del mensaje, y lo **reclama**
en el mismo paso. El flujo legado recorría cada conversación viva una por una (`splitInBatches` de 1); a
500 negocios eso son ~50k ítems por tick de 5 minutos, es decir ejecuciones solapándose para siempre. La
entrega a-lo-sumo-una-vez no depende de que una ejecución sea única: es un `INSERT ... ON CONFLICT DO
NOTHING` contra el índice único de `n8n_followups_sent`, así que el sistema escala corriendo *más*
ejecuciones concurrentes, no menos.

Plan gratuito bloqueado en tres sitios (`PlanLockedOverlay` en la UI, la RLS de escritura de
`organization_campaign_settings`, y otra vez dentro de `claim_due_followups`) — la de RLS es la real, porque
el negocio escribe esa tabla directo por PostgREST. Workflow `Follow-up Campaigns` (`ATNXwyxqaiQCwUWG`),
generado desde `scripts/n8n_followup_campaigns_workflow.mjs`, **verificado en vivo el 2026-08-05**:
recordatorios y traspaso dispararon en el primer tick tras su vencimiento, sin duplicados, y la conversación
salió sola de la campaña al pasar a `seguimiento_humano`.

Dos gotchas que costaron tiempo real, ambos ahora cubiertos por `npm run verify:n8n`: una expresión de n8n
escrita `=$('Nodo').item.json.campo` **sin** `{{ }}` se guarda como texto literal sin error de despliegue —
pasó con las URLs de Chatwoot, 8 horas en verde sin mandar nada porque el flujo liberaba cada reclamo como
`failed`; y `claim_due_followups` **no es de solo lectura** — ejecutarla a mano "para ver" reclama de verdad
y esa fila queda `claimed` para siempre si ningún workflow la cierra (inspeccionar dentro de
`begin; … rollback;`).

**Actualización 2026-09-02 — el workflow pasó a 16 nodos y `failed` cambió de alcance.** Una conversación
que una persona borra dentro de Chatwoot se reclamaba **cada 5 minutos** hasta agotar la ventana de gracia,
y otra vez con `step_2` y con el traspaso: el único camino de "no pude leerla" liberaba como `'failed'`, que
**borra** la fila justo para reintentar. Ahora `'failed'` es **solo para fallos transitorios** (5xx, red,
token rotado); un `404/410` va por el nodo nuevo `Conversation Deleted?`, escribe
`pipeline_stage = 'conversation_missing'` — que no está en el vocabulario de `eligible_stages`, así que la
conversación sale sola de la campaña — y cierra el reclamo como `'skipped'`. En SQL, `claim_due_followups`
además excluye las lápidas de `cw.conversation_source_tombstones` (migración `20260902120000`).
Post-mortem, decisiones y alternativas descartadas: `docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md` §8.ter.

### 36.2 Manejador de errores común de n8n

`Technical Support Simplia Leads` (`lwvhKbhFCKEPXJth`), generado desde
`scripts/n8n_technical_support_workflow.mjs`, es el **único** workflow de errores para todo n8n. Escribía en
`public."N8N_error_Logs"` — una tabla que no existe en el proyecto SaaS (pertenece a la instancia
single-tenant vieja) — así que nunca había registrado un solo error; ahora escribe `public.n8n_error_logs`.
`citas` y `reuniones` no tenían `settings.errorWorkflow` configurado hasta el 2026-08-05
(`scripts/n8n_set_error_workflow.mjs`): cuando el bot fallaba, no se enteraba nadie.

**La primera prueba real en producción (romper a propósito el nodo `activation schedule` de `reuniones`)
destapó dos fallos que el "Succeeded" verde de la ejecución tapaba** (ambos nodos llevan
`onError: continueRegularOutput`):

1. `Notify by Email` apuntaba a la credencial de Gmail `7Se3B6PKG2BmiMxM`, **borrada en n8n**
   (`Credential ... does not exist`) — el correo nunca salía. Corregido a `cP4ocxbIzELoCphX`, la misma que
   usan los otros dos workflows de errores.
2. `Log Error` chocaba con el CHECK `n8n_error_logs_tenant_linkage_required`, que exigía
   `organization_id`/`bre_project_id` en toda fila — pero un error de sintaxis en un nodo o un cron que no
   arranca es un fallo de **plataforma**, sin negocio asociado. El CHECK ahora acepta ambas columnas o
   ninguna, nunca una sola. Corregirlo cerró de paso una fuga de RLS: la policy vieja dejaba leer cualquier
   fila sin organización a cualquier usuario autenticado, y esas filas son justo las internas de Simplia
   (trazas, nombres de nodo, payload de ejecución).

Reverificado end-to-end el 2026-08-06 con un workflow desechable que falla a propósito (creado, activado,
comprobado y borrado): fila registrada, correo real enviado, WhatsApp aceptado.

### 36.3 Destinatarios de alertas administrables desde `/admin` (2026-08-06)

Antes fijos dentro de los nodos del workflow. Ahora en `public.n8n_alert_recipients` (migración
`20260806030000`), administrados desde `/admin` → Operación → "Avisos de errores de n8n"
(`N8nAlertRecipientsCard`). RLS solo `platform_admin`: es una lista de Simplia, no del negocio, porque un
error de plataforma trae trazas y payload de ejecución. El workflow los lee con
`public.n8n_alert_targets()` (correos unidos por coma para el nodo de Gmail, teléfonos como array; el nodo
`Fan Out WhatsApp Recipients` reparte los teléfonos en un ítem por número). Con la lista vacía o todos
pausados, tanto la función SQL como el propio workflow caen a los destinatarios por defecto — nunca se queda
mudo. El resumen de WhatsApp no repite los correos completos (ilegible con varios): nombra el primero y
cuenta el resto, `correo@x.com (y 3 más)`; el correo con el detalle completo sigue llegando a todos.

Gotcha en la propia UI: la tarjeta se insertó primero *después* de los `return` tempranos de
`OperationsTab` para el monitor de proveedores (carga/error), así que si Chatwoot se caía no había forma de
configurar a quién avisar — justo la dependencia al revés. Corregido: se renderiza en los tres caminos y
sube al principio de la pestaña.

## 37. Rediseño del recorrido público (2026-08-06)

- Nuevo sistema visual compartido en `src/shared/ui/public-access/PublicAccessShell.tsx` y estilos
  `public-access-*` de `src/index.css`. Está encapsulado para no modificar dashboard ni correos.
- `/login` replica la composición hero + tarjeta: beneficios comerciales, formulario actual, CTA pagado
  **Crear cuenta** → `/checkout` y CTA separado **Crear tu prueba gratuita** → `/register`. El teaser se
  llama “Prueba SimpliaLeads Gratis” y no contiene duración; la explicación de 5 días/120 horas permanece
  en Registro.
- Recuperación, nueva contraseña, checkout, consulta/estado de pago, registro y términos usan la misma
  identidad. Se conservaron rutas, handlers, validaciones, PayPhone, transferencia y el contrato legal.
- `tests/features/publicAccessUi.test.mjs` fija CTAs, duración, único enlace legal, rutas públicas y uso
  del tema compartido. No requiere migración, Edge Function ni cambios de n8n.
- **Corrección responsive/capas 2026-08-06:** el `::before` fixed del fondo se pintaba sobre todo
  contenido no posicionado; por eso Registro dejaba ver casi solo inputs `relative` y Checkout solo el
  resumen `sticky`. El root ahora crea un stacking context con `isolation: isolate` y el fondo usa
  `z-index: -1`. Barrido en 390×844, 1024×768 y 1440×900: las nueve rutas públicas sin overflow
  horizontal y con formularios largos accesibles mediante scroll vertical.

## 38. Rediseño integral Brand UI V2 (2026-08-06)

- Se unificaron recorrido público, app del cliente, dashboard, onboarding BRE y portal interno bajo un solo sistema semántico navy/violeta. Los shells comparten `BrandWordmark`, los encabezados usan `PageHeader` y los estados reutilizan `StatusBadge`/`EmptyState`.
- Se empaquetaron Montserrat, Inter y Barlow Condensed con `@fontsource`; ya no hay dependencia de Google Fonts. El favicon y la marca compacta usan el monograma `SL`.
- La navegación, formularios, tablas, tarjetas, diálogos, tabs y gráficos se migraron sin cambiar rutas, precios, permisos, validaciones, PayPhone, Supabase, n8n ni contratos de negocio.
- Las nueve vistas del dashboard conservan densidad operativa y colores semánticos, con una paleta de series basada en navy, violeta y lavanda. Las pestañas y tablas contienen su propio overflow para móvil.
- La guía canónica es `docs/brand/BRAND_UI_V2.md`. Las pruebas `brandUiV2`, `brandCustomerUi`, `brandDashboardUi` y `brandUiFinalAudit` fijan tokens, shells, rutas y ausencia de estilos antiguos.
- Los correos transaccionales, de autenticación y de n8n usan Brand V2 desde el cierre descrito en §40. La UI y los correos comparten tokens de marca, pero el HTML de correo conserva su implementación compatible con Gmail/Outlook (tablas, estilos inline y fuentes seguras).

## 39. Incidente: `ai_runs_purpose_check` bloqueaba el paso "Generar" del onboarding (2026-08-06)

**Síntoma.** Un negocio en configuración inicial se quedaba clavado en el paso 10 · Generar, con el
JSON crudo de Postgres en pantalla: `{"code":"23514", ... "violates check constraint
"ai_runs_purpose_check"}`, incluyendo UUIDs internos y el contenido de la fila.

### Causa raíz

`bre.ai_runs_purpose_check` se definió **una sola vez**, en
`20260616174635_onboarding_bre_operational_mvp.sql`, con 5 valores. `onboarding-bre-api` fue creciendo
hasta escribir 7. Los dos huérfanos rompían dos caminos reales:

| `purpose` | Flujo | Consecuencia |
| --- | --- | --- |
| `geo_enricher_refresh_on_generate` | Configuración inicial → **Generar** | Abortaba **antes** de compilar el prompt: no se generaba el bot |
| `geo_enricher_settings_update` | Ajustes → Bot → **Sedes** | Abortaba **después** de guardar sedes y referencias pero **antes** de `createSettingsCandidate()`: las sedes cambiaban y el bot seguía con las viejas |

Nada lo detectaba: `npm run typecheck` y `typecheck:functions` no leen SQL, y ambos INSERT solo corren
en caminos condicionales, así que la prueba manual habitual no pasaba por ellos.

### Por qué el fallo era permanente y no puntual

El INSERT vive dentro de `if (shouldRefreshReferences)`, que es `true` mientras no exista una
referencia `phrase` con los literales `Parroquia o barrio:` / `Intersección exacta:` /
`Centro comercial o plaza:`. Pero `buildGeoProfilePhrases()` **solo emite cada frase si el dato no
viene vacío**. El negocio afectado (`ef`) tenía una dirección ambigua ("sede arriba de la otra"), así
que la IA respondió correctamente que no podía inferir la ubicación y devolvió únicamente
`Resumen geográfico: …`. Sin esas tres frases, el heurístico se quedaba en `true` en todos los
reintentos y "Generar" fallaba siempre. Quedó con **0 versiones de prompt**.

### Corrección

- `20260808130000_ai_runs_purpose_check.sql` — la constraint pasa a admitir los 7 valores. Los tres
  `geo_enricher*` son deliberadamente distintos (identifican la superficie que consumió IA); no
  colapsarlos.
- `logAiRun()` en `onboarding-bre-api` — los 7 call sites de `ai_runs` pasan a registrar el error y
  continuar. La telemetría de costos de IA nunca debe abortar un flujo de negocio. De paso se unifica
  la política: 6 iban con `assertDb` (fatal) y 1 sin él.
- `clientSafeErrorMessage()` — solo en el borde HTTP. `errorMessage()` sigue igual para logs y para las
  columnas `error_message`, donde el detalle completo sí se quiere; lo que ya no viaja al navegador es
  el `PostgrestError` serializado.
- `tests/features/aiRunPurposeParity.test.mjs` — compara la lista del SQL contra los literales
  `purpose:` del código y falla si divergen. Incluye guarda anti-vacío: si el anclaje deja de encontrar
  los call sites, el test falla en vez de pasar trivialmente.

### Verificación en producción

Migración aplicada (`db push`, ledger 0 local-only / 0 remote-only) y `onboarding-bre-api` desplegada
v58 → v59 conservando `verify_jwt: false`. Comprobado contra la base real: `pg_get_constraintdef`
devuelve los 7 valores, y un INSERT de los dos `purpose` antes rechazados pasa dentro de un
`begin … rollback` (sin residuo). Barrido de proyectos BRE: solo `ef` quedó afectado — `Test 2` había
completado el onboarding antes de que el camino condicional se activara.

### Deuda cerrada y prueba funcional

El heurístico `shouldRefreshReferences` ya no depende de que la IA consiga inferir barrio, intersección o
centro comercial. `generate_bot_version` considera que el enriquecedor ya corrió cuando existe un
`ai_run` de cualquiera de los tres `purpose` de Geo Enricher; mantiene como compatibilidad la frase legacy
`Resumen geográfico:`. Esto evita consumo repetido de OpenAI y el `delete` + `insert` innecesario cuando una
dirección es legítimamente ambigua. La regresión está cubierta en
`tests/features/aiRunPurposeParity.test.mjs`.

El flujo pendiente se ejercitó completo en producción sobre el proyecto de prueba `ef`: la acción real
`generate_bot_version` respondió 200, avanzó el proyecto a `ready_for_technical_review`/`review`, creó
exactamente una versión de prompt, una versión de matcher y una revisión pendiente. Se registraron las
corridas `geo_enricher`, `ai_brain` y `matcher_config_builder`; un segundo análisis confirmó que Geo
Enricher no se repite. `onboarding-bre-api` quedó activo en v60 con `verify_jwt: false`.

## 40. Correos Brand V2, seguridad de RPC y cierre técnico (2026-08-12)

### Comunicaciones y evidencia real

- Las 68 variantes activas del catálogo se renderizaron con las plantillas reales y fueron entregadas por
  Resend a una bandeja QA dedicada. El manifiesto conserva únicamente hashes SHA-256 del destinatario y del
  mensaje, fecha de entrega y estado terminal `provider_delivered_payload_captured`; no contiene correos,
  tokens ni enlaces firmados.
- Existen 79 capturas (68 escritorio + 11 móvil por familia). El manual MD/DOCX, catálogo y manifiesto se
  regeneran con `npm run email:catalog`, `npm run email:evidence` y el generador de
  `scripts/docs_generation/`.
- Los workflows vivos `citas` (`AxLLw9gXslVlv4Mn`, 138 nodos) y `reuniones`
  (`wPpki2jnvFZNInw3`, 153 nodos) usan Brand V2, permanecen activos y conservan
  `settings.binaryMode = separate`, conexiones, credenciales y manejador de errores. Sus snapshots de
  verificación son `2580bf1c08f0` y `e474932f8a77`; `npm run verify:n8n` pasa también para Campañas.
- El puente QA temporal `email-evidence-qa` fue eliminado al terminar. Ningún envío de prueba fue dirigido
  a clientes ni destinatarios operativos.

### RPC internos cerrados a PostgREST anónimo

La migración `20260812120000_secure_internal_rpc_boundaries.sql` cierra la fuga encontrada en
`n8n_alert_targets()` y protege también `expire_stale_payphone_intents()` y
`service_hours_open_at()`. Se revocó `EXECUTE` a `PUBLIC`, `anon` y `authenticated` en esas funciones y en
`claim_due_followups()`/`release_followup_claim()`; `service_role` conserva acceso. Las tres primeras además
validan dentro del cuerpo `auth.role() is null or auth.role() = 'service_role'`: n8n por conexión directa a
Postgres (rol JWT nulo) sigue funcionando, pero la anon key pública ya no puede leer destinatarios, consultar
horarios ni cancelar pagos. Probes reales por PostgREST quedaron en 401/404 y las llamadas directas usadas
por n8n siguieron respondiendo.

### Aprobación recurrente y deuda de tipos

`approve_recurring_billing_payment()` registra revisiones recurrentes sin un checkout inicial. Producción
mantenía `payment_reviews.checkout_intent_id NOT NULL`, por lo que la primera aprobación recurrente habría
fallado. `20260812130000_recurring_payment_reviews_nullable_checkout.sql` alinea el esquema con el RPC y el
tipo compartido: el identificador es nullable únicamente en ese flujo; las revisiones iniciales conservan su
FK normal.

Se pagó además todo el baseline de tipado de Edge Functions: `billing-email-webhook` pasó de 27 errores a 0
y `payments-onboarding-api` de 92 a 0. `npm run typecheck:functions:all` y
`npm run typecheck:functions:full` pasan 19/19; `scripts/typecheck-functions.mjs` ya no contiene excepciones
`PENDIENTES`. El pipeline completo, la verificación de n8n y el render del manual forman el cierre de esta
entrega.

### Dependencias y toolchain sin avisos de seguridad

La auditoría posterior al despliegue detectó 16 vulnerabilidades de producción (14 altas y 2 moderadas),
incluidas versiones obsoletas de React Router y el paquete `xlsx` abandonado en npm. Se actualizaron los
parches transitivos compatibles, React Router a la línea 7.18 corregida, Vite a la línea soportada 7.3 y
`@vitejs/plugin-react-swc` 4.3. SheetJS se instaló como 0.20.3 desde el CDN oficial del mantenedor, que es la
fuente autoritativa y conserva el mismo contrato `xlsx` usado por importaciones y exportaciones.

`npm audit` y `npm audit --omit=dev` terminan con 0 vulnerabilidades. `npm run check` vuelve a pasar completo,
incluidas las 19 Edge Functions, pruebas de importación/exportación y build con Vite 7.3.6. El particionado de
chunks agrupa React y Radix para eliminar el ciclo artificial que el nuevo bundler detectaba, y la base
Browserslist quedó actualizada sin cambios en los navegadores objetivo.

### Webhook Resend cerrado y límite externo de recepción

Con autorización explícita, el 12 de agosto de 2026 se creó el webhook Resend para
`/functions/v1/billing-email-webhook`, habilitado para `email.sent`, `email.delivered`,
`email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed` y `email.received`.
`RESEND_WEBHOOK_SECRET` y `BILLING_REPLY_TOKEN_SECRET` quedaron configurados en Supabase producción sin
registrar sus valores. Una firma Svix válida fue aceptada, una petición sin firma fue rechazada con HTTP 400
y una entrega real restringida a `delivered@resend.dev` terminó en `delivered`.

La recepción personalizada `recepcion.simpliaconsulting.com` no se activó: la cuenta Resend permite un solo
dominio y el dominio disponible, `simpliaconsulting.com`, sostiene Google Workspace. Resend recomienda un
subdominio cuando la raíz ya tiene MX; reemplazar o competir con esos MX pondría en riesgo el correo
corporativo. Para habilitar respuestas entrantes queda una decisión externa: usar el dominio administrado
`*.resend.app` visible en el panel de la cuenta o ampliar el plan para registrar el subdominio aislado.
Mientras tanto, el canal autenticado de carga de comprobantes en la aplicación continúa operativo. El
registro verificable queda en `docs/email/deployment-2026-08-06.json`.

## 41. Batería conversacional y cierre del bot de n8n (2026-08-17/18)

**Estado: cerrado.** 33 casos · 131 turnos · 854 comprobaciones · 0 fallos en una
sola corrida. `verify:n8n` con 56 comprobaciones verdes. `npm run check` verde.
Perfil Wait en `--produccion` en los dos flujos, comprobado leyendo los nodos.

### Qué se construyó

`scripts/qa/run-bot-suite.mjs` conduce conversaciones guionizadas contra los bots
**en producción** y afirma sobre la respuesta **y sobre el estado guardado**.
Existe porque este pipeline degrada en silencio y n8n sigue reportando `success`:
los defectos más caros de agosto no levantaron un solo error. Manual y tabla de
trazabilidad requisito→caso en `docs/qa/BATERIA_CONVERSACIONAL.md`.

Cubre memoria, citas, reuniones, cupos, entrega de mensajes, campos bloqueantes,
aislamiento entre negocios, RAG de catálogo, preguntas filtro con el `producto`
en atributos de Chatwoot, correos, y el ciclo de Ajustes (guardar → publicar →
el bot lo usa → rollback → el bot lo deja de usar).

### Los 18 defectos de producción que encontró, todos silenciosos

`product` guardaba prosa · días laborables rechazados en citas y en reuniones ·
se saltaba las preguntas filtro · el horario de la agenda no llegaba al prompt ·
recitaba instrucciones internas al cliente · viñeta suelta · `save data1`
reventaba con una comilla · la rama "ya existe" no llevaba a nada · el gate
comparaba por un campo siempre NULL · el índice confundía `contact_id` con
`conversation_id` · el extractor no reconocía "habla X" · el bot pedía datos que
ya tenía · los correos de citas no existían · los datos del lead solo se
guardaban al agendar · **reuniones confirmaba sin crear nada** · **el trial se
quedaba sin correos** · **la llamada al modelo no reintentaba** · **la
confirmación dependía de una línea decorativa** · **viñeta sin valor** · **el
evento no llegaba al calendario del cliente**.

Detalle con causa raíz y callejones sin salida: `N8N_WORKFLOW.md` §22-§38.

### Las reglas que salieron, que valen más que los arreglos

1. **Contar el dato dentro de `compiled_prompt`** antes de teorizar sobre el
   modelo. Cuatro defectos parecían no-determinismo y ninguno lo era.
2. **Ante una violación de restricción, mirar las filas antes que el código.**
3. **No basta con pedirle al modelo que no haga algo: hay que quitárselo.**
4. **Verificar el efecto, no la intención.** Aproximadamente la mitad de los
   fallos eran del test o de la propia verificación, no del producto.
5. **Un arreglo aplicado a un solo workflow es medio arreglo.**
6. **Antes de "ordenar" un flujo, preguntar por qué está desordenado**: en
   reuniones los correos van delante del insert porque así los recibe el trial.
7. **Un comentario que justifica una decisión puede ser la decisión equivocada.**
8. **Un caso que pasa no siempre prueba lo que dice.**
9. **Al aflojar un matcher, escribir la aserción contraria en el mismo test.**
10. **Afirmar sobre lo que es contrato** (lo entregado al cliente), no sobre lo
    interno.
11. **Las barras invertidas se degradan en silencio** al viajar hacia n8n. Pasó
    dos veces (§37, §38) y la segunda dejó un filtro inerte con la verificación
    en verde. El código que viaja a un nodo no debe llevar ninguna.

### Lo que queda fuera, y por qué

- **Los correos en prueba gratuita** no se pueden probar en vivo: el esquema
  prohíbe el estado que haría falta — el trigger
  `organization_subscriptions_require_trial_conversion` revienta cualquier
  update de la suscripción con una prueba no convertida, así que poner un
  negocio activo en trial significaría borrarle la suscripción. Cubierto
  estáticamente (rama cableada, los 4 nodos de correo sin dependencia del
  insert, regla `verify:n8n §34`) y con el punto de control escrito en
  `N8N_WORKFLOW.md §34` para cuando entre un negocio real en trial.
- **Pruebas de extremo a extremo de la aplicación** (dashboard, facturación,
  pagos): fuera del alcance "bot + n8n". Hoy tienen unitarios, typecheck y build.
- **Rotar los tokens pegados en conversación.** La `service_role` vive en
  `provider_status_cron_jwt`: actualizarla ANTES de revocar la vieja o se rompen
  los crons de monitoreo.

## 42. Ajustes SaaS: soporte, rangos, prerequisitos y onboarding async (2026-08-27)

Implementado el paquete operativo pedido para la plataforma SaaS:

- **Soporte/Ticketing**: los tickets `technical_error` requieren captura o adjunto inicial desde `/ayuda` y desde `/admin > Soporte > Tickets`. `support-api` valida también `initialAttachmentCount`, mantiene descripción obligatoria y registra fecha/hora con `created_at`. Los adjuntos iniciales quedan asociados al ticket y visibles en las galerías existentes.
- **Rangos de fecha en portal interno**: se creó `AdminDateRangeFilter` sobre el `DateRangePicker` compartido. `/admin > Soporte` filtra Resumen y Tickets por `created_at` con parámetros `dateFrom`/`dateTo` hacia `support-api`; el mismo patrón quedó aplicado en revisión de pagos iniciales, Facturas/casos de cobranza y Operación/incidentes.
- **Prerequisitos de onboarding**: `/configuracion-inicial` empieza con “Antes de empezar”, basado en `docs/onboarding-cliente/KIT_DATOS_PREVIOS_ONBOARDING_v1.0.md`: navegador moderno, desktop recomendado, conexión, sitio/redes públicas, Google, OpenAI, datos internos y Meta Business cuando aplique.
- **Ojito de claves**: `PasswordInput` centraliza `Eye`/`EyeOff`, `aria-label`, `autoComplete` y preserva validaciones existentes. Reemplaza los campos de contraseña/secreto en login, registro, reset, cuenta, integraciones, activación admin y onboarding.
- **Scraping async**: `start_scrape` deja `current_step='internal'` y `status='scraping'`. La UI avanza a Datos internos mientras el worker procesa y muestra estado de análisis con tiempo transcurrido/estimado; `save_internal_data` no fuerza finalización si el scrape sigue corriendo. `finalize_base_context` sigue bloqueando server-side hasta que el website obligatorio complete y existan los once campos base normalizados/resueltos. Para reducir tiempo sin perder cobertura, el worker conserva el crawl web completo de 50 páginas/profundidad 3, procesa primero el sitio para descubrir fuentes y luego corre redes/fuentes restantes en paralelo con concurrencia limitada (`BRE_MAX_PARALLEL_SOURCE_SCRAPES`, default 3, máximo 5).

Nota operativa: redes sociales pueden tardar o bloquear scraping público. La cola/worker se mantiene como procesamiento en segundo plano; el texto visible informa que sitio web suele tomar 1-2 min y redes sociales 2-5 min cuando la plataforma permite lectura pública.

## 43. Espera del asistente por negocio (2026-10-13)

La espera de agrupación de mensajes ahora se configura en **Asistente de Ventas → Disponibilidad** para cada negocio, con 90 segundos recomendados y por defecto (rango 10–180). El valor vive en `bre.projects.response_wait_seconds`, se cambia mediante `onboarding-bre-api` sin publicar prompt, y lo leen `Resolve Business` y `Wait_0s` en los workflows de citas y reuniones. Detalle de uso, contrato, verificación y reversión: `docs/operacion/ESPERA_DE_RESPUESTA_POR_NEGOCIO.md`.

En ese despliegue se recuperaron los archivos de migraciones ya registradas en producción que faltaban en el repositorio. `db push` también aplicó la migración previamente pendiente `20261013120000_chatwoot_admin_login_handoff.sql` antes de la migración de espera; ambas figuran en el historial remoto. Las fallas de chequeo que entonces quedaban se resolvieron al integrar la rama de calificación (§44).

## 44. Restauración del rediseño de calificación en producción (2026-10-13)

El rediseño de preguntas filtro, mapa visual, datos del lead, cobros en el chat en «Próximamente» y la documentación correspondiente estaban confirmados en `codex/qualification-redesign`, pero la rama no se había fusionado con `main`. Un despliegue posterior de `main` publicó un bundle sin esas pantallas y volvió a desplegar `onboarding-bre-api` sin las reglas nuevas del editor. La base de datos y los workflows de n8n conservaron sus cambios; el problema fue la divergencia entre la rama publicada y la rama que se volvió a publicar.

Se fusionó la rama de calificación en `main`, conservando los arreglos más recientes de la respuesta informativa y la espera por negocio. Los snapshots de citas y reuniones se alinearon con sus nodos activos (`Wait_0s`, `Resolve Business` y `QUALIFICATION_RUNTIME_ADVANCE`). El test de paridad del contrato legal ahora normaliza CRLF de Windows antes de comparar el contenido. `npm run check`, `verify:n8n` y la comprobación de migraciones pendientes pasan. Véase también `docs/qualification/ROLLOUT.md` para el alcance y los criterios de cada negocio.

Para los siguientes cambios del SPA, usar `npm run deploy:prod` después del merge y push. El comando exige `main` limpio y sincronizado con `origin/main`, ejecuta `npm run check`, publica y confirma que el dominio sirve el bundle recién construido. Desplegar una rama de trabajo directamente puede volver a ocultar funciones ya implementadas en otra rama aunque ambas tengan commits publicados.

## 45. Auditoría posterior: CAPI, canales y paridad de producción (2026-10-13)

- `main`/`origin/main` coinciden y `codex/qualification-redesign` es ancestro de `main`; no quedan ramas remotas sin integrar. Los archivos GIF/video del otro trabajo están sin seguimiento y no intervienen en el build ni en el despliegue.
- Se comparó SHA-256 de siete paquetes públicos con `dist`: entrada, Integraciones, onboarding, editor de preguntas, Asistente de Ventas, Admin y layout; todos coincidieron. El editor público incluye «Ver mapa de preguntas». La base remota no tiene migraciones pendientes.
- CAPI conserva dos configuraciones activas con dataset y token; una incluye WABA. En los últimos 100 registros hay 13 eventos: seis pruebas exitosas, seis pruebas fallidas históricas y un evento real exitoso de **sitio web**. Todavía no existe evidencia de un clic real de anuncio hacia WhatsApp (`ctwa_clid`) procesado en producción; la ruta está preparada, pero esa atribución requiere una conversación real de ese origen. `verify:n8n` pasó en citas, reuniones y campañas, incluyendo el envío de CAPI condicionado por organización. Se redesplegaron también `meta-campaign-insights` y `chatwoot-sync` para incorporar cambios de sus módulos compartidos, que no habían entrado en el primer despliegue de restauración.
- Los seis canales y su flujo de conexión permanecen en código y en el paquete público. Se corrigió la clasificación de la URL explícita `app.chatwoot.com`: es Cloud, no self-hosted. La configuración de acceso para crear canales nuevos sigue incompleta: las cuatro conexiones actuales carecen de `chatwoot_admin_email`; Prodeseg Test, aunque tiene Meta/TikTok marcados como listos, carece de clave Platform API para SSO. Esto es un prerequisito operativo pendiente, no pérdida de commits. Véase `docs/integraciones/CANALES_DE_CHATWOOT.md`.
- La lectura directa de inboxes de Chatwoot encontró una bandeja Telegram en Prodeseg y una en Prodeseg Test; no encontró bandejas Facebook, Instagram, TikTok o WhatsApp en esas dos cuentas. Las instancias `chatwoot-test1` y `chatwoot-test2` respondieron HTTP 503, por lo que sus bandejas no pudieron verificarse y no se afirma que estén vacías. Esta comprobación fue de solo lectura.
- El smoke de producción confirmó checkout normal, «Cobros en el chat» en Próximamente y archivos de lead deshabilitados. Los despliegues de funciones estaban activos. La calificación conserva dos rollouts: uno `enforce` y otro `off`; el cobro SQL nuevo sigue sin corte configurado.

## 46. Rediseño de la configuración inicial y guías dentro de la app (2026-10-15)

En producción desde el 15-oct-2026 (`main` `a3c253a`, Worker `fa8a5b96`). Solo frontend y scripts: sin cambios de Edge Functions, migraciones ni n8n. Documento completo: [`docs/onboarding-cliente/REDISENO_ONBOARDING_UI_UX.md`](docs/onboarding-cliente/REDISENO_ONBOARDING_UI_UX.md).

- **Estructura**: 3 partes arriba con su avance y, debajo, los pasos de la parte activa con estado real (hecho, actual, opcional, bloqueado con el motivo). Mismas 15 etapas, mismo orden y mismo gating (`canVisitStage`/`isStageFilled` movidos tal cual a `model/stageGating.ts`). `OnboardingBreRoute.tsx` (3.883 líneas) se partió en un archivo por paso (`ui/steps/*`).
- **El paso vive en la URL** (`?paso=&sub=`) y **lo escrito sin guardar se conserva** como borrador local por paso; sin autoguardado al servidor, a propósito (guardar fuentes lanza el scraping y cambiar el objetivo invalida en cascada).
- **Submódulos** donde la pantalla saturaba (números de venta, qué vendes, reglas de tiempo de reuniones, datos que pedirá) y **calculadora** de ticket/LTV/CAC que solo aplica el valor con «Usar este valor».
- **Ayuda**: marco común por paso (pregunta, para qué sirve, ejemplo, cómo saber si quedó bien, qué hacer sin el dato), vistas simuladas en vivo, y «¿Te ayudo?» con búsqueda local sin IA y salida a WhatsApp 0980267544.
- **Las 9 guías de integraciones dentro de la app** como diapositivas con un clip por paso, servidas desde R2 (`guias/v1/`, `immutable`), en el onboarding y en `/integraciones`. Reemplazan los 4 Loom crudos de Google, Microsoft, Meta Ads y Meta CAPI; OpenAI conserva su Loom.
- **25 clips por pantalla** en «Ver un ejemplo», grabados recorriendo el wizard real con Clínica Buena Vida (citas) y Estudio Contable Horizonte (reuniones). Ambas cuentas de prueba se conservan para regrabar y vencen el 2027-02-20 (`scripts/onboarding-demo/keep-demo-accounts-alive.mjs` antes de esa fecha).
- **Bugs corregidos de paso**: `capture.mjs` escribía la sesión en la clave anterior a la sesión por pestaña (toda captura automática caía en el login); la vista «Así los pedirá tu asistente» mostraba el negocio de ejemplo a todos; la agenda de reuniones desbordaba sus campos de hora; el botón de borrar pregunta filtro no tenía nombre accesible.
- **Documentación de cliente puesta al día**: kit SL-ONB-001 v1.4 y guion SL-ONB-002 v1.2 (nombres de pasos nuevos, guías en lugar de Loom y, de paso, Facebook/Instagram/TikTok conectados por el propio negocio desde el 7-oct). Los videos 3-6 del Centro de Ayuda (categoría Onboarding) muestran la interfaz anterior: ver [`docs/help-center/PRODUCCION_DE_VIDEOS.md`](docs/help-center/PRODUCCION_DE_VIDEOS.md) §10.
- **Hallazgo operativo**: `billing_settings.free_trial.turnstile_required` está en `true` en producción, así que ningún script puede crear una prueba gratuita; las cuentas de prueba se registran a mano en `/register`.

## 47. Auditoría de las pruebas manuales del asistente (2026-10-15/16)

Pruebas manuales del usuario en Prodeseg Test el 15-oct (conversaciones 58-66): 20 fallos B01-B20 (1 crítico, 8 altos, 7 medios, 4 bajos). Corregidos 19 para **todos los negocios**; B16 (respuesta un turno tarde si el cliente escribe tras la espera de agrupación) queda como riesgo conocido. **19-oct:** B08 era que toda derivación sumaba `interesado` (SQL facturable) aunque el cliente no pidiera un asesor (el diagnóstico del 16-oct, «hueco de sincronización», era falso); la cancelación pasó a un listado armado en código, y el nombre por partes funciona también cuando se pide antes de agendar. Solo runtime (`qualification-runtime-api`, `_shared/qualification-intent.ts`, `_shared/qualification-classifier.ts`) y n8n (ambos workflows, `N8N_WORKFLOW.md §61`); sin migraciones ni frontend.

- «No entendí» → explicación de la pregunta, nunca «Otro»; derivación reversible.
- Nombre por partes, teléfono validado por país, datos opcionales que nunca bloquean, dudas durante los datos respondidas.
- LOPD una sola vez, transición antes de los datos, horarios en vertical, resumen y confirmación antes de reservar, aviso de spam.
- Cancelar conserva `interesado` si el lead ya calificó.
- Validado en vivo (rondas 4 y 5, conversaciones 67-74): incluida la **prueba de cupo** (una hora ocupada se rechaza con alternativas y queda una sola reserva) y la entrega con Yahoo, Outlook y Hotmail.

Detalle, matriz y resultados: [`docs/qualification/CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md`](docs/qualification/CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md) § Cuarta ronda. Comportamiento vigente: [`docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md`](docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) v1.1.

## 48. Datos del lead condicionados por Preguntas filtro (2026-10-22)

`Datos que pedirá` ya no obliga a aplicar cada campo a todas las ramas. Cada dato
estándar o propio admite una regla opcional «Solo si una respuesta filtro coincide»,
elegida de las respuestas que guardan una variable permitida. La regla se conserva
en `bre.lead_capture_fields`, se copia a `lead_fields_snapshot` y se puede editar
tanto en Configuración inicial como en Asistente de Ventas.

El cumplimiento es determinista y de extremo a extremo: `qualification-runtime-api`
filtra los campos antes de mostrarlos, capturarlos, saltarlos o aceptar enlaces de
archivo, y los RPC de captura, omisión y autorización de agenda vuelven a verificar
la misma condición en base de datos. Un campo obligatorio bloquea solo cuando la
respuesta de su rama coincide. Correo y ciudad permanecen globales y no configurables
en el objetivo de reuniones. Las versiones anteriores sin condición conservan el
comportamiento «siempre».

**Auditoría n8n en vivo (2026-10-22):** los workflows activos de citas y reuniones
ya consumían este contrato de forma genérica; no requerían nodos específicos por
campo ni un despliegue de n8n. En cada turno llaman `advance`, envían literalmente
el `ask_field` elegido por el runtime y llaman `authorize_booking` antes de ofrecer
agenda y antes de persistirla. Se agregó `verify:n8n` §62 y cobertura local para
detectar una regresión de ese cableado. La verificación de solo lectura pasó en
ambos workflows activos.

**PRODESEG real quedó activo:** después de comprobar que Chatwoot, la clave
`openai_api_key_bot`, el árbol y las cuatro reglas condicionales estaban presentes,
se publicó prompt+matcher v1 y la revisión técnica quedó `approved` el
2026-10-22 20:14:50 UTC. El rollout está en `enforce`. Las conversaciones nuevas
ya usan el snapshot publicado; no hace falta volver a regenerar para probar esta
versión.

**Corrección de publicación y UX (2026-10-22):** publicar una nueva versión
refresca `lead_fields_snapshot` en solicitudes todavía abiertas, sin cambiar su
árbol, respuestas ni historial y sin tocar solicitudes cerradas. Así, una edición
del nombre visible de un dato llega también al chat que ya había comenzado y no
queda atrapada en el snapshot anterior. En Nombre completo e Identificación, al
elegir «Al inicio» se limpia cualquier condición y se oculta «¿Cuándo debe pedir
este dato?», porque ocurre antes de Preguntas filtro. Para campos al agendar, la
condición decide en qué rama se pide y «Obligatorio» decide únicamente si puede
omitirse dentro de esa rama. Se eliminó el aviso que afirmaba que un dato opcional
no se preguntaría automáticamente, porque contradecía ese contrato.

## 49. Borrado integral de contactos dentro del negocio (2026-10-22)

La herramienta vive dentro de la app del negocio abierto mediante `Entrar como
administrador`, en `Herramientas de Simplia > Borrado de contactos`. No aparece
en `/admin > Operación` ni para usuarios del negocio. Solo staff con
`manage_operations` o `manage_clients` puede verla. El backend resuelve el
negocio exclusivamente desde el contexto view-as y no confía en un
`organizationId` enviado por la pantalla.

La vista carga automáticamente 20 contactos del más reciente al más antiguo y
pagina al hacer scroll. La búsqueda recorre el negocio completo por nombre,
correo, teléfono, identificador, ID de contacto o ID de conversación. Al
seleccionar muestra datos del lead, atributos y resumen del chat más reciente,
pero no carga el historial de mensajes. Después permite previsualizar todo el
alcance y ejecutar un borrado integral. No existe una variante de «solo historial».

La acción es N3: confirmación exacta `BORRAR <ID>`, motivo y step-up MFA. Desde
el 23-oct-2026 se ejecuta inmediatamente después del MFA, sin maker/checker ni
aprobación de otra persona; las solicitudes antiguas pendientes se cancelan. Elimina primero el
contacto mediante la API de Chatwoot, después borra en una transacción la memoria
del bot, conversaciones, mensajes, citas, calificación y datos operativos del
SaaS, y finalmente elimina archivos privados. Pagos finalizados o documentos
emitidos bloquean el proceso. La medición contable agregada se conserva sin el
enlace al evento eliminado.

`cw.contact_purge_tombstones` guarda únicamente IDs técnicos e impide que una
sincronización concurrente reviva al contacto. El smoke remoto con una
dos organizaciones/contactos sintéticos pasó 21 aserciones, incluido el aislamiento
entre negocios, el listado reciente, la ficha del lead, el bloqueo por un
pago finalizado y el intento de
reingesta atrasada; el fixture se limpió por completo y no se tocó ningún
contacto real. Manual funcional, técnico y operativo:
[`docs/operacion/BORRADO_INTEGRAL_DE_CONTACTOS.md`](docs/operacion/BORRADO_INTEGRAL_DE_CONTACTOS.md).

## 50. P1 dirigida por configuración y árbol aislado del modelo (2026-10-23)

El inicio de preguntas filtro no contiene vocabulario comercial codificado. Si
la conversación todavía no tiene estado, `qualification-runtime-api` compara el
mensaje exclusivamente con la pregunta raíz de la versión publicada: primero
usa el matcher determinista y, si la redacción es equivalente pero no literal,
el clasificador semántico recibe esa P1 y sus opciones. Una coincidencia única se
consume una sola vez y continúa en el nodo configurado; un mensaje vago,
ambiguo o informativo no omite P1.

El modelo conversacional ya no recibe el bloque `PREGUNTAS FILTRO (ÁRBOL DE
CALIFICACIÓN)` durante `enforce`. El árbol sigue intacto en BRE y en la versión
publicada, pero solo el runtime puede verlo, preguntarlo y recorrerlo. Así el
modelo puede responder información real del negocio sin adelantar, parafrasear
ni enumerar opciones que el runtime preguntaría después. Los workflows de citas
y reuniones aplican la misma frontera y retiran una pregunta final improvisada
antes de P1.

Una aceptación breve puede iniciar el árbol sin seleccionar una rama; entonces
se muestra P1. La lógica no conoce nombres de productos, servicios, industrias
ni etiquetas de un negocio concreto. Las pruebas cubren opciones arbitrarias,
paridad browser/Edge y el cableado de ambos workflows.

## 51. Conversación 8 de PRODESEG y protección contra regresiones (2026-11-04/05)

El dueño de PRODESEG probó su asistente y nunca llegó a agendar. Su configuración
estaba bien: tres de los seis fallos venían de arreglos anteriores, cada uno
validado contra un solo negocio, en un flujo que comparten todos.

- **Corregido para todos, en citas y reuniones:** lo que dice el cliente se conserva,
  una pregunta sin mostrar no llega al modelo, una derivación se retoma sin bucles y
  el aviso al equipo llega al dueño si no hay correo configurado.
- **Dos fallos más de la QA en vivo:** el modelo escribía su propia pregunta encima de
  la Pregunta 1, y una reunión con la fecha en palabras se confirmaba sin guardarse.
- **El despachador de derivaciones facturaba de más:** agregaba `interesado` a toda
  derivación con correo enviado. Corregido.
- **Protección:** simulador en `npm run check` con los árboles reales de todos los
  negocios, conversaciones reales como pruebas fijas, monitor diario y despliegue de
  n8n con respaldo. Con el código anterior fallan 18 de 20 conversaciones fijas y 76
  reglas. El canario de n8n queda sin construir.
- **Modelo:** todos siguen con `gpt-4.1-mini`. `gpt-6-luna` cuesta cinco veces menos,
  pero no pasó: redacta su propio rechazo y el lead no queda en `desinteresado`.

- **Cambiar de idea:** la ruta sigue al cliente que cambia una respuesta ya dada, y la
  reserva guarda el producto que eligió, no el que redactó el modelo.
- **Pedir una persona deriva en cualquier etapa,** también durante los datos.
- **Corregido el 2026-11-05 (sección 52):** los datos para cotizar se pedían y se guardaban, pero no
  llegaban al negocio en los correos ni en la app. Era lo más importante del comentario de
  PRODESEG del 4-nov.

Desplegado: migraciones `20261104120000` y `20261105120000`,
`qualification-runtime-api` v39, `qualification-handoff-dispatcher` v5,
`cron-heartbeat-monitor` v22 y ambos workflows. Detalle en `N8N_WORKFLOW.md` §78 y
`docs/qa/REPORTE_QA_CONVERSACION_8_PRODESEG_2026-11-04.md`, que también lista lo
visto y sin cambiar.

## 52. Mapa de la conversación (2026-11-05)

Tras corregir la conversación 8 de PRODESEG, se recorrió cada etapa con todo lo que un cliente escribe. Salieron fallos más graves que los conocidos: «hola» en la Pregunta 2 elegía Seguro de Hogar, dos «gracias» derivaban y mandaban correo, y una pregunta abierta guardaba «no me interesa» como respuesta. Ahora un solo mapa decide qué hacer con cada tipo de mensaje en cada etapa, y una prueba recorre todas las combinaciones en todos los negocios (`docs/qualification/MAPA_DE_LA_CONVERSACION.md`).

**Fase 1, en producción:** el asistente ya no elige ni descarta por error. «No me interesa» cierra con la plantilla del negocio y deja `desinteresado`, «lo voy a pensar» no insiste, y lo que no es una respuesta no gasta intentos. `qualification-runtime-api` v40. Detalle en `N8N_WORKFLOW.md` §79.

**Fase 2, en producción:** un deseo claro retoma una derivación, un descartado puede elegir otra opción, tras reservar solo otra reserva abre solicitud, y lo que el cliente adelanta no se le vuelve a pedir. `qualification-runtime-api` v41.

**Fase 3, en producción:** ficha y recorrido del lead en las tres ventanas de conversación, «Leads para atender» y «Dónde se quedan los leads» en Seguimiento, avisos nuevos en el editor y botón «Ver datos del lead» en los dos correos que ya existían. Sin correos nuevos. Cierra lo más importante del comentario de PRODESEG del 4-nov.

**Fase 4, en producción:** ningún cliente se queda sin respuesta. Si falla el modelo, el audio, el motor, la base o un nodo de código antes de responder, recibe una respuesta, y fuera de horario un aviso con la hora en que le responderán, una vez cada 12 horas. El negocio ve un aviso en la app con qué hacer y dos motivos nuevos en «Leads para atender»; Simplia sigue recibiendo su alerta. `interesado` entra en las etapas por defecto de la campaña de seguimiento, que no se enciende sola. `qualification-runtime-api` v42, citas 192 nodos y reuniones 194.

**Medido el mismo día:** con 20 segundos de espera, PRODESEG respondió a los 48; el modelo son 2. Desglose en `docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md` §20.

**Prueba final por el chat, hecha la noche del 5-nov:** 72 turnos en negocios de prueba, $0.14, sin ningún error de ejecución (`docs/qa/REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md`). Una reunión con Google conectado y una cita funcionan de punta a punta, incluida la cancelación. Encontró cinco fallos que ninguna prueba sin modelo podía ver, todos corregidos y comprobados: una frase guardada como nombre, «para mí» preguntado otra vez, un reintento de la cola que respondía dos veces, «aún necesito» sobre datos opcionales y preguntar por horarios tras listarlos. La clave rechazada se comprobó en vivo con $0. `qualification-runtime-api` v44, citas 194 nodos y reuniones 196.

**También se corrigió:** los avisos de dudas, cancelaciones y errores de PRODESEG iban a un Gmail de Simplia, y ahora van a su dueño. Desde el 2026-11-06 eso vale para todos los negocios sin correos configurados, y en citas también cubre el aviso de reserva, que no le llegaba a nadie. El CORS de «Marcar SQL» también quedó corregido, pero el botón sigue oculto: exige una hora de corte de facturación que ningún negocio tiene.

**Servidor:** el dueño confirmó que en Vultr están n8n y los Chatwoot de prueba, y que cada negocio real usa Chatwoot Cloud. Por ahora no se mueve nada, y las pruebas van de a un negocio y sin la app abierta: `docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md` §14.

**PRODESEG real, solo preguntas (2026-11-06):** 21 turnos, $0.03, sin derivación, SQL ni correos, y mediana de 35 s por respuesta con sus 20 s de espera. Salieron dos fallos de contenido, **corregidos el mismo día para todos los negocios** (`scripts/n8n_location_facts_2026-11-06.mjs`, `onboarding-bre-api` v165, comprobado con `scripts/qa/model-rules-check.mjs`): decía que el negocio no tiene oficinas y afirmaba coberturas que no están en sus datos. PRODESEG tiene 0 productos cargados: hasta que los cargue, a precios y coberturas responde que el equipo lo confirma.

**Pendiente del dueño, porque desde la sesión no se puede:**

- Borrar del Vault las 3 filas de QA y la fila temporal de la clave falsa. El borrado fue rechazado dos veces.
- Revocar la clave de QA en OpenAI.
- Rotar los tokens de Chatwoot de PRODESEG y Prodeseg Test pegados en la conversación. El de PRODESEG es el que usa su bot, así que hay que guardar el nuevo enseguida en `/admin`. Escribir en el almacén de secretos está bloqueado para la sesión.
- Avisarle a Jorge que recibe esos correos y dónde cambiarlos.

**Decisión, sin apuro:** activar «Marcar SQL», que cambia la regla de cobro de ese negocio.
