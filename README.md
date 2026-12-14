# SimpliaLeads — SaaS Dashboard Multi-Tenant

Sistema de control comercial operativo sobre **Chatwoot** (CRM conversacional) y **Supabase** (backend). Cualquier negocio se registra, pasa por un onboarding con IA que analiza su presencia pública, conecta su propia cuenta de Chatwoot, y obtiene su dashboard aislado del resto de negocios en la plataforma.

> **Para el detalle completo de arquitectura, esquema de base de datos, qué se hizo en la migración a multi-tenant, suscripciones/facturación, el portal `/admin`, los cron jobs y cómo se mantiene viva la data, y qué queda fuera de alcance a propósito, ver [PROJECT_STATUS.md](PROJECT_STATUS.md).** Este README cubre lo operativo: cómo levantar el proyecto y trabajar en él.
>
> Documentación relacionada: [ARCHITECTURE.md](ARCHITECTURE.md) (reglas de capas FSD), **[DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md) — de lectura obligatoria antes de tocar código: el ciclo de vida completo para agregar features, mantener la calidad y no romper nada, para desarrolladores humanos y para IA por igual**, y **[N8N_WORKFLOW.md](N8N_WORKFLOW.md) — el bot conversacional (fuera de este repo) que agenda citas y guarda chat-memory por negocio.**

---

## Table of Contents

