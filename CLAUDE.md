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
- **onboarding-bre** — AI-driven business-context onboarding: scrapes a business's public presence (site, social) and builds a normalized context/prompt used elsewhere in the product. Talks to its own Edge Function via `src/infrastructure/supabase/EdgeFunctionClient.ts`, routed at `/onboarding-bre` and `/onboarding-bre/:projectId` in `AppRouter.tsx`. See `ONBOARDING_BRE_MIGRATION.md` for the schema/migration history. LinkedIn as a source is UI-disabled ("Próximamente"). The final wizard stage (`ConnectStep`) requires the business to self-configure exactly 3 integrations — **its own OpenAI API key**, Meta Ads Insights, Meta CAPI (Opción B: each client pays/owns its AI usage) — staged in `public.organization_pending_meta_configs` since the Chatwoot account doesn't exist yet. Chatwoot is never shown to the business at all: once the 3 are done, the step calls `request_activation` (idempotent, emails Simplia) and shows a waiting state until `/admin` connects Chatwoot, at which point the staged Meta config is copied into `cw.meta_ads_configs`/`cw.meta_capi_configs` and the dashboard unlocks. `platform_admin` sees a different message here ("gestiona desde /admin") instead of the business form.
- **admin** — Simplia's internal portal at `/admin`, platform_admin-only. Two tabs: "Activaciones pendientes" (businesses whose 3 integrations are done and wait for Simplia to create their Chatwoot account — badge shows "Completas"/"Pendientes"; entering token+account id there reuses the same webhook/vault write path, copies the staged Meta config, and sends the customer a Resend activation email) and "Suscripciones" (plan/status/current-period SQL+WhatsApp usage per business, with manual plan/status changes, "Ver onboarding" link, and **"Ver dashboard"** — see below). Backed by `admin_*` actions in `organization-integrations-api` via `src/infrastructure/supabase/AdminPortalClient.ts`. Replaces a removed legacy mechanism that auto-created a `company_admin` login per project with `email = password = slug(business name)` — deleted for being a predictable-credential security liability; `/admin` is now the only path for Simplia to access a business.
- **`/admin` "Ver dashboard" (view-as)** — lets `platform_admin` (who owns no organization) open a business's REAL dashboard, not a summary. Mechanism: `src/lib/adminViewContext.ts` holds an in-memory `{ organizationId, chatwootAccountId }` target (never persisted); `src/lib/supabase.ts`'s custom `fetch` attaches `x-admin-view-account`/`x-admin-view-organization` headers, but **only** to `/rest/v1/*` and to the specific Edge Functions patched to read them (`chatwoot-proxy`, `organization-integrations-api`, `generate-ai-report`, `invite-organization-member`) — other functions are untouched. `public.is_member_of_chatwoot_account()` (migration `20260707150000`, the single choke-point every `cw.*` RLS policy calls) restricts platform_admin to exactly that account when the header is present, instead of its usual blanket bypass — verified end-to-end with injected cross-tenant test rows before/after. Route: `/admin/organizations/:organizationId/dashboard` (`AdminOrgDashboardView.tsx`), banner-gated, clears the target on unmount/logout/user-change. **Gotcha for future header-merging code**: `postgrest-js` passes `init.headers` to custom `fetch` as a real `Headers` instance — `{...init.headers}` silently drops every header (Authorization included) because `Headers` doesn't expose entries as enumerable own properties. Always merge via `new Headers(init?.headers)` + `.set(...)`, never object-spread. (This exact bug shipped once and broke Meta Ads/live Chatwoot/the admin's own role resolution simultaneously — see `git log` for `src/lib/supabase.ts`.) **Gotcha for `chatwootAccountId` during an active view-as session**: `AuthContext.checkOnboardingStatus(orgId)` runs on every profile re-resolution, including Supabase's automatic access-token refresh — not just on login. A `platform_admin` owns no organization, so that re-resolution always sees `orgId = null`; its early-return branch used to unconditionally call `setChatwootAccountId(null)`, silently clobbering the business's account id that `AdminOrgDashboardView` had set for the view-as session, mid-session, on a timer neither component controls. Fixed by checking `getAdminViewTarget()` (`src/lib/adminViewContext.ts`) before clearing it — see `PROJECT_STATUS.md` section 14.6.

