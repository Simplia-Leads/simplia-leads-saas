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
- El esquema completo (31 migraciones a la fecha) se reprodujo desde cero en el proyecto nuevo vía `supabase db push` — no hubo datos reales que migrar (el proyecto anterior tenía 0 usuarios reales).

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

### 3.2 Backend — Supabase multi-schema

| Schema | Tablas | Propósito | Acceso |
|---|---|---|---|
| `public` | 11 | Identidad, tenancy (`organizations`, `organization_members`, `organization_invitations`), vault de secretos por-negocio, integraciones n8n | RLS por organización para `authenticated`; `service_role` sin restricción |
| `cw` | 37 | Estado operativo de Chatwoot: conversaciones, contactos, mensajes, reportes, métricas, config de Meta Ads/CAPI | RLS por Chatwoot account → organización (Fase 2, ver sección 7) |
| `bre` | 24 | Onboarding BRE: AI Brain, scraping, prompts candidatos, matcher determinístico, revisión técnica | Sin acceso directo a `authenticated`/`anon` — **solo** vía `onboarding-bre-api` con `service_role` |

Las 3 quedan expuestas en PostgREST (`db_schema`), pero solo `public` y `cw` tienen políticas RLS que le dan algo a `authenticated`; `bre` depende 100% de que el Edge Function use `service_role`.

### 3.3 Edge Functions (Deno, `supabase/functions/`)

| Función | Qué hace | Quién la llama |
|---|---|---|
| `chatwoot-sync` | Sincronización periódica de conversaciones/contactos desde Chatwoot hacia `cw.*` | cron / script |
| `chatwoot-repair-conversations` | Reparación de datos de conversaciones desincronizadas | manual / cron |
| `chatwoot-label-webhook` | Recibe webhooks de Chatwoot (labels, mensajes, conversaciones) y actualiza `cw.*` en tiempo real. Verifica firma HMAC **por organización** (no un secreto global) | Chatwoot (público, sin JWT) |
| `chatwoot-proxy` | Proxy autenticado: el frontend nunca llama a Chatwoot directamente. Resuelve el token de Chatwoot del vault según la organización del usuario y hace la llamada server-side | Frontend (`ChatwootClient.ts`) |
| `generate-ai-report` | Genera un reporte con IA (PDF/Excel) bajo demanda | Frontend |
| `send-scheduled-reports` | Envía los reportes programados por correo (Resend) | cron |
| `meta-capi` / `meta-campaign-insights` | Integración con Meta Ads (Conversions API, insights de campañas) | Frontend |
| `onboarding-bre-api` | Toda la lógica del onboarding BRE: gestión de proyecto, fuentes, scraping (coordinación con el worker Python), contexto, generación de bot | Frontend + worker Python (`x-bre-worker-secret`) |
| `organization-integrations-api` | Guarda/valida credenciales de Chatwoot y OpenAI por organización en el vault; crea el webhook de Chatwoot automáticamente vía su API | Frontend (paso final del onboarding, página Team) |
| `invite-organization-member` | Invita usuarios al equipo de una organización (`supabase.auth.admin.inviteUserByEmail`), lista miembros/invitaciones pendientes | Frontend (`/team`) |

---

## 4. Multi-tenancy: cómo se aísla cada negocio

### 4.1 Identidad y organización
- `public.organizations`: una fila por negocio. `public.organization_members`: rol de cada usuario dentro de su organización (`platform_admin`, `company_owner`, `company_admin`, `project_admin`, `marketing`, `operator`, `viewer`).
- Trigger `handle_new_user()`: al registrarse, crea automáticamente la organización y asigna `company_owner`/`company_admin` al que se registró. Si el usuario viene de una invitación (`invited_organization_id` en los metadatos), se une a la organización existente con el rol invitado en vez de crear una nueva.

### 4.2 Vault de secretos por-negocio
`public.organization_integration_secrets` guarda solo el `id` que devuelve Supabase Vault (`vault.create_secret`) — el valor cifrado nunca toca una columna en texto plano. Se accede vía dos funciones `security definer` restringidas a `service_role`:
- `public.set_organization_secret(org_id, key, value)`
- `public.get_organization_secret(org_id, key)`