- [Overview](#overview)
- [Technology Stack](#technology-stack)
- [Project Architecture (FSD)](#project-architecture-fsd)
- [Multi-tenancy en una línea](#multi-tenancy-en-una-línea)
- [Role-Based Access Control (RBAC)](#role-based-access-control-rbac)
- [Directory Structure](#directory-structure)
- [Product Features / Modules](#product-features--modules)
- [Applied Design Patterns](#applied-design-patterns)
- [Setup and Startup](#setup-and-startup)
- [Available Scripts](#available-scripts)
- [Environment Variables](#environment-variables)
- [Database (Supabase)](#database-supabase)
- [Edge Functions](#edge-functions)
- [Onboarding BRE Worker](#onboarding-bre-worker)
- [Bot conversacional (n8n)](#bot-conversacional-n8n)
- [Tests](#tests)
- [Code Conventions](#code-conventions)
- [Deployment](#deployment)

---

## Overview

| Capa / módulo | Propósito |
|---|---|
| Checkout público (`/checkout`) | Pago inicial obligatorio ANTES de registrarse: elige plan + identificación fiscal, permite aplicar un código promocional visible, acepta T&C y paga por transferencia o tarjeta — el registro (`/register/:token`) solo se habilita cuando Simplia aprueba el pago — ver PROJECT_STATUS.md sección 13.7 |
| Auth (Login/Registro/Equipo) | Registro de negocio (solo con un checkout ya aprobado, ver arriba), verificación de correo, invitación de usuarios con rol |
| Suscripciones y facturación | Planes parametrizables (Starter/Growth/Scale, "Opción B"), metering de SQLs/WhatsApp, cierre de período — ver PROJECT_STATUS.md sección 13 |
| Onboarding BRE (configuración inicial) | Scraping público con IA (sitio + redes) → contexto de negocio → asistente generado. Desde el 2026-10-15, 3 partes (Tu negocio · Tu asistente · Conecta y activa), borradores locales, un clip por pantalla en «Ver un ejemplo», «¿Te ayudo?» sin IA y guías de integraciones dentro de la app ([rediseño](docs/onboarding-cliente/REDISENO_ONBOARDING_UI_UX.md)). En demo conecta correo, notificaciones y opcionalmente Telegram/sitio web; Meta Ads/CAPI quedan ocultos y Simplia carga Chatwoot y las claves temporales. Al contratar, el negocio debe reemplazar obligatoriamente la clave temporal del bot por la suya. La IA del onboarding la paga Simplia; la app usa una clave de Simplia por cliente; el bot usa la clave temporal en demo y la del negocio al pagar ([modelo de costos](docs/architecture/Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md)). |
| Portal `/admin` | Panel interno de Simplia, 4 módulos: **Suscripciones** (directorio + detalle de cada negocio), **Activaciones** (revisión de pago inicial + conexión de Chatwoot), **Facturas** (historial de pago inicial + períodos recurrentes), **Planes** (precios/cupos + descuentos) — ver PROJECT_STATUS.md sección 13.5 |
| Executive Overview | Lectura ejecutiva inmediata del estado del sistema |
| Funnel / Conversion | Detectar dónde se pierden oportunidades en el pipeline |
| Operational Efficiency | Velocidad, SLA, backlog, disciplina operativa |
| Lead Action Queue | Qué leads necesitan acción humana hoy |
| Source / Campaign / Owner | Comparación de desempeño por canal, campaña y responsable |
| Trend Layer | Evolución temporal del sistema |
| Reporting / Exports | Descargar, compartir y automatizar reportes periódicos |

---

## Technology Stack

### Frontend
| Tecnología | Rol |
|---|---|
| **React 18** + **TypeScript** | UI y tipado estático |
| **Vite** + SWC | Build tool y dev server (puerto **8080**, no 5173) |
| **React Router DOM** | Ruteo SPA |
| **TanStack Query** | Server-state, cache, sincronización |
| **shadcn/ui** + **Radix UI** + **Tailwind CSS** | Sistema de componentes |
| **Recharts** | Visualizaciones |
| **xlsx** | Exportación a Excel |
| **Zod** + **React Hook Form** | Validación y formularios |

### Backend / Infraestructura
| Tecnología | Rol |
|---|---|
| **Supabase** | Auth, Postgres (multi-schema: `public`/`cw`/`bre`), Vault, Edge Functions (Deno) |
| **Chatwoot** | CRM conversacional — fuente principal de datos de leads, por-negocio |
| **Amazon SES** | Envío de correos (reportes + Auth de Supabase con plantillas de marca; migrado desde Resend el 2026-10-07, ver `docs/email/MIGRACION_RESEND_A_SES.md`) |
| **Python (Playwright + Scrapy)** | Worker de onboarding BRE (`workers/onboarding-bre/`) |
| **Google Cloud Run Jobs** | Despliegue on-demand del worker (código listo, ver PROJECT_STATUS.md) |
| **IndexedDB** | Cache local de snapshots de conversaciones |

---

## Project Architecture (FSD)

Feature-Sliced Design adaptado a principios de Clean Architecture / Ports & Adapters.

```
src/
├── app/            → Composición global: providers, router (AppRouter.tsx)
├── features/       → Slices de producto: dashboard, followup, scoring, reporting,
│                     conversations, import, meta-ads, manual-sale, onboarding-bre
├── domain/         → Tipos y reglas de negocio puras (sin React, sin Supabase)
├── application/    → Contratos de casos de uso (puertos)
├── infrastructure/ → Adaptadores: Chatwoot, Supabase, IndexedDB, mappers
├── shared/         → UI presentacional pura, sin lógica de negocio
├── components/     → Shell de la app (DashboardLayout, ProtectedRoute)
├── context/        → AuthContext, DashboardDataContext
├── pages/          → Login, Register, ForgotPassword, ResetPassword, Team, NotFound
└── services/       → StorageService (IndexedDB), ChatwootService
```

> **Regla de oro**: las dependencias solo fluyen hacia abajo. `features` puede usar `domain`, `application`, `infrastructure` y `shared`, pero nunca al revés. `supabase.from(...)` nunca aparece directo en un componente de UI.

| Layer | Puede importar de | No puede importar de |
|---|---|---|
| `domain/` | nada externo (solo tipos TS) | features, app, infrastructure, React |
| `application/` | `domain/` | features, infrastructure, React |
| `infrastructure/` | `domain/`, `application/` | features, componentes React |
| `features/` | `domain/`, `application/`, `infrastructure/`, `shared/` | otras features (salvo por puertos) |
| `shared/` | sin lógica de negocio | domain, features |
| `app/` | todo | — |

---

## Multi-tenancy en una línea

Cada negocio es una `organization` en `public.organizations`. Sus credenciales de Chatwoot/OpenAI viven cifradas en Supabase Vault (nunca en el navegador, nunca en `.env` compartido). El aislamiento de datos operativos (`cw.*`) se hace con RLS resolviendo `chatwoot_account_id → organization_id`. Detalle completo, incluyendo el hallazgo y cierre de una fuga de datos entre negocios, en [PROJECT_STATUS.md](PROJECT_STATUS.md#4-cómo-se-aísla-cada-negocio).

---

## Role-Based Access Control (RBAC)

7 roles (`public.app_role`), fuente de verdad en `src/domain/auth/permissions.ts`:

| Rol | Alcance |
|---|---|
| `platform_admin` | Simplia — gestiona múltiples negocios |
| `company_owner` | Dueño del negocio (quien se registró) |
| `company_admin` | Administrador del negocio |
| `project_admin` | Rol invitable de alcance acotado |
| `marketing` | Funnel, tendencias, calidad, reportes |
| `operator` | Solo seguimiento y rendimiento humano |
| `viewer` | Solo lectura |

`isAdmin(role)` (nunca `role === 'admin'` hardcodeado) determina acceso a paneles de configuración sensibles. Usuarios sin sesión o sin perfil caen en `operator` por seguridad.

---

## Directory Structure

```
simplia-leads-project/
├── src/
│   ├── app/                        # AppRouter, AppProviders
│   ├── application/                # Puertos y casos de uso
│   ├── components/
│   │   ├── DashboardLayout.tsx     # Shell principal (con botón "Equipo")
│   │   └── ProtectedRoute.tsx      # Gating de auth + onboarding
│   ├── context/                    # AuthContext, DashboardDataContext
│   ├── domain/
│   │   ├── auth/                   # Tipos y permisos RBAC
│   │   ├── billing/                # RUC ecuatoriano, cálculo de cargos por período
│   │   ├── conversation/, dashboard/, lead/, report/
│   ├── features/
│   │   ├── onboarding-bre/         # Wizard de onboarding con IA
│   │   ├── admin/                  # Portal interno /admin (platform_admin)
│   │   ├── dashboard/, followup/, scoring/, reporting/
│   │   ├── conversations/, import/, meta-ads/, manual-sale/
│   ├── infrastructure/
│   │   ├── chatwoot/                    # ChatwootClient (vía chatwoot-proxy)
│   │   └── supabase/                    # EdgeFunctionClient, TeamClient,
│   │                                     # OrganizationIntegrationsClient,
│   │                                     # AdminPortalClient, BillingClient...
│   ├── lib/                        # chatwootRuntimeConfig, adminViewContext, helpers
│   ├── pages/                      # Login, Register, ForgotPassword, Team...
│   ├── services/                   # StorageService (IndexedDB)
│   └── shared/ui/dashboard/        # Componentes presentacionales reutilizables
├── supabase/
│   ├── migrations/                 # migraciones SQL (public/cw/bre)
│   └── functions/                  # 13 Edge Functions (Deno)
├── workers/onboarding-bre/         # Worker Python (Playwright + Scrapy)
├── tests/                          # Tests unitarios por capa (Node test runner)
├── PROJECT_STATUS.md               # Estado completo, arquitectura, roadmap
└── CLAUDE.md                       # Guía para agentes de IA sobre este repo
```

---

## Product Features / Modules

Ver tabla completa en [PROJECT_STATUS.md](PROJECT_STATUS.md#31-frontend).

---

## Applied Design Patterns

1. **Feature-Sliced Design (FSD)** — organización por slices de producto, cada feature autónoma.
2. **Ports & Adapters (Hexagonal)** — `application/` define contratos, `infrastructure/` los implementa (Chatwoot, Supabase, IndexedDB).
3. **Tactical DDD** — value objects (`LeadStage`, `LeadScore`), lógica de negocio pura en `domain/`, vocabulario de negocio en nombres (`resolveLeadStage`).
4. **TanStack Query como capa de sincronización** — cache, revalidación, loading/error sin fetch manual.
5. **Context + Hooks** — `AuthContext`/`DashboardDataContext` orquestan estado global expuesto vía hooks.
6. **Snapshot pattern** — conversaciones de Chatwoot cacheadas en IndexedDB, sync periódico en background.
7. **Resolución tipada de atributos** — atributos de Chatwoot (`unknown`) resueltos con `UnknownRecord`, nunca `any`.
8. **Vault + Ports server-side** — secretos por-negocio nunca cruzan al cliente; se resuelven en Edge Functions vía funciones `security definer` restringidas a `service_role`.

---

## Setup and Startup

### Prerrequisitos
- Node.js `>= 18`
- Cuenta de Supabase con acceso al proyecto `imfgvtcqisknzuyzhsur`
- (Opcional, para el onboarding BRE local) Docker, para correr `workers/onboarding-bre`

### Pasos

```sh
# 1. Clonar el repositorio
git clone <REPOSITORY_URL>
cd simplia-leads-project

# 2. Instalar dependencias
npm install

# 3. Configurar variables de entorno
cp .env.example .env
# Editar .env: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY (proyecto imfgvtcqisknzuyzhsur),
# VITE_CHATWOOT_BASE_URL=https://app.chatwoot.com (fija, no cambia por negocio)

# 4. Levantar el servidor de desarrollo
npm run dev
```

La app queda en `http://localhost:8080`.

Para probar el flujo completo: `/checkout` → elegir plan (Starter/Growth/Scale) y ciclo mensual/anual, ingresar RUC (validado en el momento) y datos del negocio, aceptar T&C, subir un comprobante de transferencia → queda "pendiente de revisión" (`/checkout/status/:token` para seguir el estado) → Simplia aprueba el pago desde `/admin` → correo con el enlace de registro → `/register/:token` (correo ya viene fijo del checkout, solo se define la contraseña) → confirmar correo → `/login` → entra directo al onboarding BRE (un negocio = un proyecto) → wizard completo → paso "Activa tu dashboard" (el negocio configura su propia key de OpenAI + Meta Ads/CAPI; **nunca** ve Chatwoot) → pantalla de espera hasta que Simplia active Chatwoot desde `/admin` → dashboard → botón "Equipo" (solo el dueño del negocio) para invitar usuarios.

Para probar el lado de Simplia: entra con un usuario `platform_admin` a `/admin` → módulo **Activaciones** → sub-pestaña "Revisión de pago" (aprueba/rechaza el comprobante subido en `/checkout`) → sub-pestaña "Conexión Chatwoot" (conecta Chatwoot del negocio recién onboardeado) → módulo **Suscripciones** (directorio de negocios; abre el detalle de uno para ver/editar plan y estado, y usar "Ver dashboard" para entrar al dashboard real de ese negocio) → módulo **Facturas** (historial de pagos iniciales y períodos recurrentes) → módulo **Planes** (editar precios/cupos, crear códigos de descuento).

---

## Available Scripts

| Script | Descripción |
|---|---|
| `npm run dev` | Servidor de desarrollo (puerto 8080) |
| `npm run build` | Build de producción en `/dist` |
| `npm run preview` | Preview del build de producción |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run test:domain` / `test:application` / `test:infrastructure` / `test:features` | Tests por capa |
| `npm run test:unit` | Todos los tests unitarios |
| `npm run check` | Pipeline completo: typecheck → tests → build (correr antes de dar por terminado cualquier cambio) |

---

## Environment Variables

```env
# Supabase — fijo para el proyecto de producción, no cambia por negocio/cliente
VITE_SUPABASE_URL=https://imfgvtcqisknzuyzhsur.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...

# Chatwoot — la URL base es la misma para TODOS los negocios y para siempre.
# El token y el account ID de cada negocio NUNCA van aquí: viven cifrados en
# Supabase Vault y se resuelven server-side. Cada negocio los ingresa una
# sola vez en el paso final del onboarding.
VITE_CHATWOOT_BASE_URL=https://app.chatwoot.com
```

Secretos de Edge Functions (globales de Simplia vs. por-negocio en el vault) documentados con el comando exacto `supabase secrets set` en [`.env.example`](.env.example) y en detalle en [PROJECT_STATUS.md, sección 8](PROJECT_STATUS.md#8-secretos).

> ⚠️ **Nunca** commitear `.env` con credenciales reales. Está en `.gitignore`.

---

## Database (Supabase)

Tres schemas: `public` (identidad, tenancy, vault), `cw` (estado operativo de Chatwoot, RLS multi-tenant), `bre` (onboarding BRE, solo `service_role`). Detalle completo de tablas y RLS en [PROJECT_STATUS.md, sección 3.2](PROJECT_STATUS.md#32-base-de-datos).

```sh
# Aplicar migraciones (requiere Supabase CLI vinculado al proyecto)
npx supabase db push
```

---

## Edge Functions

13 funciones en `supabase/functions/` (Deno) — incluye `payments-onboarding-api`, que atiende tanto el checkout público (`/checkout`) como las acciones de revisión de pago que usa `/admin` → Activaciones — 3 de ellas disparadas por `pg_cron` en vez de por el frontend (sincronización diaria de Chatwoot, envío de reportes programados, archivo histórico horario) — más 2 `pg_cron` jobs de facturación que ejecutan funciones SQL directamente, sin pasar por una Edge Function (metering de SQLs/WhatsApp, cierre de período). Listado completo con responsabilidades y frecuencias en [PROJECT_STATUS.md, sección 3.3](PROJECT_STATUS.md#33-edge-functions) y [sección 11](PROJECT_STATUS.md#11-crons-y-datos-vivos).

```sh
# Desplegar una función
npx supabase functions deploy <nombre> --project-ref imfgvtcqisknzuyzhsur
```

---

## Bot conversacional (n8n)

Cada negocio tiene una conversación de Chatwoot (ej. WhatsApp) atendida por un bot que corre en una instancia de **n8n externa** — no está en este repo, no tiene archivo fuente versionado. Agenda citas, guarda memoria de la conversación con IA, y envía eventos de conversión a Meta CAPI. Se documenta en detalle en [N8N_WORKFLOW.md](N8N_WORKFLOW.md), incluyendo cómo detecta automáticamente de qué negocio es cada conversación entrante y la lista de pendientes conocidos.

---

## Onboarding BRE Worker

`workers/onboarding-bre/`: worker Python (Playwright + Scrapy) que scrapea la presencia pública de un negocio. No puede ser Edge Function (Deno no soporta navegador headless, timeout insuficiente) — ver justificación técnica en [PROJECT_STATUS.md, sección 6.5](PROJECT_STATUS.md#65-worker-de-scraping). El resto del flujo de onboarding (nombrar el proyecto, webhooks automáticos, las 3 integraciones que configura el propio negocio y la activación manual de Chatwoot por parte de Simplia) está en [sección 6.1–6.4](PROJECT_STATUS.md#6-onboarding).

```sh
cd workers/onboarding-bre
docker build -t simplia/onboarding-bre-worker .
docker run --rm --env-file .env simplia/onboarding-bre-worker
```

---

## Tests

```
tests/
├── domain/             # leadRules, conversationRules, permissions,
│                       # rucValidation, billingRules
├── application/         # dashboardViewModel
├── infrastructure/      # conversationMapper
└── features/             # followup, scoring, reportExport, reportCatalog,
                           # aiReportPrompt, metaAdsInsights, onboardingBreModel,
                           # adminPortalModel
```

```sh
npm run test:unit
```

El worker Python tiene su propia suite: `cd workers/onboarding-bre && pytest`.

---

## Code Conventions

- **Idioma del código**: inglés (identificadores, comentarios técnicos, nombres).
- **Idioma de producto**: español (copy visible al usuario, nombres de KPIs, labels de UI).
- **Imports**: alias `@/` para rutas absolutas desde `src/`.
- **Tipos**: sin `any` en código nuevo — usar `unknown`/`UnknownRecord` y validar explícitamente.
- **Componentes en `shared/ui/`**: puramente presentacionales, sin lógica de negocio.
- **Secretos**: nunca en el navegador; decidir explícitamente si son globales o por-negocio (vault) antes de escribir código.
- **Multi-tenancy por diseño**: cualquier tabla/función nueva que toque datos operativos debe considerar `organization_id` desde el diseño, no como parche después.

Ver la lista completa de principios de desarrollo a mantener en [PROJECT_STATUS.md, sección 10](PROJECT_STATUS.md#10-principios).

---

## Deployment

El frontend productivo se publica como **Cloudflare Worker de assets estáticos**
(`simplia-leads-saas`) mediante `wrangler.jsonc`; `assets.not_found_handling =
"single-page-application"` conserva los deep-links de React Router. `vercel.json`
permanece como configuración histórica/alternativa, pero no es el destino
productivo vigente. Backend en Supabase (Edge Functions + Postgres). Worker de
onboarding BRE: hoy local/Docker, con Google Cloud Run Jobs listo para activar
(ver [PROJECT_STATUS.md, sección 6.5](PROJECT_STATUS.md#65-worker-de-scraping)).

```sh
npm run deploy:prod                    # producción: solo desde main sincronizado; corre check, revisa el build y comprueba simplialeads.com
npm run deploy:staging                 # pruebas: Worker simplia-leads-saas-pruebas en pruebas.simplialeads.com
npm run deploy:staging -- --dry-run    # ensayo de pruebas: compila y revisa, sin publicar
```

Pruebas compila con `.env.staging` en su propia carpeta (`dist-staging/`), así que nunca
pisa el build ni el Worker de producción. Reglas y evidencia en
[docs/operacion/ENTORNO_DE_PRUEBAS.md §13](docs/operacion/ENTORNO_DE_PRUEBAS.md).

El manual completo de monitoreo de proveedores, incluido su runbook de
producción, vive en
[docs/provider-status/](docs/provider-status/README.md).