### Backend (Supabase)

- **Auth**: Supabase Auth + RLS (Row Level Security).
- **Postgres schemas** (multi-schema, not single-schema): `public` (identity, tenancy/organizations, users, integrations, n8n runtime tables), `bre` (onboarding BRE: AI Brain, scraping, candidate prompts, deterministic matcher, technical review — no direct `anon`/`authenticated` access, only via `onboarding-bre-api` with `service_role`), `cw` (Chatwoot operational state, reports, metrics, sync, plus legacy archive tables).
- **Migrations**: `supabase/migrations/*.sql`, applied via Supabase CLI (`supabase db push` or `npx supabase db push --linked --yes`).
- **Edge Functions** (`supabase/functions/`, 12 total): `generate-ai-report`, `send-scheduled-reports`, `chatwoot-sync`, `chatwoot-repair-conversations`, `chatwoot-label-webhook`, `chatwoot-proxy`, `meta-capi`, `meta-campaign-insights`, `onboarding-bre-api` (deployed with `--no-verify-jwt`; authenticates internally via user JWT or `x-bre-worker-secret`), `organization-integrations-api`, `invite-organization-member`, `archive-onboarding-live-data`, shared helpers in `supabase/functions/_shared/`.
- **`pg_cron` jobs** (defined in migrations, not external schedulers): `sync-chatwoot-diario` (daily 05:01 UTC → `chatwoot-sync`), `send-scheduled-reports` (every 5 min), `archive-onboarding-live-data` (hourly at :59 → copies `public.n8n_*`/`scheduled_appointments`, the bot's live tables, into the `cw.*` historical archive per-business at that business's own local end-of-day), `billing-qualified-leads-metering` (every 15 min → `public.run_qualified_leads_metering()`), `billing-close-due-periods` (daily 05:10 UTC → `public.close_due_billing_periods()`). Full detail in `PROJECT_STATUS.md`, section 11.
- **Subscriptions/billing** (migrations `20260706122000`–`20260706125000` + `20260707120000`): registration provisions `organization_subscriptions` (plan from `subscription_plans`, anniversary renewal) + `organization_billing_profiles` (Ecuadorian RUC validated in-trigger by `public.is_valid_ec_ruc`, mirror of `src/domain/billing/ruc.ts` — keep both in sync) via `handle_new_user`. Billing is **per ORGANIZATION (negocio), never per BRE project**: one Chatwoot account, one dashboard and one subscription per org; a business wanting a separately-billed second bot/dashboard registers another organization. Billable "SQLs calificados" = FIRST time a conversation gains an org sqlTag (`public.billing_qualified_leads`, monotonic — deliberately different from the current-state dashboard KPI); billable WhatsApp = outgoing non-private messages in WhatsApp conversations (`public.count_whatsapp_messages`, counted live from `cw.messages` — SECURITY DEFINER and exposed via `/rest/v1/rpc/`, so it must guard with `auth.role() = 'service_role' or is_organization_member(p_organization_id) or check_is_platform_admin()` same as its sibling helpers; it shipped without that guard, letting any authenticated user read any other org's WhatsApp volume, fixed 2026-07-09 in migration `20260709170000`). Periods close on the renewal date into `public.organization_billing_periods` snapshots (base + SQL extras + WhatsApp extras). Plans/prices/quotas/fees are DB data (parameterizable), seeded from the "Opción B" pricing model: Starter $149/30 SQLs/$4.50 + 200 msgs/$0.05, Growth $549/150/$4.00 + 1200/$0.04 (popular), Scale $1099/350/$3.50 + 3000/$0.035 (IVA incluido); onboarding fee $800 único / 2×$450 / 12×$85 + IVA. **IA/OpenAI la paga cada cliente con su propia key** (vault `openai_api_key` per org — one of the 3 required onboarding integrations, see the onboarding-bre bullet above; can also be entered/replaced later from the reporting panel; global `OPENAI_API_KEY` remains a fallback for orgs that haven't set theirs yet). Suspended/canceled subscriptions block the dashboard in `ProtectedRoute`. `/admin` can delete a business entirely via `public.purge_organization_data` (admin_delete_organization action; platform admins and multi-org users survive by design).
- Multi-tenancy isolation comes from `organization_id`/`project_id` columns, not schema separation — schemas separate domains and reduce coupling, not tenants.
- **Chatwoot credential resolution gotcha (found + fixed 2026-07-09)**: `chatwoot-sync` (the daily `sync-chatwoot-diario` reconciliation) and `chatwoot-repair-conversations` (fired after every manual lead workflow update, see `useLeadWorkflowUpdate.ts`) read Chatwoot account id/API token from global env vars (`VITE_CHATWOOT_ACCOUNT_ID`/`VITE_CHATWOOT_API_TOKEN`) instead of resolving them per-organization. Those env vars were never set on the Edge Functions (correctly — they shouldn't exist as backend secrets, see Environment variables above), so both functions threw immediately on every invocation, before writing a single row — meaning `cw.conversations_current`/`cw.messages`/`cw.contacts_current` were **empty since the project's creation**, silently, because `pg_cron`'s "succeeded" status only confirms the HTTP call was dispatched, not that the function did anything. Real-time updates via `chatwoot-label-webhook` (which already resolved credentials correctly) still hit `conversations_current`'s FK into `contacts_current` and failed too, since sync never seeded any contacts. Fixed by having both functions resolve `chatwoot_account_id` from `organization_chatwoot_accounts` and the API token via `get_organization_secret(organization_id, 'chatwoot_api_token')`, looping over every registered organization (`chatwoot-sync`) or resolving the caller's own org from their JWT with a fallback to the conversation's already-known account (`chatwoot-repair-conversations`); `chatwoot-label-webhook`/`chatwoot-repair-conversations` also now upsert the contact before the conversation to satisfy that FK for brand-new leads. **If `cw.conversations_current`/`messages` ever look emptier than expected again, check `cw.sync_runs` first** — an empty table there (not just old rows) means `chatwoot-sync` is dying before it even logs a "running" row, same class of bug.
- **Meta CAPI/Ads gotcha**: any new call to the `meta-capi`/`meta-campaign-insights` Edge Functions from the frontend MUST resolve `accountId` via `requireChatwootAccountId()` (`src/lib/chatwootRuntimeConfig.ts`) — never the old `getChatwootAccountId() ?? undefined` pattern. Two past bugs: (1) clients shipped without resolving it at all, so the backend always resolved an empty account and reported "not configured" even when a business's config was saved correctly; (2) `getChatwootAccountId()` can legitimately be `null` for a moment (right after login, or whenever `AuthContext` re-resolves the profile — e.g. a Supabase token refresh, see the `/admin` "Ver dashboard" gotcha above), and `?? undefined` silently let that null through as `accountId: 0` — the backend then read/wrote a real `account_id = 0` row in `cw.meta_ads_configs`/`cw.meta_capi_configs` instead of failing, corrupting a business's saved config. `requireChatwootAccountId()` throws instead, and both Edge Functions now also reject `accountId <= 0` server-side as defense in depth. Read hooks (`useMetaCampaignInsights`/`useMetaAdsCampaignConfig`) must additionally gate `enabled` on `useChatwootAccountId()` — a reactive hook backed by a subscriber pattern in `chatwootRuntimeConfig.ts`, since `getChatwootAccountId()` alone won't re-render a component when it resolves.

### Onboarding BRE worker (`workers/onboarding-bre/`)

Standalone Python (FastAPI-style, Dockerized) worker that polls the `bre_scrape_jobs` queue, scrapes public business content (site + social), and returns normalized documents/evidence/context to `onboarding-bre-api`. Never uses paid proxies, personal accounts, or CAPTCHA solving; blocked platforms (Facebook/LinkedIn/TikTok/Instagram) return `platform_blocked` rather than fabricated data. Run via `docker build`/`docker run --env-file .env`.

### Brand identity (auth pages + transactional email)

`Login.tsx`/`Register.tsx`/`ForgotPassword.tsx`/`ResetPassword.tsx` share one visual language: navy `#152252` header/panel with the "Simplia**Leads**" wordmark (the "Leads" half in amber `hsl(45,93%,58%)`), white content area, `font-display` (DM Sans) for headings. Register's plan cards surface `included_qualified_leads`/`included_whatsapp_messages` as the primary differentiator, not just price. Reuse this palette for any new auth-adjacent page — don't reach for the dashboard's `--primary` blue alone. Resend emails share a matching HTML template (`renderSimpliaEmail` in `supabase/functions/_shared/resend.ts`); GoTrue's own auth emails (confirmation/recovery/invite/magic-link/email-change) carry the same look, set once via the Management API (`config/auth` → `mailer_templates_*_content`), not from a migration — there's no SQL record of them, edit via that API again if they need to change.

### Conversational bot (n8n) — external, not in this repo

Each business's Chatwoot conversation is handled by a bot running on an **external n8n instance** — no source file to read here. It schedules appointments, keeps chat memory, and sends Meta CAPI conversion events, all read/written directly against `public.n8n_chat_histories`/`public.scheduled_appointments`/`public.n8n_followups_sent`/`public.n8n_error_logs` (the "live" copy the dashboard never reads directly — see `cw.*` archive above). Full audit trail, the automatic per-business resolution pattern ("Resolve Business" → "Variables" node), and known pending fixes are documented in `N8N_WORKFLOW.md` — read it before answering any question about that workflow or auditing a pasted JSON export of it.

## Environment variables

Copy `.env.example` to `.env`. Key groups:
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` — Supabase frontend config. Fixed for the repo's single production project: do not change per business/client and are not rotated per environment (prod/stage).
- `VITE_CHATWOOT_BASE_URL` — shared across all businesses, forever; not environment-dependent (prod/stage/etc.). This is the only Chatwoot value still read from a frontend env var.
- `VITE_CHATWOOT_API_TOKEN`, `VITE_CHATWOOT_ACCOUNT_ID` — **legacy, no longer set anywhere.** The frontend resolves the account id per-organization at runtime (`src/lib/chatwootRuntimeConfig.ts`, populated by `AuthContext` after login), never from a build-time env var (`src/config.ts` documents this explicitly). The API token is never in frontend code at all — it's a per-org Supabase Vault secret (`chatwoot_api_token`, `public.organization_chatwoot_accounts` + `get_organization_secret`) resolved server-side. `chatwoot-sync` and `chatwoot-repair-conversations` Edge Functions used to read these two as global env vars — a leftover single-tenant pattern that meant neither function ever wrote a single row once the project went multi-tenant (see the "Chatwoot credential resolution gotcha" below); fixed 2026-07-09 to resolve per-organization like everything else.
- OpenAI, Meta Ads, and BRE worker secrets (`OPENAI_API_KEY`, `BRE_WORKER_SECRET`, `BRE_NORMALIZATION_MODEL`, `BRE_VALIDATION_MODEL`, `META_*`) must be set via `supabase secrets set ...`, never as `VITE_*` / never exposed to the frontend. `OPENAI_API_KEY` is GLOBAL (Simplia pays for all businesses); the per-business `openai_api_key` vault entry is legacy and no longer collected anywhere in the UI.
- Per-business API keys (e.g. client-specific Meta/Chatwoot tokens) belong in the database linked to `organization_id`/`bre_project_id`, not as global Supabase secrets. Chatwoot credentials are entered by Simplia staff in `/admin` (never by the business).

## Conventions

- **Code language**: English for identifiers, technical comments, function/type names.
- **Product language**: Spanish for user-visible copy, KPI names, UI labels.
- **Imports**: use the `@/` alias for absolute paths from `src/` (configured in `tsconfig.app.json` and `vite.config.ts`).
- **Types**: no `any` for new code — use `unknown` or `UnknownRecord` and validate explicitly. Existing `any` usage is a lint warning (migration gate); new `domain/` and `infrastructure/` code must be fully typed.
- **Components in `shared/ui/`**: purely presentational, no business logic.
- New features: domain types/rules first (`src/domain/`), then infrastructure adapters + application hooks, then feature UI in an isolated `src/features/<name>/` folder. Don't import components across features — promote shared pieces to `src/shared/`.
- When inspecting the live Supabase schema (tables, RLS), prefer the Supabase MCP tools over assumptions.
