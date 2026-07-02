# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

SimpliaLeads Dashboard is a React/TypeScript SPA that acts as an **operational commercial control system** on top of Chatwoot (conversational CRM) and Supabase (BaaS). It is not a static BI tool — it drives lead control, conversion-funnel analysis, manual follow-up, scoring, and automated reporting for sales/operations teams. It is evolving into a multi-tenant SaaS (`organization_id` / `project_id` based isolation), and recently absorbed an "Onboarding BRE" sub-product (an AI-driven business-context onboarding pipeline with its own Python worker and Edge Function API).

## Commands

```sh
npm run dev              # Vite dev server at http://localhost:8080 (see vite.config.ts; README says 5173 but actual port config is 8080)
npm run build             # Production build to /dist
npm run build:dev         # Development-mode build
npm run preview            # Preview the production build
npm run lint               # ESLint
npm run typecheck          # tsc -p tsconfig.app.json --noEmit (no emit)
npm run check               # typecheck → test:unit → build (full pipeline, run before considering work done)
```

Tests are plain Node.js test runner scripts (`.test.mjs`, no browser/Vitest needed) organized by architecture layer:

```sh
npm run test:domain          # tests/domain/*.test.mjs (leadRules, conversationRules, permissions)
npm run test:application     # tests/application/dashboardViewModel.test.mjs
npm run test:infrastructure  # tests/infrastructure/conversationMapper.test.mjs
npm run test:features        # tests/features/*.test.mjs (followup, scoring, reportExport, reportCatalog, aiReportPrompt, metaAdsInsights, onboardingBreModel)
npm run test:unit            # all of the above in sequence
```

To run a single test file directly: `node tests/domain/leadRules.test.mjs`.

There is also a Python worker (`workers/onboarding-bre/`) with its own pytest suite (`workers/onboarding-bre/tests/`) — install via `requirements.txt`, run with `pytest` from that directory.

## Architecture

The project follows **Feature-Sliced Design (FSD)** adapted with **Clean Architecture / Ports & Adapters** principles. The goal: protect commercial business domain logic from UI and infrastructure details.

```
src/
├── app/            → Global composition: providers, router (AppRouter.tsx), error/lazy boundaries
├── features/       → Product slices: dashboard, followup, scoring, reporting, conversations, import,
│                     meta-ads, manual-sale, onboarding-bre
├── domain/         → Pure types and business rules (NO React, NO Supabase, NO browser APIs)
├── application/    → Use case contracts and ports (interfaces) bridging infra → UI
├── infrastructure/ → Adapters: Chatwoot API client, Supabase client, IndexedDB, mappers, EdgeFunctionClient
├── shared/         → Cross-cutting, presentation-only components (no business logic) — src/shared/ui/dashboard
├── components/     → App shell (DashboardLayout.tsx), ProtectedRoute
├── context/        → DashboardDataContext, AuthContext (global state)
├── hooks/          → Reusable cross-feature hooks
├── lib/            → Legacy/transition helpers being migrated into proper layers
├── pages/          → Route-level page components (Login, NotFound, DashboardPage...)
└── services/       → StorageService (IndexedDB), ChatwootService
```

### Golden rule: dependencies only flow downward

| Layer | Can import from | Cannot import from |
|---|---|---|
| `domain/` | nothing external (TS types only) | features, app, infrastructure, React |
| `application/` | `domain/` | features, infrastructure, React |
| `infrastructure/` | `domain/`, `application/` | features, React components |
| `features/` | `domain/`, `application/`, `infrastructure/`, `shared/` | other features (except via ports) |
| `shared/` | no business logic | domain, features |
| `app/` | everything | — |

UI components render view models and dispatch intents; they do not own integration details. `supabase.from(...)` calls must never appear directly in UI components — UI calls hooks (`application/`), which call services (`infrastructure/`).

### Design patterns in use

- **Ports & Adapters**: `application/` defines TS interfaces (ports); `infrastructure/` implements them as adapters translating Chatwoot/Supabase/IndexedDB payloads to domain types.
- **Tactical DDD**: value objects like `LeadStage`, `LeadScore`, `ChannelType`; pure domain functions named with business vocabulary (`resolveLeadStage`, `normalizeLabels`).
- **TanStack Query** as the server-state synchronization layer (cache, revalidation, loading/error states) for Supabase/Chatwoot data.
- **Context + Hooks**: `DashboardDataContext` orchestrates data aggregation from IndexedDB snapshot + Supabase, exposed via `useDashboardData`.
- **Snapshot pattern**: Chatwoot conversations sync into IndexedDB via `StorageService`; dashboards read the local snapshot for performance, with periodic background sync.
- **Type-safe attribute resolution**: Chatwoot contact/conversation attributes arrive as `unknown` and are resolved safely in `domain/lead/leadAttributes.ts` using `UnknownRecord` (never `any`), with pure deterministic functions.

### RBAC (Role-Based Access Control)

3-tier role system, source of truth in `src/domain/auth/permissions.ts`:
- `platform_admin` — Simplia admins managing multiple companies / global settings.
- `company_admin` — client admins with full visibility into their company's dashboard.
- `operator` — restricted end-users (e.g. sales agents), limited to specific tabs (e.g. "Seguimiento", "Rendimiento Humano").

