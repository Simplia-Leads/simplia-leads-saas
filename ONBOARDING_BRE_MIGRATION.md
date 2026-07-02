# Migración Onboarding BRE a Simplia Leads Project

## Decisión de arquitectura

Mantener schemas separados es la opción recomendada para el SaaS:

- `public`: identidad, tenancy, organizaciones, usuarios, integraciones y tablas runtime usadas por n8n.
- `bre`: onboarding operativo, AI Brain, scraping, prompt candidato, matcher determinístico y revisión técnica.
- `cw`: estado operativo de Chatwoot, reportes, métricas y sincronización.

No se recomienda poner todo en un solo schema. En SaaS, el aislamiento real debe venir de `organization_id` y `project_id`, mientras que los schemas separan dominios y reducen acoplamiento.

## Archivos migrados al repo

- `src/features/onboarding-bre/`
- `src/infrastructure/supabase/EdgeFunctionClient.ts`
- `supabase/functions/onboarding-bre-api/`
- `workers/onboarding-bre/`
- `tests/features/onboardingBreModel.test.mjs`
- Rutas `/onboarding-bre` y `/onboarding-bre/:projectId` en `src/app/AppRouter.tsx`

## Migraciones agregadas

- `20260420000000_base_public_cw.sql`
  - Crea base mínima de `public` y `cw` para un proyecto Supabase nuevo.
  - No inserta datos de usuarios ni correos de ejemplo.

- `20260612163904_onboarding_bre_base_context.sql`
  - Crea schema `bre`, bucket `bre-raw`, cola `bre_scrape_jobs` y tablas base.

- `20260616174635_onboarding_bre_operational_mvp.sql`
  - Crea objetivo operativo, sedes, agenda, campos del lead, prompt versions y matcher versions.

- `20260618113000_relax_agenda_checks_for_appointments.sql`
  - Ajusta reglas de agenda para citas.

- `20260624133034_add_lead_field_capture_timing.sql`
  - Agrega lógica de cuándo pedir campos del lead.

- `20260630115500_saas_app_roles.sql`
  - Agrega roles SaaS al enum `public.app_role`.

- `20260630120000_saas_tenancy_runtime.sql`
  - Crea `organizations`, `organization_members`, invitaciones y tablas runtime sin sufijo `_test`.
  - Agrega `organization_id` a `bre.projects`.
  - Agrega `appointment_timezone` a `bre.locations`.

- `20260630121000_cw_archived_legacy_tables.sql`
  - Crea las 6 tablas de archivo legacy de Chatwoot sin ejecutar limpiezas ni deletes.
  - Deja `cw` con 37 tablas + 2 vistas = 39 objetos.

## Tablas públicas canónicas

Las tablas antiguas con `_test` se reemplazan por:

- `public.n8n_error_logs`
- `public.n8n_chat_histories`
- `public.n8n_followups_sent`
- `public.scheduled_appointments`
- `public.integration_project_ids`
- `public.user_profiles`
- `public.organizations`
- `public.organization_members`
- `public.organization_invitations`

## Comandos Supabase

Configura el token de acceso en la terminal, sin escribirlo en archivos:

```powershell
$env:SUPABASE_ACCESS_TOKEN = "<supabase-access-token>"
npx supabase link --project-ref hnvnkzbybdsgjfgugfce
```

Para aplicar migraciones remotas:

```powershell
npx supabase db push --linked --yes
```

Despliega la Edge Function BRE:

```powershell
npx supabase functions deploy onboarding-bre-api --no-verify-jwt --project-ref hnvnkzbybdsgjfgugfce --use-api
```

Configura secrets globales del SaaS:

```powershell
npx supabase secrets set BRE_WORKER_SECRET="<secret>" --project-ref hnvnkzbybdsgjfgugfce
npx supabase secrets set OPENAI_API_KEY="<openai-api-key>" --project-ref hnvnkzbybdsgjfgugfce
npx supabase secrets set BRE_NORMALIZATION_MODEL="gpt-5.4" --project-ref hnvnkzbybdsgjfgugfce
npx supabase secrets set BRE_VALIDATION_MODEL="gpt-5.4-mini" --project-ref hnvnkzbybdsgjfgugfce
```

Las API keys por negocio no deben vivir como secrets globales si cambian por cliente. Deben guardarse desde onboarding o configuración del negocio, ligadas a `organization_id` y, si aplica, a `bre_project_id`.

## Nota Supabase 2026

En proyectos Supabase nuevos, las tablas nuevas en `public` ya no se exponen automáticamente en Data API. Revisa en el dashboard los schemas expuestos que necesite la app:

- `public`
- `cw`
- `bre`

`bre` no concede acceso directo a `anon` ni a `authenticated`; la operación pasa por `onboarding-bre-api` con `service_role`.