Claves usadas hoy: `chatwoot_api_token`, `chatwoot_webhook_secret` (generado automáticamente por Chatwoot al crear el webhook, no lo inventa el sistema), `openai_api_key` (por-negocio, solo para reportes — la del onboarding BRE es global, ver sección 8).

`public.has_organization_secret(org_id, key)` es la única función expuesta a `authenticated` (para que el frontend sepa "¿ya está configurado?" sin poder leer el valor).

### 4.3 Aislamiento de datos operativos (`cw.*`)
`public.organization_chatwoot_accounts` mapea `chatwoot_account_id ↔ organization_id` (1:1, columna `unique`). Todas las tablas de `cw` con exposición a `authenticated` tienen política `tenant_isolation` usando el helper `public.is_member_of_chatwoot_account(chatwoot_account_id)`.

**Hallazgo de la auditoría (ya corregido)**: antes de la Fase 2, todas las políticas RLS de `cw` eran `using (true)` — cualquier usuario logueado de cualquier negocio veía los datos de todos los demás. Se verificó y cerró creando dos organizaciones/cuentas de Chatwoot falsas y confirmando aislamiento real vía REST API (no solo revisando el SQL).

### 4.4 El token de Chatwoot nunca llega al navegador
Antes, `VITE_CHATWOOT_API_TOKEN` estaba horneado en el build (inviable en un SaaS con un solo build para todos los negocios). Ahora `ChatwootClient.ts` llama a `chatwoot-proxy`, que resuelve las credenciales del vault server-side. Verificado con Playwright interceptando tráfico de red real: 0 solicitudes del navegador contienen el token, 0 llamadas directas a `app.chatwoot.com`.

---

## 5. Flujo de usuario completo

```
/register  →  correo de verificación (Resend, plantilla de marca)  →  /login
   ↓
ProtectedRoute: ¿onboardingCompleted? (= ¿tiene chatwoot_api_token guardado?)
   ↓ no
/onboarding-bre  →  resuelve/crea automáticamente el único proyecto del negocio
   (sin lista ni formulario de creación — ver sección 9, "Fuera de alcance")
   ↓
Wizard BRE: Fuentes → Análisis → Contexto → Faltantes → Datos internos →
Objetivo → Sedes/Agenda → Datos del lead → Estilo → Generación → Revisión →
Conexión (Chatwoot con doble confirmación)
   ↓
onboardingCompleted = true  →  ProtectedRoute deja pasar a "/"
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

## 6. Onboarding BRE — worker Python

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
| `openai_api_key` (reportes) | **Por negocio** | Vault — el negocio paga sus propios reportes |

---

## 9. Fuera de alcance a propósito (decisiones explícitas, no olvidos)

### 9.1 Despliegue en Google Cloud Run Jobs
El código está listo y desplegado (worker en modo `once`, disparador en `onboarding-bre-api`), pero **no está activo**: falta que el usuario cree el proyecto de GCP (Project ID + Service Account con rol Cloud Run Admin/Artifact Registry Admin/Service Account User + región) y me pase las credenciales. Mientras tanto, `onboarding-bre-api` detecta que faltan los 3 secretos de GCP y no intenta nada — el worker local en modo `loop` (Docker) sigue siendo el que procesa todo, sin cambios. Ver `workers/onboarding-bre/README.md` y `workers/onboarding-bre/deploy_cloud_run_job.sh`.

**Por qué Cloud Run Jobs y no Fly.io/Render/Railway**: el objetivo explícito era "que se prenda solo cuando alguien esté onboardeándose, sin pagar cuando no hay nadie". Cloud Run Jobs es pago-por-uso real (sin costo en idle); las alternativas evaluadas requieren máquinas siempre encendidas para soportar varios onboardings simultáneos.

### 9.2 Un negocio, un solo proyecto BRE (por ahora)
La base de datos **sí soporta** que una organización tenga varios proyectos BRE (`bre.projects.organization_id`, sin restricción de cardinalidad) — eso se dejó preparado a propósito. Pero la UI hoy fuerza "un negocio = un proyecto":
- Al entrar a `/onboarding-bre`, cualquier rol que no sea `platform_admin` resuelve automáticamente el único proyecto de su organización (o lo crea si es la primera vez) — nunca ve una lista ni un formulario de creación.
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