Roles live in `public.user_profiles`, linked to `auth.users`. Use the centralized `isAdmin(role)` helper for gating — never hardcode `role === 'admin'` checks. Unauthenticated users / missing profiles default to `operator` for safety.

### Product features (`src/features/`)

- **dashboard** — Executive Overview (KPIs), FunnelLayer (pipeline drop-off), OperationalEfficiency (SLA/speed), TrendLayer/HistoricalTrendLayer, PerformanceLayer (channel/campaign/owner comparison).
- **followup** — Lead Action Queue: prioritized actionable work queue with priority/status/channel/owner filters, SLA/urgency badges, manual workflow updates.
- **scoring** — Lead scoring engine, score KPIs, distribution, risk profiles.
- **reporting** — Manual CSV/Excel export, scheduled report configuration + email delivery (AI-generated reports via Edge Functions).
- **conversations** — Synchronized Chatwoot conversation view with filtering/history.
- **import** — Bulk lead import wizard from Excel with column mapping/validation.
- **meta-ads** — Meta (Facebook) Ads campaign insights and CAPI configuration.
- **manual-sale** — Manual registration of prospects/sales.
- **onboarding-bre** — AI-driven business-context onboarding: scrapes a business's public presence (site, social) and builds a normalized context/prompt used elsewhere in the product. Talks to its own Edge Function via `src/infrastructure/supabase/EdgeFunctionClient.ts`, routed at `/onboarding-bre` and `/onboarding-bre/:projectId` in `AppRouter.tsx`. See `ONBOARDING_BRE_MIGRATION.md` for the schema/migration history.

### Backend (Supabase)

- **Auth**: Supabase Auth + RLS (Row Level Security).
- **Postgres schemas** (multi-schema, not single-schema): `public` (identity, tenancy/organizations, users, integrations, n8n runtime tables), `bre` (onboarding BRE: AI Brain, scraping, candidate prompts, deterministic matcher, technical review — no direct `anon`/`authenticated` access, only via `onboarding-bre-api` with `service_role`), `cw` (Chatwoot operational state, reports, metrics, sync, plus legacy archive tables).
- **Migrations**: `supabase/migrations/*.sql`, applied via Supabase CLI (`supabase db push` or `npx supabase db push --linked --yes`).
- **Edge Functions** (`supabase/functions/`): `generate-ai-report`, `send-scheduled-reports`, `chatwoot-sync`, `chatwoot-repair-conversations`, `chatwoot-label-webhook`, `meta-capi`, `meta-campaign-insights`, `onboarding-bre-api` (deployed with `--no-verify-jwt`; authenticates internally via user JWT or `x-bre-worker-secret`), shared helpers in `supabase/functions/_shared/`.
- Multi-tenancy isolation comes from `organization_id`/`project_id` columns, not schema separation — schemas separate domains and reduce coupling, not tenants.

### Onboarding BRE worker (`workers/onboarding-bre/`)

Standalone Python (FastAPI-style, Dockerized) worker that polls the `bre_scrape_jobs` queue, scrapes public business content (site + social), and returns normalized documents/evidence/context to `onboarding-bre-api`. Never uses paid proxies, personal accounts, or CAPTCHA solving; blocked platforms (Facebook/LinkedIn/TikTok/Instagram) return `platform_blocked` rather than fabricated data. Run via `docker build`/`docker run --env-file .env`.

## Environment variables

Copy `.env.example` to `.env`. Key groups:
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` — Supabase frontend config. Fixed for the repo's single production project: do not change per business/client and are not rotated per environment (prod/stage).
- `VITE_CHATWOOT_BASE_URL` — shared across all businesses, forever; not environment-dependent (prod/stage/etc.).
- `VITE_CHATWOOT_API_TOKEN`, `VITE_CHATWOOT_ACCOUNT_ID` — per-business: change with each client and must be reconfigured when onboarding a new one.
- OpenAI, Meta Ads, and BRE worker secrets (`OPENAI_API_KEY`, `BRE_WORKER_SECRET`, `BRE_NORMALIZATION_MODEL`, `BRE_VALIDATION_MODEL`, `META_*`) must be set via `supabase secrets set ...`, never as `VITE_*` / never exposed to the frontend.
- Per-business API keys (e.g. client-specific Meta/Chatwoot tokens) belong in the database linked to `organization_id`/`bre_project_id`, not as global Supabase secrets.

## Conventions

- **Code language**: English for identifiers, technical comments, function/type names.
- **Product language**: Spanish for user-visible copy, KPI names, UI labels.
- **Imports**: use the `@/` alias for absolute paths from `src/` (configured in `tsconfig.app.json` and `vite.config.ts`).
- **Types**: no `any` for new code — use `unknown` or `UnknownRecord` and validate explicitly. Existing `any` usage is a lint warning (migration gate); new `domain/` and `infrastructure/` code must be fully typed.
- **Components in `shared/ui/`**: purely presentational, no business logic.
- New features: domain types/rules first (`src/domain/`), then infrastructure adapters + application hooks, then feature UI in an isolated `src/features/<name>/` folder. Don't import components across features — promote shared pieces to `src/shared/`.
- When inspecting the live Supabase schema (tables, RLS), prefer the Supabase MCP tools over assumptions.
